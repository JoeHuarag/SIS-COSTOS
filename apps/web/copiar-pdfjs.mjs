// Copia los archivos que el lector de PDF pide mientras trabaja: así no usa internet.
import { cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const origen = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')));
const destino = fileURLToPath(new URL('public/pdfjs/', import.meta.url));
rmSync(destino, { recursive: true, force: true });
for (const ruta of ['cmaps', 'standard_fonts', 'wasm/openjpeg_nowasm_fallback.js', 'wasm/jbig2_nowasm_fallback.js'])
  cpSync(join(origen, ruta), join(destino, ruta), { recursive: true });
