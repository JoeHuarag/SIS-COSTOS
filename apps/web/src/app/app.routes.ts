import type { Routes } from '@angular/router';
import { conPermiso, conSesion, sinCambiosPendientes } from './nucleo/guardias';

export const rutas: Routes = [
  {
    path: 'ingresar',
    title: 'Ingresar · CONSTRUCT COST',
    loadComponent: () => import('./paginas/ingresar').then((m) => m.Ingresar),
  },
  {
    path: '',
    canActivate: [conSesion],
    loadComponent: () => import('./paginas/marco').then((m) => m.Marco),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Inicio · CONSTRUCT COST',
        loadComponent: () => import('./paginas/inicio').then((m) => m.Inicio),
      },
      {
        path: 'empresa',
        title: 'Empresa · CONSTRUCT COST',
        canActivate: [conPermiso('empresa.ver')],
        canDeactivate: [sinCambiosPendientes],
        loadComponent: () => import('./paginas/empresa').then((m) => m.EmpresaPagina),
      },
      {
        path: 'usuarios',
        title: 'Usuarios · CONSTRUCT COST',
        canActivate: [conPermiso('usuarios.ver')],
        loadComponent: () => import('./paginas/usuarios').then((m) => m.Usuarios),
      },
      {
        path: 'roles',
        title: 'Roles · CONSTRUCT COST',
        canActivate: [conPermiso('roles.ver')],
        canDeactivate: [sinCambiosPendientes],
        loadComponent: () => import('./paginas/roles').then((m) => m.Roles),
      },
      {
        path: 'historial',
        title: 'Historial · CONSTRUCT COST',
        canActivate: [conPermiso('auditoria.ver')],
        loadComponent: () => import('./paginas/historial').then((m) => m.Historial),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
