import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { KeycloakAdmin } from '../auth/keycloak-admin.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { claveTemporal } from '../comun/clave.js';
import { puedeOtorgar, ROL_ADMINISTRADOR } from '../comun/permisos.js';

const Recortar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CrearUsuarioDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(200)
  correo: string;
  @Recortar() @IsString() @Length(1, 100) nombres: string;
  @Recortar() @IsString() @Length(1, 100) apellidos: string;
  @IsUUID() rolId: string;
  @IsBoolean() dobleFactor: boolean;
}

export class EditarUsuarioDto {
  @IsOptional() @Recortar() @IsString() @Length(1, 100) nombres?: string;
  @IsOptional() @Recortar() @IsString() @Length(1, 100) apellidos?: string;
  @IsOptional() @IsUUID() rolId?: string;
  @IsOptional() @IsBoolean() activo?: boolean;
}

@Injectable()
export class UsuariosServicio {
  private readonly log = new Logger('Usuarios');

  constructor(
    private readonly bd: Bd,
    private readonly keycloak: KeycloakAdmin,
  ) {}

  async listar(s: SesionActiva) {
    const lista = await this.bd.con(s, (tx) =>
      tx.membresia.findMany({
        where: { empresaId: s.empresaId },
        include: { usuario: true, rol: { select: { id: true, nombre: true } } },
        orderBy: { usuario: { nombres: 'asc' } },
      }),
    );
    return lista.map((m) => ({
      id: m.usuarioId,
      correo: m.usuario.correo,
      nombres: m.usuario.nombres,
      apellidos: m.usuario.apellidos,
      activo: m.activo,
      rol: m.rol,
      creadoEn: m.creadoEn,
    }));
  }

  private async rolAsignable(tx: Tx, s: SesionActiva, rolId: string) {
    const rol = await tx.rol.findUnique({ where: { id: rolId } });
    if (!rol) throw new NotFoundException('El rol no existe');
    if (!puedeOtorgar(s.permisos, rol.permisos))
      throw new ForbiddenException('No puede asignar un rol con más permisos que el suyo');
    return rol;
  }

  /** Nadie puede tocar la cuenta de quien tiene más permisos. */
  private async obtener(tx: Tx, s: SesionActiva, usuarioId: string) {
    const m = await tx.membresia.findUnique({
      where: { empresaId_usuarioId: { empresaId: s.empresaId, usuarioId } },
      include: { usuario: true, rol: true },
    });
    if (!m) throw new NotFoundException('El usuario no existe');
    if (!puedeOtorgar(s.permisos, m.rol.permisos))
      throw new ForbiddenException('No puede modificar a un usuario con más permisos que usted');
    return m;
  }

  async crear(s: SesionActiva, dto: CrearUsuarioDto) {
    const { rolId, dobleFactor, ...persona } = dto;
    await this.bd.con(s, (tx) => this.rolAsignable(tx, s, rolId));

    const clave = claveTemporal();
    const keycloakId = await this.keycloak.crear(persona, clave, dobleFactor);
    const id = randomUUID();
    try {
      await this.bd.con(s, async (tx) => {
        const rol = await this.rolAsignable(tx, s, rolId);
        // createMany no usa RETURNING: hasta crear la membresía,
        // RLS todavía no permite leer a esta persona.
        await tx.usuario.createMany({ data: [{ id, keycloakId, ...persona }] });
        await tx.membresia.create({
          data: { id: randomUUID(), empresaId: s.empresaId, usuarioId: id, rolId },
        });
        await auditar(tx, s, {
          accion: 'usuario.crear',
          entidad: 'usuario',
          entidadId: id,
          nuevo: { ...persona, rol: rol.nombre, dobleFactor },
        });
      });
    } catch (e) {
      // Se deshace la cuenta para no dejar un acceso huérfano.
      await this.keycloak
        .eliminar(keycloakId)
        .catch(() => this.log.error(`Cuenta sin membresía en Keycloak: ${keycloakId}`));
      throw e;
    }
    return { id, claveTemporal: clave };
  }

  async editar(s: SesionActiva, id: string, dto: EditarUsuarioDto) {
    if (id === s.usuarioId && (dto.rolId !== undefined || dto.activo === false))
      throw new ForbiddenException('No puede cambiar su propio rol ni desactivarse');
    await this.bd.con(s, async (tx) => {
      // Bloquea la empresa: evita que dos personas quiten a la vez
      // a los dos últimos administradores.
      await tx.$queryRaw`SELECT id FROM empresa WHERE id = ${s.empresaId}::uuid FOR UPDATE`;
      const m = await this.obtener(tx, s, id);
      const rol = dto.rolId ? await this.rolAsignable(tx, s, dto.rolId) : m.rol;
      const activo = dto.activo ?? m.activo;
      const nombres = dto.nombres ?? m.usuario.nombres;
      const apellidos = dto.apellidos ?? m.usuario.apellidos;

      await tx.membresia.update({ where: { id: m.id }, data: { rolId: rol.id, activo } });
      const administradores = await tx.membresia.count({
        where: { empresaId: s.empresaId, activo: true, rol: { codigo: ROL_ADMINISTRADOR } },
      });
      if (!administradores)
        throw new ConflictException('Debe quedar al menos un administrador activo');
      const cambioNombre = nombres !== m.usuario.nombres || apellidos !== m.usuario.apellidos;
      await tx.usuario.update({
        where: { id },
        data: { nombres, apellidos, ...(activo ? {} : { sesionesDesde: new Date() }) },
      });
      await auditar(tx, s, {
        accion: 'usuario.editar',
        entidad: 'usuario',
        entidadId: id,
        anterior: {
          nombres: m.usuario.nombres,
          apellidos: m.usuario.apellidos,
          rol: m.rol.nombre,
          activo: m.activo,
        },
        nuevo: { nombres, apellidos, rol: rol.nombre, activo },
      });
      // Al final: si Keycloak falla, se revierte todo lo anterior.
      if (cambioNombre) await this.keycloak.cambiarNombre(m.usuario.keycloakId, nombres, apellidos);
    });
  }

  async restablecerClave(s: SesionActiva, id: string) {
    const clave = claveTemporal();
    await this.bd.con(s, async (tx) => {
      const m = await this.obtener(tx, s, id);
      await tx.usuario.update({ where: { id }, data: { sesionesDesde: new Date() } });
      await auditar(tx, s, {
        accion: 'usuario.restablecer-clave',
        entidad: 'usuario',
        entidadId: id,
      });
      await this.keycloak.restablecerClave(m.usuario.keycloakId, clave);
    });
    return { claveTemporal: clave };
  }
}

@ApiTags('Usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly servicio: UsuariosServicio) {}

  @Get()
  @Requiere('usuarios.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Post()
  @Requiere('usuarios.crear')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearUsuarioDto) {
    return this.servicio.crear(s, dto);
  }

  @Patch(':id')
  @HttpCode(204)
  @Requiere('usuarios.editar')
  editar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarUsuarioDto,
  ) {
    return this.servicio.editar(s, id, dto);
  }

  @Post(':id/restablecer-clave')
  @HttpCode(200)
  @Requiere('usuarios.editar')
  restablecer(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.restablecerClave(s, id);
  }
}
