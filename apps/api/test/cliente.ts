import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../../', import.meta.url));

/** Lee .env sin mostrarlo. */
export const env: Record<string, string> = Object.fromEntries(
  readFileSync(`${raiz}.env`, 'utf8')
    .split(/\r?\n/)
    .flatMap((l) => {
      const m = /^([A-Z_]+)=(.*)$/.exec(l);
      return m ? [[m[1]!, m[2]!.replace(/^'|'$/g, '')]] : [];
    }),
);
export const BASE = env.URL_PUBLICA!;

// Estas pruebas crean usuarios y empresas: nunca deben tocar datos reales.
if (!env.ADMIN_CORREO?.toLowerCase().endsWith('@prueba.pe'))
  throw new Error('Pruebas canceladas: la instalación no es de prueba (@prueba.pe)');

/** Ejecuta SQL dentro del contenedor con el usuario indicado. */
export function sql(usuario: 'construct_app' | 'construct_propietario', texto: string): string {
  return execFileSync(
    'docker',
    ['compose', 'exec', '-T', 'postgres', 'psql', '-U', usuario, '-d', 'construct', '-qAt', '-v', 'ON_ERROR_STOP=1'],
    { cwd: raiz, input: texto, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();
}

/** Navegador mínimo: conserva cookies y completa los formularios de Keycloak. */
export class Navegador {
  private cookies = new Map<string, string>();
  csrf = '';

  async pedir(url: string, init: RequestInit = {}): Promise<Response> {
    const r = await fetch(new URL(url, BASE), {
      redirect: 'manual',
      ...init,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(init.headers as Record<string, string>),
      },
    });
    for (const c of r.headers.getSetCookie()) {
      const [, nombre, valor] = /^([^=]+)=([^;]*)/.exec(c)!;
      if (valor && !/max-age=0/i.test(c)) this.cookies.set(nombre!, valor);
      else this.cookies.delete(nombre!);
    }
    return r;
  }

  cookie = (nombre: string) => this.cookies.get(nombre);

  /** Sigue redirecciones; devuelve la última respuesta y su URL. */
  private async seguir(url: string, init?: RequestInit) {
    let r = await this.pedir(url, init);
    let actual = url;
    while (r.status >= 300 && r.status < 400) {
      actual = new URL(r.headers.get('location')!, new URL(actual, BASE)).href;
      r = await this.pedir(actual);
    }
    return { url: new URL(actual, BASE), html: await r.text() };
  }

  /** Ingresa. Si se pide cambiar la clave temporal, usa `nueva`. */
  async ingresar(correo: string, clave: string, nueva = clave): Promise<URL> {
    let p = await this.seguir('/api/v1/auth/iniciar');
    for (let paso = 0; paso < 3 && p.url.pathname.startsWith('/auth/'); paso++) {
      const accion = /<form[^>]*action="([^"]+)"/.exec(p.html)?.[1]?.replaceAll('&amp;', '&');
      if (!accion) break;
      const cambia = p.html.includes('name="password-new"');
      if (paso > 0 && !cambia) break; // clave rechazada
      const datos: Record<string, string> = cambia
        ? { 'password-new': nueva, 'password-confirm': nueva }
        : { username: correo, password: clave };
      p = await this.seguir(accion, { method: 'POST', body: new URLSearchParams(datos) });
    }
    const s = await this.pedir('/api/v1/auth/sesion');
    if (s.ok) this.csrf = ((await s.json()) as { csrf: string }).csrf;
    return p.url;
  }

  api(metodo: string, ruta: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}) {
    return this.pedir(`/api/v1/${ruta}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', 'x-csrf-token': this.csrf, ...cabeceras },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  }

  async json<T>(ruta: string): Promise<T> {
    const r = await this.api('GET', ruta);
    if (!r.ok) throw new Error(`${ruta}: ${r.status} ${await r.text()}`);
    return (await r.json()) as T;
  }
}
