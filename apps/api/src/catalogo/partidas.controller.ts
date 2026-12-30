import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
  calcularApu,
  faltaPrecio,
  METODOS_METRADO,
  METRADOS_PLANO,
  type MetodoMetrado,
  type MetradoPlano,
  MODOS_LINEA,
  type ModoLinea,
  UNIDAD_METRADO,
} from '@construct-cost/motor-calculo';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { EsDecimal, EsPorcentaje, Recortar, VacioANulo } from '../comun/dto.js';
import { exigirVersion } from '../comun/errores-version.js';
import type { Prisma } from '../generado/prisma/client.js';

export class LineaDto {
  @IsUUID() recursoId: string;
  @IsIn(MODOS_LINEA) modo: ModoLinea;
  @EsDecimal(8, 6) valor: string;
  @EsPorcentaje() desperdicio: string;
}
export class CrearPartidaDto {
  /** Vacío: se genera a partir de la especialidad. */
  @VacioANulo() @IsOptional() @IsString() @MaxLength(20) codigo?: string | null;
  @IsUUID() especialidadId: string;
  @Recortar() @IsString() @Length(2, 200) nombre: string;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(2000) especificacion?: string | null;
  @IsUUID() unidadId: string;
  @VacioANulo() @IsOptional() @EsDecimal(10, 4) rendimiento?: string | null;
  /** Vacío: la jornada de la empresa. */
  @IsOptional() @IsInt() @Min(1) @Max(8) horasJornada?: number | null;
  @IsOptional() @IsIn(METODOS_METRADO) metodo?: MetodoMetrado | null;
  @VacioANulo() @IsOptional() @EsDecimal(10, 4) cantidadBase?: string | null;
  @IsOptional() @IsIn(METRADOS_PLANO) metradoPlano?: MetradoPlano | null;
  @IsOptional() @IsBoolean() sugerida?: boolean;
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => LineaDto)
  lineas: LineaDto[];
}
export class EditarPartidaDto extends CrearPartidaDto {
  @IsBoolean() activo: boolean;
  @IsInt() @Min(1) version: number;
}

const DETALLE = {
  unidad: { select: { id: true, codigo: true } },
  especialidad: { select: { id: true, codigo: true, nombre: true } },
  lineas: {
    orderBy: { orden: 'asc' },
    include: { recurso: { include: { unidad: { select: { codigo: true } } } } },
  },
} satisfies Prisma.PartidaInclude;
type PartidaCompleta = Prisma.PartidaGetPayload<{ include: typeof DETALLE }>;

@Injectable()
export class PartidasServicio {
  constructor(private readonly bd: Bd) {}

  private calcular(p: PartidaCompleta, jornadaEmpresa: string) {
    return calcularApu({
      horasJornada: p.horasJornada?.toString() ?? jornadaEmpresa,
      rendimiento: p.rendimiento?.toFixed() ?? null,
      lineas: p.lineas.map((l) => ({
        tipo: l.recurso.tipo,
        modo: l.modo,
        valor: l.valor.toFixed(),
        desperdicio: l.desperdicio.toFixed(),
        precio: l.recurso.precio.toFixed(),
      })),
    });
  }

  private async jornada(tx: Tx, s: SesionActiva) {
    const e = await tx.empresa.findUniqueOrThrow({
      where: { id: s.empresaId },
      select: { horasJornada: true },
    });
    return e.horasJornada.toFixed();
  }

  /** Quien no puede ver precios recibe la partida sin importes ni insumos. */
  private presentar(p: PartidaCompleta, jornada: string, s: SesionActiva, conApu: boolean) {
    const { lineas, empresaId: _, ...datos } = p;
    if (!s.permisos.includes('precios.ver')) return datos;
    const apu = this.calcular(p, jornada);
    return {
      ...datos,
      precioUnitario: apu.precioUnitario,
      porTipo: apu.porTipo,
      simulado: lineas.some((l) => l.recurso.simulado),
      porCotizar: faltaPrecio(lineas.map((l) => ({ modo: l.modo, precio: l.recurso.precio.toFixed() }))),
      ...(conApu
        ? {
            horasJornada: p.horasJornada?.toString() ?? jornada,
            jornadaEmpresa: jornada,
            lineas: lineas.map((l, i) => ({
              recursoId: l.recursoId,
              codigo: l.recurso.codigo,
              tipo: l.recurso.tipo,
              nombre: l.recurso.nombre,
              unidad: l.recurso.unidad.codigo,
              precio: l.recurso.precio,
              simulado: l.recurso.simulado,
              modo: l.modo,
              valor: l.valor,
              desperdicio: l.desperdicio,
              ...apu.lineas[i],
            })),
          }
        : {}),
    };
  }

  listar(s: SesionActiva) {
    return this.bd.con(s, async (tx) => {
      const jornada = await this.jornada(tx, s);
      const filas = await tx.partida.findMany({ orderBy: { codigo: 'asc' }, include: DETALLE });
      return filas.map((p) => this.presentar(p, jornada, s, false));
    });
  }

  private async obtener(tx: Tx, id: string) {
    const p = await tx.partida.findUnique({ where: { id }, include: DETALLE });
    if (!p) throw new NotFoundException('La partida no existe');
    return p;
  }

  detalle(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      const p = await this.obtener(tx, id);
      const resumen = { select: { id: true, codigo: true, nombre: true }, orderBy: { codigo: 'asc' } } as const;
      return {
        ...this.presentar(p, await this.jornada(tx, s), s, true),
        sustituyeA: await tx.partida.findMany({ where: { id: { in: p.reemplaza } }, ...resumen }),
        sustituidaPor: await tx.partida.findMany({ where: { reemplaza: { has: id }, activo: true }, ...resumen }),
      };
    });
  }

  private async validar(tx: Tx, dto: CrearPartidaDto) {
    const ids = new Set(dto.lineas.map((l) => l.recursoId));
    if (ids.size !== dto.lineas.length)
      throw new BadRequestException('Un insumo está repetido. Sume sus cantidades en una sola línea');
    const recursos = await tx.recurso.findMany({ where: { id: { in: [...ids] } } });
    if (recursos.length !== ids.size) throw new NotFoundException('Un insumo no existe');
    const tipo = new Map(recursos.map((r) => [r.id, r.tipo]));
    for (const l of dto.lineas) {
      if (l.modo === 'PORCENTAJE_MO' && tipo.get(l.recursoId) === 'MANO_OBRA')
        throw new BadRequestException('La mano de obra no puede ser un porcentaje de sí misma');
      if (l.modo === 'PORCENTAJE_MO' && Number(l.valor) > 100)
        throw new BadRequestException('El porcentaje de mano de obra no puede pasar de 100');
      if (l.modo === 'CUADRILLA' && !Number(dto.rendimiento))
        throw new BadRequestException('Indique el rendimiento para calcular por cuadrilla');
    }
    if (dto.rendimiento && !Number(dto.rendimiento))
      throw new BadRequestException('El rendimiento debe ser mayor que cero');
    // Una transacción usa una sola conexión: las consultas van en orden.
    const especialidad = await tx.especialidad.findUnique({ where: { id: dto.especialidadId } });
    const unidad = await tx.unidad.findUnique({ where: { id: dto.unidadId } });
    if (!especialidad) throw new NotFoundException('La especialidad no existe');
    if (!unidad) throw new NotFoundException('La unidad no existe');
    const pide = dto.metradoPlano && UNIDAD_METRADO[dto.metradoPlano];
    if (pide && unidad.codigo !== pide && !(pide === 'und' && unidad.codigo === 'juego'))
      throw new BadRequestException(`Esa cantidad del plano se mide en ${pide}, no en ${unidad.codigo}`);
    return especialidad;
  }

  private async siguienteCodigo(tx: Tx, prefijo: string) {
    const usados = await tx.partida.findMany({
      where: { codigo: { startsWith: `${prefijo}.` } },
      select: { codigo: true },
    });
    const mayor = usados.reduce((m, { codigo }) => {
      const n = /^\d+$/.exec(codigo.slice(prefijo.length + 1))?.[0];
      return Math.max(m, Number(n ?? 0));
    }, 0);
    return `${prefijo}.${String(mayor + 1).padStart(2, '0')}`;
  }

  private guardarLineas(tx: Tx, s: SesionActiva, partidaId: string, lineas: LineaDto[]) {
    return tx.apuLinea.createMany({
      data: lineas.map((l, orden) => ({
        id: randomUUID(),
        empresaId: s.empresaId,
        partidaId,
        orden,
        recursoId: l.recursoId,
        modo: l.modo,
        valor: l.valor,
        desperdicio: l.desperdicio,
      })),
    });
  }

  private paraHistorial(p: PartidaCompleta, jornada: string) {
    return {
      codigo: p.codigo,
      nombre: p.nombre,
      especialidad: p.especialidad.nombre,
      especificacion: p.especificacion,
      unidad: p.unidad.codigo,
      rendimiento: p.rendimiento,
      horasJornada: p.horasJornada ?? jornada,
      metodo: p.metodo,
      cantidadBase: p.cantidadBase,
      metradoPlano: p.metradoPlano,
      sugerida: p.sugerida,
      activo: p.activo,
      precioUnitario: this.calcular(p, jornada).precioUnitario,
      lineas: p.lineas.map((l) => {
        const merma = l.desperdicio.isZero() ? '' : ` + ${l.desperdicio.toFixed()}%`;
        return `${l.recurso.nombre}: ${l.valor.toFixed()}${l.modo === 'CANTIDAD' ? '' : l.modo === 'CUADRILLA' ? ' cuadrilla' : '% MO'}${merma}`;
      }),
    };
  }

  crear(s: SesionActiva, dto: CrearPartidaDto) {
    return this.bd.con(s, async (tx) => {
      const especialidad = await this.validar(tx, dto);
      const { lineas, codigo, ...datos } = dto;
      const id = randomUUID();
      await tx.partida.create({
        data: {
          id,
          empresaId: s.empresaId,
          ...datos,
          enLista: true,
          codigo: codigo ?? (await this.siguienteCodigo(tx, especialidad.codigo)),
        },
      });
      await this.guardarLineas(tx, s, id, lineas);
      const p = await this.obtener(tx, id);
      const jornada = await this.jornada(tx, s);
      await auditar(tx, s, {
        accion: 'partida.crear',
        entidad: 'partida',
        entidadId: id,
        nuevo: this.paraHistorial(p, jornada),
      });
      return this.presentar(p, jornada, s, true);
    });
  }

  editar(s: SesionActiva, id: string, dto: EditarPartidaDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.obtener(tx, id);
      await this.validar(tx, dto);
      const { lineas, codigo, version, ...datos } = dto;
      // Primero la versión: bloquea la fila antes de reemplazar el APU.
      exigirVersion(
        await tx.partida.updateMany({
          where: { id, version },
          data: {
            ...datos,
            enLista: true,
            rendimiento: datos.rendimiento ?? null,
            codigo: codigo ?? anterior.codigo,
            version: { increment: 1 },
          },
        }),
      );
      await tx.apuLinea.deleteMany({ where: { partidaId: id } });
      await this.guardarLineas(tx, s, id, lineas);
      const p = await this.obtener(tx, id);
      const jornada = await this.jornada(tx, s);
      await auditar(tx, s, {
        accion: 'partida.editar',
        entidad: 'partida',
        entidadId: id,
        anterior: this.paraHistorial(anterior, jornada),
        nuevo: this.paraHistorial(p, jornada),
      });
      return this.presentar(p, jornada, s, true);
    });
  }

  /** Sale de la lista de la empresa, pero sigue en el catálogo y en las cotizaciones. */
  quitarDeLista(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      const { nombre } = await this.obtener(tx, id);
      await tx.partida.update({ where: { id }, data: { enLista: false } });
      await auditar(tx, s, { accion: 'partida.quitar', entidad: 'partida', entidadId: id, nuevo: { nombre } });
    });
  }
}

@ApiTags('Catálogo: partidas')
@Controller('partidas')
export class PartidasController {
  constructor(private readonly servicio: PartidasServicio) {}

  @Get()
  @Requiere('catalogo.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Get(':id')
  @Requiere('catalogo.ver')
  detalle(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.detalle(s, id);
  }

  @Post()
  @Requiere('catalogo.editar', 'precios.ver')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearPartidaDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('catalogo.editar', 'precios.ver')
  editar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarPartidaDto,
  ) {
    return this.servicio.editar(s, id, dto);
  }

  @Delete(':id/lista')
  @HttpCode(204)
  @Requiere('catalogo.editar')
  quitarDeLista(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.quitarDeLista(s, id);
  }
}
