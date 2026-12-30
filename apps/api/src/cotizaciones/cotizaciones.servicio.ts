import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  calcularApu,
  calcularCotizacion,
  type DatosCotizacion,
  revisarCotizacion,
  type MetradoPlano,
  TASAS,
  type Tasa,
} from '@construct-cost/motor-calculo';
import { randomUUID } from 'node:crypto';
import type { SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd, type Tx } from '../comun/bd.js';
import { exigirVersion } from '../comun/errores-version.js';
import { type EstadoCotizacion, Prisma } from '../generado/prisma/client.js';
import { type ApuCopiado, firmaApu, leerCatalogo } from './copia.js';
import { armarDocumento, type Emision } from './documento.js';
import { numero } from './numero.js';
import { elegirPartidas } from './estimacion.js';
import { cantidadesDe, resumenDe } from '../planos/resumen.js';
import type {
  AgregarPartidaDto,
  AprobarDto,
  CrearCotizacionDto,
  EstadoDto,
  GuardarCotizacionDto,
} from './cotizaciones.dto.js';

const PROYECTO = {
  select: {
    id: true,
    nombre: true,
    tipoObra: true,
    ubicacion: true,
    cliente: { select: { id: true, nombre: true } },
  },
} as const;
const DETALLE = {
  proyecto: PROYECTO,
  plano: {
    select: { id: true, nombre: true, medidas: true, escalas: true, cantidades: true, alturaMuros: true },
  },
  secciones: { orderBy: { orden: 'asc' } },
  partidas: { orderBy: { orden: 'asc' } },
} satisfies Prisma.CotizacionInclude;
type Completa = Prisma.CotizacionGetPayload<{ include: typeof DETALLE }> & {
  versiones: { id: string; revision: number; estado: EstadoCotizacion }[];
};

const YA_APROBADA = 'La cotización está aprobada y no se puede modificar. Cree una nueva versión';
const texto = (d: Prisma.Decimal | null) => d?.toFixed() ?? null;
const json = (a: ApuCopiado | null) =>
  a ? (a as unknown as Prisma.InputJsonObject) : Prisma.DbNull;
const conMargenes = (s: SesionActiva) => s.permisos.includes('cotizaciones.margenes');

function datosDe(c: Completa): DatosCotizacion {
  return {
    areas: c.areas.map((a) => a.toFixed()),
    tasas: Object.fromEntries(TASAS.map((t) => [t, c[t].toFixed()])) as Record<Tasa, string>,
    descuentoModo: c.descuentoModo,
    descuento: c.descuento.toFixed(),
    secciones: c.secciones,
    partidas: c.partidas.map((p) => ({
      id: p.id,
      seccionId: p.seccionId,
      incluida: p.incluida,
      unidad: p.unidad,
      metodo: p.metodo,
      cantidadBase: texto(p.cantidadBase),
      metradoPlano: texto(p.metradoPlano),
      metradoManual: texto(p.metradoManual),
      precioManual: texto(p.precioManual),
      apu: p.apu as unknown as ApuCopiado | null,
    })),
  };
}

@Injectable()
export class CotizacionesServicio {
  constructor(private readonly bd: Bd) {}

  private async obtener(tx: Tx, id: string): Promise<Completa> {
    const c = await tx.cotizacion.findUnique({ where: { id }, include: DETALLE });
    if (!c) throw new NotFoundException('La cotización no existe');
    const versiones = await tx.cotizacion.findMany({
      where: { anio: c.anio, correlativo: c.correlativo },
      select: { id: true, revision: true, estado: true },
      orderBy: { revision: 'asc' },
    });
    return { ...c, versiones };
  }

  /** Quien no puede ver márgenes recibe solo costos directos. */
  private presentar(c: Completa, s: SesionActiva) {
    const datos = datosDe(c);
    const r = calcularCotizacion(datos);
    const { partidas, secciones, areaTotal, costoDirecto, porRubro } = r;
    return {
      id: c.id,
      numero: numero(c),
      titulo: c.titulo,
      notas: c.notas,
      condiciones: c.condiciones,
      validezDias: c.validezDias,
      revision: c.revision,
      versiones: c.versiones,
      aprobadoPor: c.aprobadoPor,
      aprobadoEn: c.aprobadoEn,
      estado: c.estado,
      moneda: c.moneda,
      porActividades: c.porActividades,
      version: c.version,
      creadoPor: c.creadoPor,
      creadoEn: c.creadoEn,
      actualizadoEn: c.actualizadoEn,
      proyecto: c.proyecto,
      plano: c.plano && {
        id: c.plano.id,
        nombre: c.plano.nombre,
        ...resumenDe(c.plano),
        cantidades: cantidadesNuevas(c),
      },
      areas: datos.areas,
      margenes: conMargenes(s)
        ? { ...datos.tasas, descuentoModo: datos.descuentoModo, descuento: datos.descuento }
        : null,
      secciones: c.secciones.map(({ id, padreId, codigo, nombre, incluida }) => ({
        id,
        padreId,
        codigo,
        nombre,
        incluida,
      })),
      partidas: c.partidas.map((p, i) => ({
        ...datos.partidas[i]!,
        origenId: p.origenId,
        origenPlano: p.origenPlano,
        codigo: p.codigo,
        nombre: p.nombre,
        especificacion: p.especificacion,
      })),
      calculo: conMargenes(s) ? r : { partidas, secciones, areaTotal, costoDirecto, porRubro },
    };
  }

  /** Paso final de todo cambio: el servidor calcula y guarda los importes. */
  private async cerrar(
    tx: Tx,
    s: SesionActiva,
    id: string,
    accion: string,
    anterior: Completa | null,
    extra: object = {},
  ) {
    const c = await this.obtener(tx, id);
    const { costoDirecto, total } = calcularCotizacion(datosDe(c));
    // El límite de la columna es 14 enteros; antes que un error de la base, uno claro.
    if (total.length > 17) throw new BadRequestException('El importe es demasiado grande. Revise los metrados');
    await tx.cotizacion.update({ where: { id }, data: { costoDirecto, total } });
    const cambios = resumirCambios(anterior, c);
    await auditar(tx, s, {
      accion,
      entidad: 'cotizacion',
      entidadId: id,
      ...(anterior ? { anterior: cambios.anterior } : {}),
      nuevo: { ...cambios.nuevo, ...extra },
    });
    return this.presentar(c, s);
  }

  /** Bloquea la fila con la versión leída: dos cambios simultáneos no se mezclan. */
  private async abrir(tx: Tx, id: string, version: number): Promise<Completa> {
    const previa = await tx.cotizacion.findUnique({ where: { id }, select: { estado: true } });
    if (previa?.estado === 'APROBADA') throw new ConflictException(YA_APROBADA);
    exigirVersion(
      await tx.cotizacion.updateMany({ where: { id, version }, data: { version: { increment: 1 } } }),
    );
    const c = await this.obtener(tx, id);
    if (c.estado !== 'BORRADOR') throw new ConflictException('La cotización está anulada y no se puede editar');
    return c;
  }

  async listar(s: SesionActiva) {
    const filas = await this.bd.con(s, (tx) =>
      tx.cotizacion.findMany({
        orderBy: [{ anio: 'desc' }, { correlativo: 'desc' }, { revision: 'desc' }],
        include: { proyecto: PROYECTO },
      }),
    );
    return filas.map((c) => ({
      id: c.id,
      numero: numero(c),
      titulo: c.titulo,
      estado: c.estado,
      reemplazada: filas.some(
        (o) => o.anio === c.anio && o.correlativo === c.correlativo && o.revision > c.revision && o.estado === 'APROBADA',
      ),
      moneda: c.moneda,
      version: c.version,
      proyecto: c.proyecto,
      pisos: c.areas.length,
      areaTotal: c.areas.reduce((t, a) => t.plus(a), new Prisma.Decimal(0)),
      costoDirecto: c.costoDirecto.toFixed(2),
      total: conMargenes(s) ? c.total.toFixed(2) : null,
      actualizadoEn: c.actualizadoEn,
    }));
  }

  detalle(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => this.presentar(await this.obtener(tx, id), s));
  }

  private bloquearNumeros(tx: Tx, s: SesionActiva) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cotizacion:${s.empresaId}`}, 0))`;
  }

  /** Correlativo anual por empresa, sin saltos ni repetidos. */
  private async siguienteNumero(tx: Tx, s: SesionActiva) {
    await this.bloquearNumeros(tx, s);
    const anio = Number(
      new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Lima' }).format(new Date()),
    );
    const { _max } = await tx.cotizacion.aggregate({ where: { anio }, _max: { correlativo: true } });
    return { anio, correlativo: (_max.correlativo ?? 0) + 1 };
  }

  crear(s: SesionActiva, dto: CrearCotizacionDto) {
    const porActividades = !!dto.porActividades;
    exigirArea(porActividades, dto.areas);
    if (dto.catalogoIds && !porActividades)
      throw new BadRequestException('Solo una cotización por actividades empieza con partidas elegidas');
    return this.bd.con(s, async (tx) => {
      const proyecto = await tx.proyecto.findUnique({ where: { id: dto.proyectoId } });
      if (!proyecto) throw new NotFoundException('El proyecto no existe');
      if (dto.planoId) {
        const plano = await tx.plano.findUnique({ where: { id: dto.planoId }, select: { proyectoId: true } });
        if (plano?.proyectoId !== proyecto.id) throw new NotFoundException('El plano no existe en este proyecto');
      }
      const empresa = await tx.empresa.findUniqueOrThrow({ where: { id: s.empresaId } });
      const especialidades = await tx.especialidad.findMany({
        where: { activo: true },
        orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
      });
      const id = randomUUID();
      const seccionDe = new Map(especialidades.map((e) => [e.id, randomUUID()]));
      // Solo las que se estiman por área o se sugieren. Las demás se agregan desde el catálogo.
      const catalogo = porActividades ? [] : elegirPartidas(
        (
          await leerCatalogo(tx, { activo: true, OR: [{ metodo: { not: null } }, { sugerida: true }] })
        ).filter((p) => seccionDe.has(p.especialidadId)),
      );
      await tx.cotizacion.create({
        data: {
          id,
          empresaId: s.empresaId,
          proyectoId: proyecto.id,
          planoId: dto.planoId ?? null,
          ...(await this.siguienteNumero(tx, s)),
          titulo: dto.titulo,
          moneda: empresa.moneda,
          porActividades,
          areas: dto.areas,
          gastosGenerales: empresa.gastosGenerales,
          utilidad: empresa.utilidad,
          igv: empresa.igv,
          costoDirecto: 0,
          total: 0,
          creadoPor: s.nombre,
        },
      });
      // Primero las principales: las hijas las referencian.
      for (const principales of [true, false])
        await tx.cotizacionSeccion.createMany({
          data: especialidades
            .map((e, orden) => ({ e, orden }))
            .filter(({ e }) => !(e.padreId && seccionDe.has(e.padreId)) === principales)
            .map(({ e, orden }) => ({
              id: seccionDe.get(e.id)!,
              empresaId: s.empresaId,
              cotizacionId: id,
              padreId: (e.padreId && seccionDe.get(e.padreId)) || null,
              origenId: e.id,
              codigo: e.codigo,
              nombre: e.nombre,
              orden,
            })),
        });
      await tx.cotizacionPartida.createMany({
        data: catalogo.map((p, orden) =>
          this.copiar(s, id, seccionDe.get(p.especialidadId)!, p, orden, p.sugerida),
        ),
      });
      if (dto.planoId) await this.medirConPlano(tx, s, id, true);
      if (dto.catalogoIds)
        await this.traerDelCatalogo(tx, s, await this.obtener(tx, id), dto.catalogoIds, dto.quitarDeLista);
      return this.cerrar(tx, s, id, 'cotizacion.crear', null);
    });
  }

  /**
   * Trae las cantidades del plano a las partidas que las usan. Lo que el plano no
   * mide queda estimado por área y lo escrito a mano no se toca.
   */
  private async medirConPlano(tx: Tx, s: SesionActiva, id: string, nueva: boolean) {
    const c = await this.obtener(tx, id);
    if (!c.plano) throw new BadRequestException('Esta cotización no viene de un plano');
    const { metrados } = cantidadesDe(c.plano);
    for (const p of c.partidas) {
      const valor = (p.origenPlano && metrados[p.origenPlano as MetradoPlano]) || null;
      // Lo que el plano mide en cero no se construye. Después, encenderlo o no es decisión de la persona.
      const incluida = nueva && valor !== null && Number(valor) === 0 ? false : p.incluida;
      if (valor !== texto(p.metradoPlano) || incluida !== p.incluida)
        await tx.cotizacionPartida.update({ where: { id: p.id }, data: { metradoPlano: valor, incluida } });
    }
    // Por actividades solo lleva lo que la persona agregó.
    if (c.porActividades) return;
    for (const [clave, valor] of Object.entries(metrados)) {
      if (Number(valor) === 0) continue;
      const suyas = c.partidas.filter((p) => p.origenPlano === clave);
      if (suyas.some((p) => p.incluida) || (suyas.length && !nueva)) continue;
      if (suyas.length) {
        await tx.cotizacionPartida.update({ where: { id: suyas[0]!.id }, data: { incluida: true } });
        continue;
      }
      // El plano trae algo que la estimación por área no contempla, como las mamparas.
      const [p] = await leerCatalogo(tx, { activo: true, metradoPlano: clave, especialidad: { activo: true } });
      if (!p) continue;
      const seccionId = await this.seccionPara(tx, s, c, p.especialidadId);
      const orden = Math.max(-1, ...c.partidas.map((x) => x.orden)) + 1;
      await tx.cotizacionPartida.create({
        data: { ...this.copiar(s, id, seccionId, p, orden, true), metradoPlano: valor },
      });
    }
  }

  /** Trae las áreas y cantidades vigentes del plano. Conserva lo escrito a mano. */
  actualizarDesdePlano(s: SesionActiva, id: string, version: number) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.abrir(tx, id, version);
      const { areas, pendientes } = anterior.plano ? resumenDe(anterior.plano) : { areas: [], pendientes: [] };
      if (pendientes.length) throw new BadRequestException(`Complete primero el plano. ${pendientes[0]}`);
      if (areas.length) await tx.cotizacion.update({ where: { id }, data: { areas } });
      await this.medirConPlano(tx, s, id, false);
      return this.cerrar(tx, s, id, 'cotizacion.plano', anterior);
    });
  }

  private copiar(
    s: SesionActiva,
    cotizacionId: string,
    seccionId: string,
    p: Awaited<ReturnType<typeof leerCatalogo>>[number],
    orden: number,
    incluida: boolean,
  ) {
    return {
      id: randomUUID(),
      empresaId: s.empresaId,
      cotizacionId,
      seccionId,
      origenId: p.id,
      codigo: p.codigo,
      nombre: p.nombre,
      especificacion: p.especificacion,
      unidad: p.unidad.codigo,
      orden,
      incluida,
      metodo: p.metodo,
      cantidadBase: p.cantidadBase,
      origenPlano: p.metradoPlano,
      apu: json(p.apu),
    };
  }

  guardar(s: SesionActiva, id: string, dto: GuardarCotizacionDto) {
    if (dto.margenes && !conMargenes(s))
      throw new ForbiddenException('No puede cambiar utilidad, tasas ni descuento');
    if (dto.margenes?.descuentoModo === 'PORCENTAJE' && Number(dto.margenes.descuento) > 100)
      throw new BadRequestException('El descuento no puede pasar de 100 %');
    return this.bd.con(s, async (tx) => {
      const anterior = await this.abrir(tx, id, dto.version);
      exigirArea(anterior.porActividades, dto.areas);
      await tx.cotizacion.update({
        where: { id },
        data: {
          titulo: dto.titulo ?? null,
          notas: dto.notas ?? null,
          ...(dto.condiciones === undefined ? {} : { condiciones: dto.condiciones }),
          ...(dto.validezDias ? { validezDias: dto.validezDias } : {}),
          areas: dto.areas,
          ...dto.margenes,
        },
      });

      const secciones = new Map(anterior.secciones.map((x) => [x.id, x]));
      for (const { id: seccionId, incluida } of dto.secciones) {
        const previa = secciones.get(seccionId);
        if (!previa) throw new NotFoundException('Una especialidad no pertenece a esta cotización');
        if (previa.incluida !== incluida)
          await tx.cotizacionSeccion.update({ where: { id: seccionId }, data: { incluida } });
      }

      const partidas = new Map(anterior.partidas.map((x) => [x.id, x]));
      const igual = (a: Prisma.Decimal | null, b: string | null) =>
        a === null || b === null ? a === b : a.equals(b);
      for (const { id: partidaId, ...datos } of dto.partidas) {
        const previa = partidas.get(partidaId);
        if (!previa) throw new NotFoundException('Una partida no pertenece a esta cotización');
        if (
          previa.incluida !== datos.incluida ||
          previa.nombre !== datos.nombre ||
          !igual(previa.metradoManual, datos.metradoManual) ||
          !igual(previa.precioManual, datos.precioManual)
        )
          await tx.cotizacionPartida.update({ where: { id: partidaId }, data: datos });
      }

      const c = await this.obtener(tx, id);
      const { subtotal } = calcularCotizacion(datosDe(c));
      if (c.descuentoModo === 'MONTO' && c.descuento.greaterThan(subtotal))
        throw new BadRequestException('El descuento es mayor que el subtotal');
      return this.cerrar(tx, s, id, 'cotizacion.editar', anterior);
    });
  }

  cambiarEstado(s: SesionActiva, id: string, { estado, version }: EstadoDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.obtener(tx, id);
      if (anterior.estado === 'APROBADA') throw new ConflictException(YA_APROBADA);
      exigirVersion(
        await tx.cotizacion.updateMany({
          where: { id, version },
          data: { estado, version: { increment: 1 } },
        }),
      );
      return this.cerrar(tx, s, id, 'cotizacion.estado', anterior);
    });
  }

  /** Borradores y anuladas. Una aprobada se conserva siempre. */
  async eliminar(s: SesionActiva, id: string, version: number) {
    await this.bd.con(s, async (tx) => {
      const c = await this.obtener(tx, id);
      if (c.estado === 'APROBADA') throw new ConflictException('Una cotización aprobada no se puede eliminar');
      exigirVersion(
        await tx.cotizacion.updateMany({ where: { id, version }, data: { version: { increment: 1 } } }),
      );
      await tx.cotizacionPartida.deleteMany({ where: { cotizacionId: id } });
      await tx.cotizacionSeccion.updateMany({ where: { cotizacionId: id }, data: { padreId: null } });
      await tx.cotizacionSeccion.deleteMany({ where: { cotizacionId: id } });
      await tx.cotizacion.delete({ where: { id } });
      await auditar(tx, s, {
        accion: 'cotizacion.eliminar',
        entidad: 'cotizacion',
        entidadId: id,
        anterior: { numero: numero(c), proyecto: c.proyecto.nombre },
      });
    });
  }

  aprobar(s: SesionActiva, id: string, { version, aceptaSimulados }: AprobarDto) {
    return this.bd.con(s, async (tx) => {
      const c = await this.abrir(tx, id, version);
      const datos = datosDe(c);
      const r = calcularCotizacion(datos);
      const { simuladas, sinMetrado, sinPrecio, incompletas } = revisarCotizacion(datos, r);
      const nombres = (ids: string[]) => {
        const l = c.partidas.filter((p) => ids.includes(p.id)).map((p) => p.nombre);
        return l.slice(0, 4).join(', ') + (l.length > 4 ? ` y ${l.length - 4} más` : '');
      };
      if (sinMetrado.length)
        throw new BadRequestException(`Falta el metrado de: ${nombres(sinMetrado)}. Escríbalo o desmarque la partida`);
      if (sinPrecio.length || incompletas.length)
        throw new BadRequestException(
          `Falta cotizar: ${nombres([...sinPrecio, ...incompletas])}. Escriba el precio o desmarque la partida`,
        );
      if (Number(r.total) === 0) throw new BadRequestException('La cotización no tiene importe');
      if (simuladas.length && !aceptaSimulados)
        throw new BadRequestException(`${simuladas.length} partidas usan precios simulados. Reemplácelos o acéptelos al aprobar`);
      await tx.cotizacion.update({
        where: { id },
        data: {
          estado: 'APROBADA',
          aprobadoPor: s.nombre,
          aprobadoEn: new Date(),
          emision: (await this.emisionDe(tx, s, c)) as unknown as Prisma.InputJsonObject,
          costoDirecto: r.costoDirecto,
          total: r.total,
        },
      });
      const aprobada = await this.obtener(tx, id);
      const cambios = resumirCambios(c, aprobada);
      await auditar(tx, s, {
        accion: 'cotizacion.aprobar',
        entidad: 'cotizacion',
        entidadId: id,
        anterior: cambios.anterior,
        nuevo: { ...cambios.nuevo, ...(simuladas.length ? { preciosSimulados: simuladas.length } : {}) },
      });
      return this.presentar(aprobada, s);
    });
  }

  private async emisionDe(tx: Tx, s: SesionActiva, c: Completa): Promise<Emision> {
    const e = await tx.empresa.findUniqueOrThrow({ where: { id: s.empresaId } });
    const p = await tx.proyecto.findUniqueOrThrow({ where: { id: c.proyectoId }, include: { cliente: true } });
    const { razonSocial, ruc, direccion, telefono, correo, representanteLegal } = e;
    const { nombre, tipoDocumento, documento, contacto, direccion: domicilio } = p.cliente;
    return {
      empresa: { razonSocial, ruc, direccion, telefono, correo, representanteLegal },
      cliente: { nombre, tipoDocumento, documento, contacto, direccion: domicilio },
      proyecto: { nombre: p.nombre, ubicacion: p.ubicacion, tipoObra: p.tipoObra },
    };
  }

  /** Lo que se imprime. Una aprobada usa los datos del día en que se aprobó. */
  documento(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      const c = await this.obtener(tx, id);
      const datos = datosDe(c);
      const emision = (c.emision as unknown as Emision | null) ?? (await this.emisionDe(tx, s, c));
      return armarDocumento({ ...c, numero: numero(c), datos, calculo: calcularCotizacion(datos), emision });
    });
  }

  /** Copia editable de una aprobada, con el mismo número. */
  nuevaVersion(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      // El mismo candado de los números: dos personas no crean la misma versión.
      await this.bloquearNumeros(tx, s);
      const origen = await this.obtener(tx, id);
      if (origen.estado !== 'APROBADA')
        throw new ConflictException('Solo se crea una versión nueva de una cotización aprobada');
      const abierta = origen.versiones.find((v) => v.estado === 'BORRADOR');
      if (abierta) throw new ConflictException(`La versión ${abierta.revision} ya está en borrador. Continúe con ella`);
      return this.clonar(tx, s, origen, 'cotizacion.version', {
        revision: Math.max(...origen.versiones.map((v) => v.revision)) + 1,
        titulo: origen.titulo,
      });
    });
  }

  duplicar(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      const origen = await this.obtener(tx, id);
      return this.clonar(tx, s, origen, 'cotizacion.duplicar', {
        ...(await this.siguienteNumero(tx, s)),
        revision: 1,
        titulo: `${origen.titulo ?? numero(origen)} (copia)`.slice(0, 120),
      });
    });
  }

  private async clonar(
    tx: Tx,
    s: SesionActiva,
    origen: Completa,
    accion: string,
    cambios: { revision: number; titulo: string | null; anio?: number; correlativo?: number },
  ) {
    const { proyecto: _, plano: __, versiones: ___, secciones, partidas, ...datos } = origen;
    const nuevoId = randomUUID();
    const ids = new Map(secciones.map((x) => [x.id, randomUUID()]));
    await tx.cotizacion.create({
      data: {
        ...datos,
        id: nuevoId,
        ...cambios,
        estado: 'BORRADOR',
        aprobadoPor: null,
        aprobadoEn: null,
        emision: Prisma.DbNull,
        version: 1,
        creadoPor: s.nombre,
        creadoEn: undefined,
        actualizadoEn: undefined,
      },
    });
    for (const principales of [true, false])
      await tx.cotizacionSeccion.createMany({
        data: secciones
          .filter((x) => !x.padreId === principales)
          .map((x) => ({
            ...x,
            id: ids.get(x.id)!,
            cotizacionId: nuevoId,
            padreId: x.padreId && ids.get(x.padreId)!,
          })),
      });
    await tx.cotizacionPartida.createMany({
      data: partidas.map((p) => ({
        ...p,
        id: randomUUID(),
        cotizacionId: nuevoId,
        seccionId: ids.get(p.seccionId)!,
        apu: json(p.apu as unknown as ApuCopiado | null),
      })),
    });
    return this.cerrar(tx, s, nuevoId, accion, null, { origen: numero(origen) });
  }

  /** Copia partidas del catálogo con su APU y, si el plano las mide, con su metrado. */
  private async traerDelCatalogo(tx: Tx, s: SesionActiva, c: Completa, ids: string[], quitarDeLista = false) {
    if (quitarDeLista && !s.permisos.includes('catalogo.editar'))
      throw new ForbiddenException('No puede cambiar la lista de APU');
    const elegidas = await leerCatalogo(tx, { id: { in: ids } });
    if (elegidas.length !== ids.length) throw new NotFoundException('Una partida no existe en el catálogo');
    const metrados = c.plano ? cantidadesDe(c.plano).metrados : {};
    const yaEstan = new Set(c.partidas.filter((p) => p.incluida).map((p) => p.origenId));
    let orden = Math.max(-1, ...c.partidas.map((p) => p.orden)) + 1;
    for (const p of elegidas) {
      const seccionId = await this.seccionPara(tx, s, c, p.especialidadId);
      await tx.cotizacionPartida.create({
        data: {
          ...this.copiar(s, c.id, seccionId, p, orden++, true),
          // Repetida es para separar el metrado: con el del plano o el estimado contaría dos veces.
          ...(yaEstan.has(p.id)
            ? { metodo: null, cantidadBase: null, origenPlano: null }
            : { metradoPlano: metrados[p.metradoPlano as MetradoPlano] ?? null }),
        },
      });
    }
    if (!quitarDeLista) return;
    await tx.partida.updateMany({ where: { id: { in: ids } }, data: { enLista: false } });
    for (const { id, nombre } of elegidas)
      await auditar(tx, s, { accion: 'partida.quitar', entidad: 'partida', entidadId: id, nuevo: { nombre } });
  }

  agregar(s: SesionActiva, id: string, dto: AgregarPartidaDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.abrir(tx, id, dto.version);
      const orden = Math.max(-1, ...anterior.partidas.map((p) => p.orden)) + 1;
      if (dto.catalogoIds) {
        await this.traerDelCatalogo(tx, s, anterior, dto.catalogoIds, dto.quitarDeLista);
      } else {
        const seccion = anterior.secciones.find((x) => x.id === dto.seccionId);
        if (!seccion) throw new NotFoundException('La especialidad no pertenece a esta cotización');
        const propias = anterior.partidas
          .filter((p) => p.seccionId === seccion.id && !p.origenId)
          .map((p) => Number(/\.X(\d+)$/.exec(p.codigo)?.[1] ?? 0));
        await tx.cotizacionPartida.create({
          data: {
            id: randomUUID(),
            empresaId: s.empresaId,
            cotizacionId: id,
            seccionId: seccion.id,
            codigo: `${seccion.codigo}.X${Math.max(0, ...propias) + 1}`,
            nombre: dto.nombre!,
            unidad: dto.unidad!,
            orden,
            incluida: true,
            metradoManual: dto.metrado!,
            precioManual: dto.precio!,
          },
        });
      }
      return this.cerrar(tx, s, id, 'cotizacion.editar', anterior);
    });
  }

  /** La especialidad pudo crearse en el catálogo después que la cotización. */
  private async seccionPara(
    tx: Tx,
    s: SesionActiva,
    c: Completa,
    especialidadId: string,
    orden = Math.max(-1, ...c.secciones.map((x) => x.orden)) + 1,
  ): Promise<string> {
    const existente = c.secciones.find((x) => x.origenId === especialidadId);
    if (existente) return existente.id;
    const e = await tx.especialidad.findUniqueOrThrow({ where: { id: especialidadId } });
    const nueva = await tx.cotizacionSeccion.create({
      data: {
        id: randomUUID(),
        empresaId: s.empresaId,
        cotizacionId: c.id,
        padreId: e.padreId && (await this.seccionPara(tx, s, c, e.padreId, orden)),
        origenId: e.id,
        codigo: e.codigo,
        nombre: e.nombre,
        orden: orden + (e.padreId ? 1 : 0),
      },
    });
    c.secciones.push(nueva);
    return nueva.id;
  }

  quitar(s: SesionActiva, id: string, partidaId: string, version: number) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.abrir(tx, id, version);
      const { count } = await tx.cotizacionPartida.deleteMany({
        where: { id: partidaId, cotizacionId: id },
      });
      if (!count) throw new NotFoundException('La partida no pertenece a esta cotización');
      return this.cerrar(tx, s, id, 'cotizacion.editar', anterior);
    });
  }

  private async vigentes(tx: Tx, c: Completa) {
    const ids = c.partidas.flatMap((p) => p.origenId ?? []);
    const catalogo = new Map((await leerCatalogo(tx, { id: { in: ids } })).map((p) => [p.id, p.apu]));
    return c.partidas.flatMap((p) => {
      const nuevo = p.origenId && catalogo.get(p.origenId);
      const actual = p.apu as unknown as ApuCopiado | null;
      return nuevo && firmaApu(nuevo) !== firmaApu(actual) ? [{ partida: p, actual, nuevo }] : [];
    });
  }

  compararCatalogo(s: SesionActiva, id: string) {
    return this.bd.con(s, async (tx) => {
      const c = await this.obtener(tx, id);
      const cambios = await this.vigentes(tx, c);
      const apu = new Map(cambios.map((x) => [x.partida.id, x.nuevo]));
      const datos = datosDe(c);
      const antes = calcularCotizacion(datos);
      const despues = calcularCotizacion({
        ...datos,
        partidas: datos.partidas.map((p) => ({ ...p, apu: apu.get(p.id) ?? p.apu })),
      });
      const clave = conMargenes(s) ? 'total' : 'costoDirecto';
      return {
        antes: antes[clave],
        despues: despues[clave],
        partidas: cambios.map(({ partida: p, actual, nuevo }) => ({
          id: p.id,
          codigo: p.codigo,
          nombre: p.nombre,
          incluida: antes.partidas[p.id]!.activa,
          precioManual: p.precioManual !== null,
          antes: actual ? calcularApu(actual).precioUnitario : '0.00',
          despues: calcularApu(nuevo).precioUnitario,
        })),
      };
    });
  }

  /** Conserva los metrados y precios escritos a mano. */
  actualizarDesdeCatalogo(s: SesionActiva, id: string, version: number) {
    return this.bd.con(s, async (tx) => {
      const anterior = await this.abrir(tx, id, version);
      for (const { partida, nuevo } of await this.vigentes(tx, anterior))
        await tx.cotizacionPartida.update({ where: { id: partida.id }, data: { apu: json(nuevo) } });
      return this.cerrar(tx, s, id, 'cotizacion.actualizar', anterior);
    });
  }
}

function exigirArea(porActividades: boolean, areas: readonly string[]) {
  if (!porActividades && !areas.length) throw new BadRequestException('Escriba el área de al menos un piso');
}

/** Si las partidas de un borrador no tienen lo último que se midió en el plano. */
function cantidadesNuevas(c: Completa): boolean {
  if (c.estado !== 'BORRADOR' || !c.plano) return false;
  const { metrados } = cantidadesDe(c.plano);
  return c.partidas.some(
    (p) => p.origenPlano && Number(metrados[p.origenPlano as MetradoPlano] ?? -1) !== Number(p.metradoPlano ?? -1),
  );
}

/** Para el historial: datos generales y solo las partidas que cambiaron. */
function resumirCambios(anterior: Completa | null, nuevo: Completa) {
  const describir = (c: Completa) => {
    const r = calcularCotizacion(datosDe(c));
    return {
      base: {
        codigo: numero(c),
        nombre: c.proyecto.nombre,
        titulo: c.titulo,
        notas: c.notas,
        condiciones: c.condiciones,
        validezDias: c.validezDias,
        estado: c.estado,
        areas: c.areas,
        ...Object.fromEntries(TASAS.map((t) => [t, c[t]])),
        descuento: `${c.descuento.toFixed()}${c.descuentoModo === 'PORCENTAJE' ? ' %' : ''}`,
        costoDirecto: r.costoDirecto,
        total: r.total,
        excluidas: c.secciones.filter((x) => !x.incluida).map((x) => x.nombre),
      },
      partidas: c.partidas.map((p) => {
        const x = r.partidas[p.id]!;
        return `${p.codigo} ${p.nombre}: ${p.incluida ? `${x.metrado} ${p.unidad} × ${x.precioUnitario}` : 'excluida'}`;
      }),
    };
  };
  const n = describir(nuevo);
  if (!anterior) return { nuevo: n.base };
  const a = describir(anterior);
  // Cambiar el área mueve casi todas las partidas: el área ya lo explica.
  const mismaArea = String(anterior.areas) === String(nuevo.areas);
  const solo = (x: string[], y: string[]) => {
    const otras = new Set(y);
    return x.filter((p) => !otras.has(p));
  };
  return {
    anterior: { ...a.base, ...(mismaArea ? { partidas: solo(a.partidas, n.partidas) } : {}) },
    nuevo: { ...n.base, ...(mismaArea ? { partidas: solo(n.partidas, a.partidas) } : {}) },
  };
}
