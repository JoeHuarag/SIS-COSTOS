import {
  CLASES_CANTIDAD,
  type ClaseCantidad,
  PISOS_MAXIMOS_PLANO,
  type Punto,
  TIPOS_MEDIDA,
  type TipoMedida,
} from '@construct-cost/motor-calculo';
import {
  BadRequestException,
  Body,
  ConflictException,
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
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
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
  registerDecorator,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { numero } from '../cotizaciones/numero.js';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { EsDecimal, Recortar } from '../comun/dto.js';
import { exigirVersion } from '../comun/errores-version.js';
import type { Prisma } from '../generado/prisma/client.js';
import { leerCuerpo, tipoDe } from './archivo.js';
import { cantidadesDe, resumenDe } from './resumen.js';

const esPunto = (v: unknown) =>
  Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x) && Math.abs(x) < 1e6);
const EsPunto = (each = false) => (objeto: object, propiedad: string) =>
  registerDecorator({
    name: 'esPunto',
    target: objeto.constructor,
    propertyName: propiedad,
    options: { message: `${propiedad} debe tener coordenadas [x, y]` },
    validator: { validate: (v: unknown) => (each ? Array.isArray(v) && v.every(esPunto) : esPunto(v)) },
  });

export class SubirPlanoDto {
  @IsUUID() proyectoId: string;
  @Recortar() @IsString() @Length(1, 200) nombre: string;
}
export class EscalaDto {
  @IsInt() @Min(1) @Max(2000) pagina: number;
  @EsPunto() a: Punto;
  @EsPunto() b: Punto;
  @EsDecimal(5, 3) metros: string;
}
export class MedidaDto {
  @IsUUID() id: string;
  @IsInt() @Min(1) @Max(2000) pagina: number;
  @IsIn(TIPOS_MEDIDA) tipo: TipoMedida;
  @Recortar() @IsString() @Length(1, 80) nombre: string;
  @IsArray() @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(PISOS_MAXIMOS_PLANO, { each: true })
  pisos: number[];
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(300) @EsPunto(true) puntos: Punto[];
}
export class CantidadDto {
  @IsUUID() id: string;
  @IsUUID() medidaId: string;
  @IsIn(CLASES_CANTIDAD) clase: ClaseCantidad;
  @Recortar() @IsString() @MaxLength(20) codigo: string;
  @EsDecimal(5, 2) cantidad: string;
  @ValidateIf((o: CantidadDto) => o.ancho !== null) @EsDecimal(3, 2) ancho: string | null;
  @ValidateIf((o: CantidadDto) => o.alto !== null) @EsDecimal(3, 2) alto: string | null;
  @IsBoolean() confirmada: boolean;
  @IsArray() @ArrayMaxSize(300) @EsPunto(true) lugares: Punto[];
}
export class GuardarPlanoDto {
  @IsInt() @Min(1) version: number;
  @Recortar() @IsString() @Length(1, 200) nombre: string;
  @IsArray() @ArrayMaxSize(100) @ArrayUnique((e: EscalaDto) => e?.pagina) @ValidateNested({ each: true })
  @Type(() => EscalaDto)
  escalas: EscalaDto[];
  @IsArray() @ArrayMaxSize(200) @ArrayUnique((m: MedidaDto) => m?.id) @ValidateNested({ each: true })
  @Type(() => MedidaDto)
  medidas: MedidaDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ArrayUnique((c: CantidadDto) => c?.id) @ValidateNested({ each: true })
  @Type(() => CantidadDto)
  cantidades?: CantidadDto[];
  @IsOptional() @EsDecimal(2, 2) alturaMuros?: string | null;
}

const DETALLE = {
  proyecto: { select: { id: true, nombre: true, cliente: { select: { nombre: true } } } },
  cotizaciones: { select: { id: true, anio: true, correlativo: true, revision: true, estado: true }, orderBy: { creadoEn: 'asc' } },
} satisfies Prisma.PlanoInclude;

const presentar = ({
  empresaId: _,
  cotizaciones,
  ...p
}: Prisma.PlanoGetPayload<{ include: typeof DETALLE }>) => ({
  ...p,
  ...resumenDe(p),
  alturaMuros: p.alturaMuros?.toFixed() ?? null,
  cotizaciones: cotizaciones.map((c) => ({
    id: c.id,
    numero: numero(c),
    estado: c.estado,
  })),
});

@Injectable()
export class PlanosServicio {
  constructor(private readonly bd: Bd) {}

  private async obtener(tx: Tx, id: string) {
    const p = await tx.plano.findUnique({ where: { id }, include: DETALLE });
    if (!p) throw new NotFoundException('El plano no existe');
    return presentar(p);
  }

  async listar(s: SesionActiva) {
    const filas = await this.bd.con(s, (tx) =>
      tx.plano.findMany({ orderBy: { creadoEn: 'desc' }, include: DETALLE }),
    );
    return filas.map(presentar).map(({ medidas: _, escalas: __, cantidades: ___, ...p }) => p);
  }

  detalle(s: SesionActiva, id: string) {
    return this.bd.con(s, (tx) => this.obtener(tx, id));
  }

  async archivo(s: SesionActiva, id: string) {
    const p = await this.bd.con(s, (tx) =>
      tx.plano.findUnique({ where: { id }, select: { tipo: true, archivo: { select: { datos: true } } } }),
    );
    if (!p?.archivo) throw new NotFoundException('El plano no existe');
    // Se descarga: el navegador nunca lo abre como página del sistema.
    return new StreamableFile(p.archivo.datos, { type: p.tipo, disposition: 'attachment' });
  }

  async subir(s: SesionActiva, { proyectoId, nombre }: SubirPlanoDto, cuerpo: Readable) {
    const datos = await leerCuerpo(cuerpo);
    const tipo = tipoDe(datos);
    return this.bd.con(s, async (tx) => {
      if (!(await tx.proyecto.findUnique({ where: { id: proyectoId } })))
        throw new NotFoundException('El proyecto no existe');
      const id = randomUUID();
      const { empresaId } = s;
      await tx.plano.create({
        data: { id, empresaId, proyectoId, nombre, tipo, tamano: datos.length, creadoPor: s.nombre },
      });
      await tx.planoArchivo.create({ data: { planoId: id, empresaId, datos } });
      const nuevo = await this.obtener(tx, id);
      await auditar(tx, s, { accion: 'plano.subir', entidad: 'plano', entidadId: id, nuevo: { nombre } });
      return nuevo;
    });
  }

  guardar(s: SesionActiva, id: string, dto: GuardarPlanoDto) {
    const { version, nombre, escalas, medidas, cantidades, alturaMuros } = dto;
    const contornos = new Set(medidas.filter((m) => m.tipo === 'AREA').map((m) => m.id));
    if (cantidades?.some((c) => !contornos.has(c.medidaId)))
      throw new BadRequestException('Una cantidad no pertenece a ningún contorno de este plano');
    if (alturaMuros && !Number(alturaMuros)) throw new BadRequestException('La altura debe ser mayor que cero');
    return this.bd.con(s, async (tx) => {
      const anterior = await this.obtener(tx, id);
      const json = (v: object[]) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
      exigirVersion(
        await tx.plano.updateMany({
          where: { id, version },
          data: {
            nombre,
            escalas: json(escalas),
            medidas: json(medidas),
            ...(cantidades ? { cantidades: json(cantidades) } : {}),
            ...(alturaMuros === undefined ? {} : { alturaMuros }),
            version: { increment: 1 },
          },
        }),
      );
      const nuevo = await this.obtener(tx, id);
      const resumen = (p: typeof nuevo) => ({ nombre: p.nombre, areas: p.areas, metradosDelPlano: Object.entries(cantidadesDe(p).metrados).map(
          ([clave, valor]) => `${clave.toLowerCase().replace('_', ' ')}: ${valor}`,
        ),
      });
      await auditar(tx, s, {
        accion: 'plano.medir',
        entidad: 'plano',
        entidadId: id,
        anterior: resumen(anterior),
        nuevo: resumen(nuevo),
      });
      return nuevo;
    });
  }

  async eliminar(s: SesionActiva, id: string) {
    await this.bd.con(s, async (tx) => {
      const { nombre, cotizaciones } = await this.obtener(tx, id);
      const aprobadas = cotizaciones.filter((c) => c.estado === 'APROBADA');
      if (aprobadas.length)
        throw new ConflictException(
          `No se puede eliminar: lo usa ${aprobadas.map((c) => c.numero).join(', ')}, ya aprobada`,
        );
      // Los borradores conservan las áreas y metrados que ya tomaron.
      await tx.cotizacion.updateMany({ where: { planoId: id }, data: { planoId: null } });
      await tx.plano.delete({ where: { id } });
      await auditar(tx, s, { accion: 'plano.eliminar', entidad: 'plano', entidadId: id, anterior: { nombre } });
    });
  }
}

@ApiTags('Planos')
@Controller('planos')
export class PlanosController {
  constructor(private readonly servicio: PlanosServicio) {}

  @Get()
  @Requiere('cotizaciones.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Get(':id')
  @Requiere('cotizaciones.ver')
  detalle(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.detalle(s, id);
  }

  @Get(':id/archivo')
  @Requiere('cotizaciones.ver')
  archivo(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.archivo(s, id);
  }

  /** El archivo es el cuerpo de la petición, como application/octet-stream. */
  @Post()
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  subir(@Sesion() s: SesionActiva, @Query() datos: SubirPlanoDto, @Req() req: Readable) {
    return this.servicio.subir(s, datos, req);
  }

  @Put(':id')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  guardar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GuardarPlanoDto) {
    return this.servicio.guardar(s, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  eliminar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.eliminar(s, id);
  }
}
