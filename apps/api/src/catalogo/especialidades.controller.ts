import {
  BadRequestException,
  Body,
  Controller,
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
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { Recortar } from '../comun/dto.js';
import { exigirVersion } from '../comun/errores-version.js';

export class CrearEspecialidadDto {
  @Recortar() @IsString() @Length(1, 12) codigo: string;
  @Recortar() @IsString() @Length(2, 120) nombre: string;
  @IsOptional() @IsUUID() padreId?: string | null;
}
export class EditarEspecialidadDto extends CrearEspecialidadDto {
  @IsBoolean() activo: boolean;
  @IsInt() @Min(1) version: number;
}
export class DuplicarEspecialidadDto {
  @Recortar() @IsString() @Length(1, 12) codigo: string;
  @Recortar() @IsString() @Length(2, 120) nombre: string;
}
export class OrdenarDto {
  @IsArray() @ArrayMaxSize(1000) @ArrayUnique() @IsUUID(undefined, { each: true }) ids: string[];
}

@Injectable()
export class EspecialidadesServicio {
  constructor(private readonly bd: Bd) {}

  async listar(s: SesionActiva) {
    const filas = await this.bd.con(s, (tx) =>
      tx.especialidad.findMany({
        orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
        include: { _count: { select: { partidas: true } } },
      }),
    );
    return filas.map(({ _count, empresaId: _, ...e }) => ({ ...e, partidas: _count.partidas }));
  }

  /** Dos niveles: especialidad y subespecialidad. */
  private async validarPadre(tx: Tx, padreId: string | null | undefined, id?: string) {
    if (!padreId) return;
    if (padreId === id) throw new BadRequestException('Una especialidad no puede contenerse a sí misma');
    const padre = await tx.especialidad.findUnique({ where: { id: padreId } });
    if (!padre) throw new NotFoundException('La especialidad superior no existe');
    if (padre.padreId) throw new BadRequestException('Solo se admiten dos niveles');
    if (id && (await tx.especialidad.count({ where: { padreId: id } })))
      throw new BadRequestException('Primero saque las subespecialidades que contiene');
  }

  private async siguienteOrden(tx: Tx) {
    const { _max } = await tx.especialidad.aggregate({ _max: { orden: true } });
    return (_max.orden ?? 0) + 1;
  }

  crear(s: SesionActiva, dto: CrearEspecialidadDto) {
    return this.bd.con(s, async (tx) => {
      await this.validarPadre(tx, dto.padreId);
      const nuevo = await tx.especialidad.create({
        data: {
          id: randomUUID(),
          empresaId: s.empresaId,
          orden: await this.siguienteOrden(tx),
          ...dto,
        },
      });
      await auditar(tx, s, {
        accion: 'especialidad.crear',
        entidad: 'especialidad',
        entidadId: nuevo.id,
        nuevo,
      });
      return nuevo;
    });
  }

  editar(s: SesionActiva, id: string, { version, ...datos }: EditarEspecialidadDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await tx.especialidad.findUnique({ where: { id } });
      if (!anterior) throw new NotFoundException('La especialidad no existe');
      await this.validarPadre(tx, datos.padreId, id);
      exigirVersion(
        await tx.especialidad.updateMany({
          where: { id, version },
          data: { ...datos, padreId: datos.padreId ?? null, version: { increment: 1 } },
        }),
      );
      const nuevo = await tx.especialidad.findUniqueOrThrow({ where: { id } });
      await auditar(tx, s, {
        accion: 'especialidad.editar',
        entidad: 'especialidad',
        entidadId: id,
        anterior,
        nuevo,
      });
      return nuevo;
    });
  }

  async ordenar(s: SesionActiva, ids: string[]) {
    await this.bd.con(s, async (tx) => {
      const existentes = await tx.especialidad.count();
      if (existentes !== ids.length || (await tx.especialidad.count({ where: { id: { in: ids } } })) !== existentes)
        throw new BadRequestException('La lista cambió. Recargue e intente otra vez');
      for (const [orden, id] of ids.entries())
        await tx.especialidad.update({ where: { id }, data: { orden: orden + 1 } });
      await auditar(tx, s, { accion: 'especialidad.ordenar', entidad: 'especialidad' });
    });
  }

  /** Copia la especialidad con sus partidas y APU. Los insumos se comparten. */
  duplicar(s: SesionActiva, id: string, dto: DuplicarEspecialidadDto) {
    return this.bd.con(s, async (tx) => {
      const origen = await tx.especialidad.findUnique({
        where: { id },
        include: { partidas: { include: { lineas: true }, orderBy: { codigo: 'asc' } } },
      });
      if (!origen) throw new NotFoundException('La especialidad no existe');
      const nuevo = await tx.especialidad.create({
        data: {
          id: randomUUID(),
          empresaId: s.empresaId,
          padreId: origen.padreId,
          orden: await this.siguienteOrden(tx),
          ...dto,
        },
      });
      const partidas = origen.partidas.map((p, i) => ({
        copia: {
          id: randomUUID(),
          empresaId: s.empresaId,
          especialidadId: nuevo.id,
          codigo: `${dto.codigo}.${String(i + 1).padStart(2, '0')}`,
          nombre: p.nombre,
          especificacion: p.especificacion,
          unidadId: p.unidadId,
          rendimiento: p.rendimiento,
          horasJornada: p.horasJornada,
          cuadrillas: p.cuadrillas,
          metodo: p.metodo,
          cantidadBase: p.cantidadBase,
          metradoPlano: p.metradoPlano,
          // Encender la copia y el original contaría dos veces el costo.
          sugerida: false,
          activo: p.activo,
        },
        lineas: p.lineas,
      }));
      await tx.partida.createMany({ data: partidas.map((p) => p.copia) });
      await tx.apuLinea.createMany({
        data: partidas.flatMap((p) =>
          p.lineas.map((l) => ({ ...l, id: randomUUID(), partidaId: p.copia.id })),
        ),
      });
      await auditar(tx, s, {
        accion: 'especialidad.duplicar',
        entidad: 'especialidad',
        entidadId: nuevo.id,
        nuevo: { ...nuevo, origen: origen.nombre, partidas: partidas.length },
      });
      return nuevo;
    });
  }
}

@ApiTags('Catálogo: especialidades')
@Controller('especialidades')
export class EspecialidadesController {
  constructor(private readonly servicio: EspecialidadesServicio) {}

  @Get()
  @Requiere('catalogo.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Post()
  @Requiere('catalogo.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearEspecialidadDto) {
    return this.servicio.crear(s, dto);
  }

  @Put('orden')
  @HttpCode(204)
  @Requiere('catalogo.editar')
  ordenar(@Sesion() s: SesionActiva, @Body() dto: OrdenarDto) {
    return this.servicio.ordenar(s, dto.ids);
  }

  @Put(':id')
  @Requiere('catalogo.editar')
  editar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarEspecialidadDto,
  ) {
    return this.servicio.editar(s, id, dto);
  }

  @Post(':id/duplicar')
  @Requiere('catalogo.editar')
  duplicar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DuplicarEspecialidadDto,
  ) {
    return this.servicio.duplicar(s, id, dto);
  }
}
