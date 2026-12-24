import { GlobalWorkerOptions, getDocument, OPS, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Iman, segmentosDe } from './iman';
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
export type { PDFDocumentProxy };
