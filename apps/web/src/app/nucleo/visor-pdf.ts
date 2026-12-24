import { GlobalWorkerOptions, getDocument, OPS, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Iman, segmentosDe } from './iman';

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
export type { PDFDocumentProxy };
