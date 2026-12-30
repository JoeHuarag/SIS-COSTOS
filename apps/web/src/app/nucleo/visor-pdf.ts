import { GlobalWorkerOptions, getDocument, OPS, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { type Cantidad, type Escala, factorEscala, type Medida } from '@construct-cost/motor-calculo';
import { Iman, segmentosDe, trazosDe } from './iman';
import { leerCantidades } from './cantidades-plano';
import { cotasDibujadas } from './cotas-dibujadas';
import { type LecturaPlano, leerPagina, reunir } from './lectura-plano';
import { textosDe } from './textos-plano';

/** Se carga solo al abrir un plano. Todo sale de este servidor, sin internet. */
export function abrirPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  GlobalWorkerOptions.workerPort ??= new Worker(new URL('./visor-pdf.worker', import.meta.url), {
    type: 'module',
  });
  return getDocument({
    data,
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    useWasm: false,
  }).promise;
}
/** Un escaneo no tiene líneas: el imán queda vacío. */
export async function imanDe(pdf: PDFDocumentProxy, pagina: number): Promise<Iman> {
  const hoja = await pdf.getPage(pagina);
  return new Iman(segmentosDe(await hoja.getOperatorList(), OPS, hoja.getViewport({ scale: 1 }).transform));
}

const PAGINAS_MAXIMAS = 40;
/** Lee todas las láminas en este equipo, sin enviar el plano a ningún servicio. */
export async function leerPlano(pdf: PDFDocumentProxy, avance: (pagina: number) => void): Promise<LecturaPlano> {
  const paginas = [];
  for (let pagina = 1; pagina <= Math.min(pdf.numPages, PAGINAS_MAXIMAS); pagina++) {
    avance(pagina);
    const hoja = await pdf.getPage(pagina);
    const { width: w, height: h, transform } = hoja.getViewport({ scale: 1 });
    const segmentos = segmentosDe(await hoja.getOperatorList(), OPS, transform, 0);
    const textos = [
      ...textosDe(await hoja.getTextContent(), await hoja.getAnnotations(), transform),
      ...cotasDibujadas(segmentos, { w, h }),
    ];
    // Deja respirar a la pantalla entre láminas.
    await new Promise((r) => setTimeout(r));
    paginas.push({ pagina, segmentos: segmentos.length, lectura: leerPagina(segmentos, textos, { w, h }) });
  }
  return reunir(paginas);
}

/** Busca puertas, muros, columnas… dentro de cada contorno. También ocurre en este equipo. */
export async function leerCantidadesDe(
  pdf: PDFDocumentProxy,
  medidas: readonly Medida[],
  escalas: readonly Escala[],
): Promise<{ cantidades: Cantidad[]; avisos: string[] }> {
  const cantidades: Cantidad[] = [];
  const avisos: string[] = [];
  const capas = await pdf.getOptionalContentConfig();
  const contornos = medidas.filter((m) => m.tipo === 'AREA' && m.puntos.length > 2);
  for (const pagina of new Set(contornos.map((m) => m.pagina))) {
    const factor = factorEscala(escalas.find((e) => e.pagina === pagina));
    if (!factor) continue;
    const hoja = await pdf.getPage(pagina);
    const { transform } = hoja.getViewport({ scale: 1 });
    const trazos = trazosDe(await hoja.getOperatorList(), OPS, transform, (id) => capas.getGroup(id)?.name ?? '');
    const textos = textosDe(await hoja.getTextContent(), await hoja.getAnnotations(), transform);
    for (const m of contornos.filter((x) => x.pagina === pagina)) {
      await new Promise((r) => setTimeout(r));
      const hallazgos = leerCantidades(trazos, textos, m.puntos, factor);
      if (!hallazgos) avisos.push(`${m.nombre} tiene demasiadas líneas para reconocer sus elementos. Escriba sus cantidades.`);
      for (const { claro, cantidad, ancho, alto, ...h } of hallazgos ?? [])
        cantidades.push({
          ...h,
          id: crypto.randomUUID(),
          medidaId: m.id,
          cantidad: String(cantidad),
          ancho: ancho === null ? null : ancho.toFixed(2),
          alto: alto === null ? null : alto.toFixed(2),
          confirmada: claro,
        });
    }
  }
  return { cantidades, avisos };
}
export type { PDFDocumentProxy };
