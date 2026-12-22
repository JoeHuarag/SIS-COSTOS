import type { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { type CanActivateFn, type CanDeactivateFn, Router } from '@angular/router';
import { Api, type DatosSesion, Sesion } from './api';

export const conSesion: CanActivateFn = async (_ruta, estado) => {
  const sesion = inject(Sesion);
  const api = inject(Api);
  const router = inject(Router);
  if (sesion.datos()) return true;
  try {
    sesion.datos.set(await api.leer<DatosSesion>('auth/sesion'));
    return true;
  } catch (e) {
    const sinServicio = (e as HttpErrorResponse).status !== 401;
    return router.createUrlTree(['/ingresar'], {
      queryParams: sinServicio ? { error: 'servicio' } : { volver: estado.url },
    });
  }
};

/** Solo oculta la pantalla. La autorización real la hace la API. */
export const conPermiso =
  (permiso: string): CanActivateFn =>
  () =>
    inject(Sesion).puede(permiso) || inject(Router).createUrlTree(['/']);

export interface ConCambios {
  hayCambios(): boolean;
}
export const sinCambiosPendientes: CanDeactivateFn<ConCambios> = (pagina) =>
  !pagina.hayCambios() || confirm('Hay cambios sin guardar. ¿Salir de todos modos?');
