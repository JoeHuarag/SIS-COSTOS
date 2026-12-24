/**
 * Único programa que consulta internet. Lee la web pública de CAPECO y
 * devuelve la tabla vigente. No recibe datos, no guarda nada y no conoce
 * ninguna clave: la API, la base de datos y el ingreso siguen sin internet.
 */
import { createServer } from 'node:http';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { elegirTabla, hoyEnLima, leerTabla, porFilas, type TablaCapeco } from './tabla.js';

const SITIOS = ['capeco.org', 'www.capeco.org'];
const BUSCAR = 'https://capeco.org/wp-json/wp/v2/search?type=post&subtype=post&per_page=20&_fields=title,url&search=';
const MAXIMO = 15 * 1024 * 1024;

const esCapeco = (url: string) => {
  const u = URL.parse(url);
  return u?.protocol === 'https:' && SITIOS.includes(u.hostname);
};

async function bajar(url: string): Promise<Uint8Array> {
  if (!esCapeco(url)) throw new Error('Dirección ajena a CAPECO');
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok || !r.body || !esCapeco(r.url)) throw new Error(`CAPECO respondió ${r.status}`);
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
    if ((total += p.length) > MAXIMO) throw new Error('Documento demasiado grande');
    partes.push(p);
  }
  return new Uint8Array(Buffer.concat(partes));
}
const bajarTexto = async (url: string) => new TextDecoder().decode(await bajar(url));

async function textoPdf(datos: Uint8Array): Promise<string> {
  const tarea = getDocument({ data: datos, disableFontFace: true, verbosity: 0 });
  try {
    const pdf = await tarea.promise;
    const paginas: string[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) {
      const { items } = await (await pdf.getPage(i)).getTextContent();
      paginas.push(porFilas(items.filter((x) => 'str' in x)));
    }
    return paginas.join('\n');
  } finally {
    await tarea.destroy();
  }
}

/** El comunicado de cada año enlaza su tabla de remuneraciones. */
async function buscar(): Promise<TablaCapeco | null> {
  const listas = await Promise.all(
    ['remuneraciones', 'convencion colectiva'].map(
      async (t) => JSON.parse(await bajarTexto(BUSCAR + encodeURIComponent(t))) as { title: string; url: string }[],
    ),
  );
  const notas = [...new Set(listas.flat().map((n) => n.url))].filter(esCapeco).slice(0, 12);
  const enlaces = new Set<string>();
  for (const r of await Promise.allSettled(notas.map(async (n) => [n, await bajarTexto(n)] as const))) {
    if (r.status === 'rejected') continue;
    const [base, pagina] = r.value;
    for (const [, h] of pagina.matchAll(/href="([^"]*remuneraci[^"]*\.pdf)"/gi)) {
      const u = URL.parse(h!.replaceAll('&amp;', '&'), base)?.href;
      if (u && esCapeco(u)) enlaces.add(u);
    }
  }
  const tablas: TablaCapeco[] = [];
  for (const url of [...enlaces].slice(0, 4)) {
    try {
      const t = leerTabla(await textoPdf(await bajar(url)), url);
      if (t) tablas.push(t);
    } catch (e) {
      console.error(`No se pudo leer ${url}:`, (e as Error).message);
    }
  }
  return elegirTabla(tablas, hoyEnLima());
}

let enCurso: Promise<TablaCapeco | null> | null = null;
createServer((req, res) => {
  const responder = (estado: number, cuerpo: unknown) =>
    res.writeHead(estado, { 'content-type': 'application/json' }).end(JSON.stringify(cuerpo));
  if (req.url === '/salud') return void responder(200, {});
  if (req.url !== '/tabla') return void responder(404, {});
  // Varias personas a la vez hacen una sola consulta.
  enCurso ??= buscar().finally(() => (enCurso = null));
  enCurso.then(
    (tabla) => responder(200, { tabla }),
    (e: Error) => {
      console.error('CAPECO no respondió:', e.message);
      responder(502, {});
    },
  );
}).listen(3001, () => console.log('Consulta de CAPECO lista.'));
