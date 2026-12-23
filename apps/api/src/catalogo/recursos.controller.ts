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
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { TIPOS_RECURSO, type TipoRecurso } from '@construct-cost/motor-calculo';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { EsDecimal, Recortar, VacioANulo } from '../comun/dto.js';
import { exigirVersion } from '../comun/errores-version.js';

export class CrearRecursoDto {
  @IsIn(TIPOS_RECURSO) tipo: TipoRecurso;
  @Recortar() @IsString() @Length(2, 200) nombre: string;
  @IsUUID() unidadId: string;
  @EsDecimal(10, 4) precio: string;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(200) proveedor?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(200) fuente?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(120) ubicacion?: string | null;
  @IsBoolean() simulado: boolean;
}
export class EditarRecursoDto extends CrearRecursoDto {
  @IsBoolean() activo: boolean;
  @IsInt() @Min(1) version: number;
}

const DETALLE = {
  unidad: { select: { id: true, codigo: true } },
  _count: { select: { lineas: true } },
} as const;

@Injectable()
export class RecursosServicio {
  constructor(private readonly bd: Bd) {}

  async listar(s: SesionActiva) {
    const filas = await this.bd.con(s, (tx) =>
      tx.recurso.findMany({ orderBy: [{ tipo: 'asc' }, { nombre: 'asc' }], include: DETALLE }),
    );
    return filas.map(({ _count, empresaId: _, ...r }) => ({ ...r, usos: _count.lineas }));
  }

  private async obtener(tx: Tx, id: string) {
    const r = await tx.recurso.findUnique({ where: { id }, include: DETALLE });
    if (!r) throw new NotFoundException('El insumo no existe');
    const { _count, empresaId: _, ...datos } = r;
    return { ...datos, usos: _count.lineas };
  }

  private registrarPrecio(tx: Tx, s: SesionActiva, recursoId: string, dto: CrearRecursoDto) {
    const { precio, simulado, proveedor, fuente } = dto;
    return tx.precioRecurso.create({
      data: { empresaId: s.empresaId, recursoId, precio, simulado, proveedor, fuente, usuario: s.nombre },
    });
  }

  crear(s: SesionActiva, dto: CrearRecursoDto) {
    return this.bd.con(s, async (tx) => {
      const id = randomUUID();
      await tx.recurso.create({ data: { id, empresaId: s.empresaId, ...dto } });
      await this.registrarPrecio(tx, s, id, dto);
      const nuevo = await this.obtener(tx, id);
      await auditar(tx, s, {
        accion: 'recurso.crear',
        entidad: 'recurso',
        entidadId: id,
        nuevo: { ...nuevo, unidad: nuevo.unidad.codigo },
      });
      return nuevo;
    });
  }

  editar(s: SesionActiva, id: string, { version, ...datos }: EditarRecursoDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.obtener(tx, id);
      const cambioPrecio =
        !anterior.precio.equals(datos.precio) || anterior.simulado !== datos.simulado;
      exigirVersion(
        await tx.recurso.updateMany({
          where: { id, version },
          data: {
            ...datos,
            ...(cambioPrecio ? { precioEn: new Date() } : {}),
            version: { increment: 1 },
          },
        }),
      );
      if (cambioPrecio) await this.registrarPrecio(tx, s, id, datos);
      const nuevo = await this.obtener(tx, id);
      await auditar(tx, s, {
        accion: 'recurso.editar',
        entidad: 'recurso',
        entidadId: id,
        anterior: { ...anterior, unidad: anterior.unidad.codigo },
        nuevo: { ...nuevo, unidad: nuevo.unidad.codigo },
      });
      return nuevo;
    });
  }

  historial(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      await this.obtener(tx, id);
      const filas = await tx.precioRecurso.findMany({
        where: { recursoId: id },
        orderBy: { id: 'desc' },
        take: 200,
      });
      return filas.map(({ id: n, empresaId: _e, recursoId: _r, ...f }) => ({ id: n.toString(), ...f }));
    });
  }
}

@ApiTags('Catálogo: insumos')
@Controller('recursos')
export class RecursosController {
  constructor(private readonly servicio: RecursosServicio) {}

  @Get()
  @Requiere('catalogo.ver', 'precios.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Get(':id/precios')
  @Requiere('catalogo.ver', 'precios.ver')
  historial(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.historial(s, id);
  }

  @Post()
  @Requiere('precios.ver', 'precios.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearRecursoDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('precios.ver', 'precios.editar')
  editar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarRecursoDto,
  ) {
    return this.servicio.editar(s, id, dto);
  }
}
