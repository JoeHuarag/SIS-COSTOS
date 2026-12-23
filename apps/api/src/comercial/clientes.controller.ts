import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd } from '../comun/bd.js';
import { Recortar, VacioANulo } from '../comun/dto.js';
import { exigirVersion } from '../comun/errores-version.js';
import { rucValido } from '../comun/ruc.js';

const DOCUMENTOS = ['RUC', 'DNI', 'CE'] as const;

export class CrearClienteDto {
  @Recortar() @IsString() @Length(2, 200) nombre: string;
  @IsOptional() @IsIn(DOCUMENTOS) tipoDocumento?: (typeof DOCUMENTOS)[number] | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(20) documento?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(120) contacto?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(30) telefono?: string | null;
  @VacioANulo() @IsOptional() @IsEmail() @MaxLength(254) correo?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(300) direccion?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(1000) notas?: string | null;
}
export class EditarClienteDto extends CrearClienteDto {
  @IsBoolean() activo: boolean;
  @IsInt() @Min(1) version: number;
}

const FORMATO = {
  RUC: { valido: rucValido, mensaje: 'El RUC no es válido' },
  DNI: { valido: (v: string) => /^\d{8}$/.test(v), mensaje: 'El DNI tiene 8 dígitos' },
  CE: { valido: (v: string) => /^[A-Za-z0-9]{6,12}$/.test(v), mensaje: 'El carné de extranjería no es válido' },
};

@Injectable()
export class ClientesServicio {
  constructor(private readonly bd: Bd) {}

  async listar(s: SesionActiva) {
    const filas = await this.bd.con(s, (tx) =>
      tx.cliente.findMany({
        orderBy: { nombre: 'asc' },
        include: { _count: { select: { proyectos: true } } },
      }),
    );
    return filas.map(({ _count, empresaId: _, ...c }) => ({ ...c, proyectos: _count.proyectos }));
  }

  /** Tipo y número van juntos: ambos o ninguno. */
  private documento(dto: CrearClienteDto) {
    const documento = dto.documento ?? null;
    const tipoDocumento = documento ? (dto.tipoDocumento ?? null) : null;
    if (documento && !tipoDocumento) throw new BadRequestException('Elija el tipo de documento');
    if (documento && tipoDocumento && !FORMATO[tipoDocumento].valido(documento))
      throw new BadRequestException(FORMATO[tipoDocumento].mensaje);
    return { documento, tipoDocumento };
  }

  crear(s: SesionActiva, dto: CrearClienteDto) {
    return this.bd.con(s, async (tx) => {
      const nuevo = await tx.cliente.create({
        data: { id: randomUUID(), empresaId: s.empresaId, ...dto, ...this.documento(dto) },
      });
      await auditar(tx, s, { accion: 'cliente.crear', entidad: 'cliente', entidadId: nuevo.id, nuevo });
      return nuevo;
    });
  }

  editar(s: SesionActiva, id: string, { version, ...datos }: EditarClienteDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await tx.cliente.findUnique({ where: { id } });
      if (!anterior) throw new NotFoundException('El cliente no existe');
      exigirVersion(
        await tx.cliente.updateMany({
          where: { id, version },
          data: { ...datos, ...this.documento(datos), version: { increment: 1 } },
        }),
      );
      const nuevo = await tx.cliente.findUniqueOrThrow({ where: { id } });
      await auditar(tx, s, {
        accion: 'cliente.editar',
        entidad: 'cliente',
        entidadId: id,
        anterior,
        nuevo,
      });
      return nuevo;
    });
  }
}

@ApiTags('Clientes')
@Controller('clientes')
export class ClientesController {
  constructor(private readonly servicio: ClientesServicio) {}

  @Get()
  @Requiere('comercial.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Post()
  @Requiere('comercial.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearClienteDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('comercial.editar')
  editar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarClienteDto) {
    return this.servicio.editar(s, id, dto);
  }
}
