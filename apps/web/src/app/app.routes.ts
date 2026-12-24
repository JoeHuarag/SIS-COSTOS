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
        path: 'cotizaciones',
        title: 'Cotizaciones · CONSTRUCT COST',
        canActivate: [conPermiso('cotizaciones.ver')],
        loadComponent: () => import('./paginas/cotizaciones').then((m) => m.Cotizaciones),
      },
      {
        path: 'cotizaciones/:id',
        title: 'Cotización · CONSTRUCT COST',
        canActivate: [conPermiso('cotizaciones.ver')],
        canDeactivate: [sinCambiosPendientes],
        loadComponent: () => import('./paginas/cotizacion').then((m) => m.CotizacionPagina),
      },
      {
        path: 'planos',
        title: 'Planos · CONSTRUCT COST',
        canActivate: [conPermiso('cotizaciones.ver')],
        loadComponent: () => import('./paginas/planos').then((m) => m.Planos),
      },
      {
        path: 'planos/:id',
        title: 'Medir plano · CONSTRUCT COST',
        canActivate: [conPermiso('cotizaciones.ver')],
        canDeactivate: [sinCambiosPendientes],
        loadComponent: () => import('./paginas/plano').then((m) => m.PlanoPagina),
      },
      {
        path: 'proyectos',
        title: 'Proyectos · CONSTRUCT COST',
        canActivate: [conPermiso('comercial.ver')],
        loadComponent: () => import('./paginas/proyectos').then((m) => m.Proyectos),
      },
      {
        path: 'clientes',
        title: 'Clientes · CONSTRUCT COST',
        canActivate: [conPermiso('comercial.ver')],
        loadComponent: () => import('./paginas/clientes').then((m) => m.Clientes),
      },
      {
        path: 'partidas',
        title: 'Partidas · CONSTRUCT COST',
        canActivate: [conPermiso('catalogo.ver')],
        loadComponent: () => import('./paginas/partidas').then((m) => m.Partidas),
      },
      {
        path: 'partidas/:id',
        title: 'Partida · CONSTRUCT COST',
        canActivate: [conPermiso('precios.ver')],
        canDeactivate: [sinCambiosPendientes],
        loadComponent: () => import('./paginas/partida').then((m) => m.PartidaPagina),
      },
      {
        path: 'insumos',
        title: 'Insumos · CONSTRUCT COST',
        canActivate: [conPermiso('precios.ver')],
        loadComponent: () => import('./paginas/insumos').then((m) => m.Insumos),
      },
      {
        path: 'especialidades',
        title: 'Especialidades · CONSTRUCT COST',
        canActivate: [conPermiso('catalogo.ver')],
        loadComponent: () => import('./paginas/especialidades').then((m) => m.Especialidades),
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
