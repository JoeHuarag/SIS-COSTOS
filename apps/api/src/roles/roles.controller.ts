import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayUnique, IsIn, IsInt, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd } from '../comun/bd.js';
import { CODIGOS_PERMISO, PERMISOS, puedeOtorgar, ROL_ADMINISTRADOR } from '../comun/permisos.js';

export class CrearRolDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 80)
  nombre: string;
  @IsOptional() @IsString() @MaxLength(300) descripcion?: string | null;
  @IsIn(CODIGOS_PERMISO, { each: true }) @ArrayUnique() permisos: string[];
}
export class EditarRolDto extends CrearRolDto {
  @IsInt() @Min(1) version: number;
}

@Injectable()
export class RolesServicio {
  constructor(private readonly bd: Bd) {}

  async listar(s: SesionActiva) {
    const roles = await this.bd.con(s, (tx) =>
      tx.rol.findMany({
        orderBy: [{ creadoEn: 'asc' }, { nombre: 'asc' }],
        include: { _count: { select: { membresias: true } } },
      }),
    );
    return roles.map(({ _count, empresaId: _, ...r }) => ({
      ...r,
      usuarios: _count.membresias,
      protegido: r.codigo === ROL_ADMINISTRADOR,
    }));
  }

  private validar(s: SesionActiva, permisos: string[]) {
    if (!puedeOtorgar(s.permisos, permisos))
      throw new ForbiddenException('No puede otorgar permisos que usted no tiene');
  }

  crear(s: SesionActiva, dto: CrearRolDto) {
    this.validar(s, dto.permisos);
    return this.bd.con(s, async (tx) => {
      const rol = await tx.rol.create({
        data: { id: randomUUID(), empresaId: s.empresaId, ...dto },
      });
      await auditar(tx, s, { accion: 'rol.crear', entidad: 'rol', entidadId: rol.id, nuevo: rol });
      return rol;
    });
  }

  editar(s: SesionActiva, id: string, { version, ...datos }: EditarRolDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await tx.rol.findUnique({ where: { id } });
      if (!anterior) throw new NotFoundException('El rol no existe');
      if (anterior.codigo === ROL_ADMINISTRADOR)
        throw new ForbiddenException('El rol Administrador no se modifica');
      this.validar(s, [...anterior.permisos, ...datos.permisos]);
      const { count } = await tx.rol.updateMany({
        where: { id, version },
        data: { ...datos, version: { increment: 1 } },
      });
      if (!count)
        throw new ConflictException('Otra persona guardó cambios antes. Recargue e intente otra vez');
      const nuevo = await tx.rol.findUniqueOrThrow({ where: { id } });
      await auditar(tx, s, { accion: 'rol.editar', entidad: 'rol', entidadId: id, anterior, nuevo });
      return nuevo;
    });
  }

  async eliminar(s: SesionActiva, id: string) {
    await this.bd.con(s, async (tx) => {
      const rol = await tx.rol.findUnique({
        where: { id },
        include: { _count: { select: { membresias: true } } },
      });
      if (!rol) throw new NotFoundException('El rol no existe');
      if (rol.codigo) throw new ForbiddenException('Los roles iniciales no se eliminan');
      if (rol._count.membresias) throw new ConflictException('El rol tiene usuarios asignados');
      this.validar(s, rol.permisos);
      await tx.rol.delete({ where: { id } });
      await auditar(tx, s, { accion: 'rol.eliminar', entidad: 'rol', entidadId: id, anterior: rol });
    });
  }
}

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly servicio: RolesServicio) {}

  @Get()
  @Requiere('roles.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Get('permisos')
  @Requiere('roles.ver')
  permisos() {
    return PERMISOS;
  }

  @Post()
  @Requiere('roles.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearRolDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('roles.editar')
  editar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarRolDto,
  ) {
    return this.servicio.editar(s, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requiere('roles.editar')
  eliminar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.eliminar(s, id);
  }
}
