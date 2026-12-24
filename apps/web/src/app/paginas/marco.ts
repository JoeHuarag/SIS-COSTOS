import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { Api, Sesion } from '../nucleo/api';
import { Tema } from '../nucleo/tema';

const MENU = [
  { grupo: '', enlaces: [{ ruta: '/', icono: 'home', nombre: 'Inicio', permiso: null }] },
  {
    grupo: 'Comercial',
    enlaces: [
      { ruta: '/cotizaciones', icono: 'request_quote', nombre: 'Cotizaciones', permiso: 'cotizaciones.ver' },
      { ruta: '/planos', icono: 'architecture', nombre: 'Planos', permiso: 'cotizaciones.ver' },
      { ruta: '/proyectos', icono: 'apartment', nombre: 'Proyectos', permiso: 'comercial.ver' },
      { ruta: '/clientes', icono: 'handshake', nombre: 'Clientes', permiso: 'comercial.ver' },
    ],
  },
  {
    grupo: 'Catálogo',
    enlaces: [
      { ruta: '/partidas', icono: 'list_alt', nombre: 'Partidas y APU', permiso: 'catalogo.ver' },
      { ruta: '/insumos', icono: 'inventory_2', nombre: 'Insumos', permiso: 'precios.ver' },
      { ruta: '/especialidades', icono: 'category', nombre: 'Especialidades', permiso: 'catalogo.ver' },
    ],
  },
  {
    grupo: 'Administración',
    enlaces: [
      { ruta: '/empresa', icono: 'business', nombre: 'Empresa', permiso: 'empresa.ver' },
      { ruta: '/usuarios', icono: 'group', nombre: 'Usuarios', permiso: 'usuarios.ver' },
      { ruta: '/roles', icono: 'admin_panel_settings', nombre: 'Roles', permiso: 'roles.ver' },
      { ruta: '/historial', icono: 'history', nombre: 'Historial', permiso: 'auditoria.ver' },
    ],
  },
];

@Component({
  selector: 'cc-marco',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSidenavModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  template: `
    <mat-sidenav-container class="h-dvh">
      <mat-sidenav
        [mode]="movil() ? 'over' : 'side'"
        [opened]="abierto()"
        (openedChange)="abierto.set($event)"
        class="lateral w-60!"
      >
        <div class="flex h-16 items-center gap-3 px-5">
          <img src="icono.svg" alt="" width="30" height="30" />
          <span class="font-semibold tracking-tight text-white">CONSTRUCT COST</span>
        </div>
        <nav aria-label="Principal" class="grid gap-1 px-3 py-2">
          @for (g of menu(); track g.grupo) {
            @if (g.grupo) {
              <h2 class="px-3 pt-4 pb-1 text-xs font-semibold text-[#93a9b8]">{{ g.grupo }}</h2>
            }
            @for (m of g.enlaces; track m.ruta) {
              <a
                [routerLink]="m.ruta"
                routerLinkActive="elegido"
                ariaCurrentWhenActive="page"
                [routerLinkActiveOptions]="{ exact: m.ruta === '/' }"
                (click)="movil() && abierto.set(false)"
                class="enlace flex h-11 items-center gap-3 rounded-lg px-3"
              >
                <mat-icon aria-hidden="true">{{ m.icono }}</mat-icon>{{ m.nombre }}
              </a>
            }
          }
        </nav>
      </mat-sidenav>

      <mat-sidenav-content>
        <header
          class="sticky top-0 z-10 flex h-16 items-center gap-2 border-b border-linea bg-panel px-3 md:px-5"
        >
          <button
            mat-icon-button
            (click)="abierto.set(!abierto())"
            [attr.aria-expanded]="abierto()"
            aria-label="Mostrar u ocultar menú"
          >
            <mat-icon>menu</mat-icon>
          </button>
          <span class="min-w-0 flex-1 truncate font-medium">{{
            sesion.datos()?.empresa?.razonSocial
          }}</span>
          <button
            mat-icon-button
            (click)="tema.alternar()"
            [attr.aria-label]="tema.oscuro() ? 'Usar modo claro' : 'Usar modo oscuro'"
          >
            <mat-icon>{{ tema.oscuro() ? 'light_mode' : 'dark_mode' }}</mat-icon>
          </button>
          <button mat-icon-button [matMenuTriggerFor]="cuenta" aria-label="Mi cuenta">
            <mat-icon>account_circle</mat-icon>
          </button>
          <mat-menu #cuenta="matMenu" xPosition="before">
            <div class="border-b border-linea px-4 pt-1 pb-3">
              <div class="font-medium">{{ sesion.datos()?.usuario?.nombre }}</div>
              <div class="text-tenue">{{ sesion.datos()?.usuario?.correo }}</div>
              <div class="text-tenue">{{ sesion.datos()?.rol?.nombre }}</div>
            </div>
            <a mat-menu-item href="/auth/realms/construct-cost/account/" target="_blank" rel="noopener">
              <mat-icon>lock</mat-icon>Clave y doble factor
            </a>
            <button mat-menu-item (click)="salir()"><mat-icon>logout</mat-icon>Cerrar sesión</button>
          </mat-menu>
        </header>
        <main class="mx-auto max-w-6xl p-4 md:p-7"><router-outlet /></main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styles: `
    .lateral {
      --mat-sidenav-container-background-color: #163549;
      --mat-sidenav-container-divider-color: transparent;
      --mat-sidenav-container-shape: 0;
    }
    mat-sidenav-container {
      --mat-sidenav-content-background-color: var(--cc-fondo);
    }
    .enlace {
      color: #c3d3dd;
    }
    .enlace:hover {
      background: rgb(255 255 255 / 0.07);
    }
    .enlace:focus-visible {
      outline-color: #fff;
    }
    .elegido {
      background: #115c63 !important;
      color: #fff;
      font-weight: 600;
    }
  `,
})
export class Marco {
  private readonly api = inject(Api);
  protected readonly sesion = inject(Sesion);
  protected readonly tema = inject(Tema);
  protected readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 900px)')
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected readonly abierto = linkedSignal(() => !this.movil());
  protected readonly menu = computed(() =>
    MENU.map((g) => ({
      ...g,
      enlaces: g.enlaces.filter((m) => !m.permiso || this.sesion.puede(m.permiso)),
    })).filter((g) => g.enlaces.length),
  );

  protected async salir() {
    try {
      const { url } = await this.api.enviar<{ url: string }>('POST', 'auth/cerrar');
      location.assign(url);
    } catch (e) {
      this.api.avisarError(e);
    }
  }
}
