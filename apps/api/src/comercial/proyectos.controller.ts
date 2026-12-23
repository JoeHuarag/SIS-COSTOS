import {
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
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, MaxLength, Min } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { Recortar, VacioANulo } from '../comun/dto.js';
import { exigirVersion } from '../comun/errores-version.js';

const TIPOS_OBRA = ['OBRA_NUEVA', 'AMPLIACION', 'REMODELACION', 'ACABADOS'] as const;

export class CrearProyectoDto {
  @IsUUID() clienteId: string;
  @Recortar() @IsString() @Length(2, 200) nombre: string;
  @IsIn(TIPOS_OBRA) tipoObra: (typeof TIPOS_OBRA)[number];
  @VacioANulo() @IsOptional() @IsString() @MaxLength(300) ubicacion?: string | null;
}
export class EditarProyectoDto extends CrearProyectoDto {
  @IsBoolean() activo: boolean;
  @IsInt() @Min(1) version: number;
}

const DETALLE = {
  cliente: { select: { id: true, nombre: true } },
  _count: { select: { cotizaciones: true } },
} as const;

@Injectable()
export class ProyectosServicio {
  constructor(private readonly bd: Bd) {}

  private async obtener(tx: Tx, id: string) {
    const p = await tx.proyecto.findUnique({ where: { id }, include: DETALLE });
    if (!p) throw new NotFoundException('El proyecto no existe');
    const { _count, empresaId: _, ...datos } = p;
    return { ...datos, cotizaciones: _count.cotizaciones };
  }

  async listar(s: SesionActiva) {
    const filas = await this.bd.con(s, (tx) =>
      tx.proyecto.findMany({ orderBy: { creadoEn: 'desc' }, include: DETALLE }),
    );
    return filas.map(({ _count, empresaId: _, ...p }) => ({ ...p, cotizaciones: _count.cotizaciones }));
  }

  private async exigirCliente(tx: Tx, id: string) {
    if (!(await tx.cliente.findUnique({ where: { id } })))
      throw new NotFoundException('El cliente no existe');
  }

  crear(s: SesionActiva, dto: CrearProyectoDto) {
    return this.bd.con(s, async (tx) => {
      await this.exigirCliente(tx, dto.clienteId);
      const id = randomUUID();
      await tx.proyecto.create({ data: { id, empresaId: s.empresaId, ...dto } });
      const nuevo = await this.obtener(tx, id);
      await auditar(tx, s, {
        accion: 'proyecto.crear',
        entidad: 'proyecto',
        entidadId: id,
        nuevo: { ...nuevo, cliente: nuevo.cliente.nombre },
      });
      return nuevo;
    });
  }

  editar(s: SesionActiva, id: string, { version, ...datos }: EditarProyectoDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.obtener(tx, id);
      await this.exigirCliente(tx, datos.clienteId);
      exigirVersion(
        await tx.proyecto.updateMany({
          where: { id, version },
          data: { ...datos, version: { increment: 1 } },
        }),
      );
      const nuevo = await this.obtener(tx, id);
      await auditar(tx, s, {
        accion: 'proyecto.editar',
        entidad: 'proyecto',
        entidadId: id,
        anterior: { ...anterior, cliente: anterior.cliente.nombre },
        nuevo: { ...nuevo, cliente: nuevo.cliente.nombre },
      });
      return nuevo;
    });
  }
}

@ApiTags('Proyectos')
@Controller('proyectos')
export class ProyectosController {
  constructor(private readonly servicio: ProyectosServicio) {}

  @Get()
  @Requiere('comercial.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Post()
  @Requiere('comercial.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearProyectoDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('comercial.editar')
  editar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarProyectoDto) {
    return this.servicio.editar(s, id, dto);
  }
}
