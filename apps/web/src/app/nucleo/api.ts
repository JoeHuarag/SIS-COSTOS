import {
  HttpClient,
  type HttpErrorResponse,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, firstValueFrom, throwError } from 'rxjs';

export interface DatosSesion {
  usuario: { id: string; nombre: string; correo: string };
  empresa: { id: string; razonSocial: string };
  rol: { id: string; nombre: string };
  permisos: string[];
  csrf: string;
}
export interface Empresa {
  id: string;
  razonSocial: string;
  ruc: string | null;
  direccion: string | null;
  representanteLegal: string | null;
  telefono: string | null;
  correo: string | null;
  moneda: string;
  igv: string;
  gastosGenerales: string;
  utilidad: string;
  horasJornada: string;
  version: number;
}
export interface Rol {
  id: string;
  codigo: string | null;
  nombre: string;
  descripcion: string | null;
  permisos: string[];
  version: number;
  usuarios: number;
  protegido: boolean;
}
export interface Permiso {
  codigo: string;
  grupo: string;
  nombre: string;
}
export interface Usuario {
  id: string;
  correo: string;
  nombres: string;
  apellidos: string;
  activo: boolean;
  rol: { id: string; nombre: string };
}
export interface RegistroHistorial {
  id: string;
  usuario: string;
  accion: string;
  anterior: Record<string, unknown> | null;
  nuevo: Record<string, unknown> | null;
  creadoEn: string;
}

@Injectable({ providedIn: 'root' })
export class Sesion {
  readonly datos = signal<DatosSesion | null>(null);
  puede(permiso: string): boolean {
    return this.datos()?.permisos.includes(permiso) ?? false;
  }
}

/** Agrega el token CSRF y lleva al ingreso cuando la sesión terminó. */
export const interceptorApi: HttpInterceptorFn = (req, siguiente) => {
  const sesion = inject(Sesion);
  const csrf = sesion.datos()?.csrf;
  const conToken =
    csrf && req.method !== 'GET' ? req.clone({ setHeaders: { 'X-CSRF-Token': csrf } }) : req;
  return siguiente(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status === 401 && sesion.datos()) {
        sesion.datos.set(null);
        location.assign('/ingresar?error=vencido');
      }
      return throwError(() => e);
    }),
  );
};

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(MatSnackBar);

  leer<T>(ruta: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(`/api/v1/${ruta}`));
  }
  leerArchivo(ruta: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`/api/v1/${ruta}`, { responseType: 'blob' }));
  }
  /** Guarda en la carpeta de descargas. */
  async descargar(ruta: string, nombre: string): Promise<void> {
    const url = URL.createObjectURL(await this.leerArchivo(ruta));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  enviar<T = void>(
    metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    ruta: string,
    body?: unknown,
  ): Promise<T> {
    return firstValueFrom(this.http.request<T>(metodo, `/api/v1/${ruta}`, { body }));
  }

  avisar(texto: string): void {
    this.avisos.open(texto, 'Cerrar', { duration: 5000, verticalPosition: 'top' });
  }
  avisarError(e: unknown): void {
    this.avisar(mensajeDe(e));
  }
}

export function mensajeDe(e: unknown): string {
  const r = e as Partial<HttpErrorResponse>;
  if (r.status === 0) return 'No hay conexión con el servidor';
  if (r.status === 429) return 'Demasiados intentos. Espere un momento';
  const m = (r.error as { message?: string | string[] } | null)?.message;
  if (r.status && r.status < 500 && m) return Array.isArray(m) ? m.join('. ') : m;
  return 'Ocurrió un error. Intente otra vez';
}
