import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { Api, type Empresa, Sesion, type Usuario } from '../nucleo/api';
import { importe, type Recurso, sinPrecio } from '../nucleo/catalogo';
import { type CotizacionResumen, NOMBRE_ESTADO } from '../nucleo/cotizacion';
import type { PlanoResumen } from '../nucleo/plano';
import { nuevaCotizacion } from './dialogo-nueva-cotizacion';

@Component({
  selector: 'cc-inicio',
  imports: [DatePipe, MatButtonModule, MatIconModule, RouterLink],
  template: `
    <h1 class="text-2xl font-semibold tracking-tight">Hola, {{ nombre() }}</h1>
    @if (editable) {
      <h2 class="mt-6 text-lg font-semibold">Nueva cotización</h2>
      <div class="mt-3 grid gap-4 md:grid-cols-2">
        @for (o of opciones; track o.nombre) {
          <button
            class="panel flex cursor-pointer items-start gap-4 p-5 text-left hover:border-acento hover:bg-acento/5"
            (click)="nueva(o.conPlano)"
          >
            <mat-icon class="mt-0.5 shrink-0 text-acento!" aria-hidden="true">{{ o.icono }}</mat-icon>
            <span>
              <span class="block text-base font-semibold">{{ o.nombre }}</span>
              <span class="mt-1 block text-tenue">{{ o.detalle }}</span>
            </span>
          </button>
        }
      </div>
    }
    @if (planos().length) {
      <h2 class="mt-8 text-lg font-semibold">Planos sin cotizar</h2>
      <ul class="panel mt-3 divide-y divide-linea">
        @for (p of planos(); track p.id) {
          <li>
            <a [routerLink]="['/planos', p.id]" class="flex flex-wrap items-center gap-x-4 px-5 py-3 hover:bg-acento/5">
              <span class="min-w-0 flex-1">
                <span class="block font-medium break-words text-acento">{{ p.nombre }}</span>
                <span class="text-tenue">{{ p.proyecto.nombre }}, {{ p.proyecto.cliente.nombre }}</span>
              </span>
              <span [class]="p.pendientes.length ? 'text-aviso' : 'text-tenue'">{{
                p.pendientes.length ? 'Falta medir' : 'Listo para cotizar'
              }}</span>
            </a>
          </li>
        }
      </ul>
    }
    @if (verCotizaciones) {
      <div class="mt-8 flex items-center gap-3">
        <h2 class="flex-1 text-lg font-semibold">Últimas cotizaciones</h2>
        @if (cotizaciones().length) {
          <a mat-button routerLink="/cotizaciones">Ver todas</a>
        }
      </div>
      <ul class="panel mt-3 divide-y divide-linea">
        @for (c of cotizaciones(); track c.id) {
          <li>
            <a [routerLink]="['/cotizaciones', c.id]" class="flex flex-wrap items-center gap-x-4 px-5 py-3 hover:bg-acento/5">
              <span class="min-w-0 flex-1">
                <span class="block font-medium"
                  ><span class="text-acento">{{ c.numero }}</span
                  >, {{ c.proyecto.nombre }}{{ c.titulo ? ', ' + c.titulo : '' }}</span
                >
                <span class="text-tenue">{{ c.proyecto.cliente.nombre }}, {{ c.actualizadoEn | date: 'dd/MM/yyyy' }}</span>
              </span>
              <span class="text-right">
                <span class="block font-medium tabular-nums">S/ {{ importe(c.total ?? c.costoDirecto) }}</span>
                <span class="text-tenue">{{ estado[c.estado] }}</span>
              </span>
            </a>
          </li>
        } @empty {
          <li class="p-5 text-tenue">{{ cargando() ? 'Cargando…' : 'Aún no hay cotizaciones.' }}</li>
        }
      </ul>
    }
    @if (pasos().length) {
      <h2 class="mt-8 text-lg font-semibold">Configuración pendiente</h2>
      <ul class="panel mt-3 divide-y divide-linea">
        @for (p of pasos(); track p.ruta) {
          <li>
            <a [routerLink]="p.ruta" class="block px-5 py-3 hover:bg-acento/5">
              <span class="block font-medium">{{ p.nombre }}</span>
              <span class="text-tenue">{{ p.detalle }}</span>
            </a>
          </li>
        }
      </ul>
    }
  `,
})
export class Inicio {
  private readonly api = inject(Api);
  private readonly sesion = inject(Sesion);
  private readonly dialogo = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly editable = this.sesion.puede('cotizaciones.editar');
  protected readonly verCotizaciones = this.sesion.puede('cotizaciones.ver');
  protected readonly importe = importe;
  protected readonly estado = NOMBRE_ESTADO;
  protected readonly opciones = [
    {
      conPlano: true,
      icono: 'architecture',
      nombre: 'Cotizar con plano',
      detalle: 'Cargue el PDF. Las áreas y varios metrados salen del plano.',
    },
    {
      conPlano: false,
      icono: 'edit_note',
      nombre: 'Cotizar sin plano',
      detalle: 'Elija las partidas y escriba el metrado, o estímelo por área.',
    },
  ];
  protected readonly cotizaciones = signal<CotizacionResumen[]>([]);
  /** Los que se quedaron a medio camino: cargados, pero sin cotización. */
  protected readonly planos = signal<PlanoResumen[]>([]);
  protected readonly cargando = signal(true);
  private readonly empresa = signal<Empresa | null>(null);
  private readonly usuarios = signal<Usuario[] | null>(null);
  private readonly recursos = signal<Recurso[] | null>(null);
  protected readonly nombre = computed(() => this.sesion.datos()?.usuario.nombre.split(' ')[0]);

  protected readonly pasos = computed(() => {
    const e = this.empresa();
    const u = this.usuarios();
    const r = this.recursos();
    const simulados = r?.filter((x) => x.simulado && x.activo).length ?? 0;
    const porCotizar = r?.filter((x) => x.activo && sinPrecio(x)).length ?? 0;
    return [
      ...(e
        ? [
            {
              ruta: '/empresa',
              nombre: 'Datos de la empresa',
              detalle: 'RUC, dirección y tasas que usarán sus cotizaciones.',
              listo: !!(e.ruc && e.direccion),
            },
          ]
        : []),
      ...(u
        ? [
            {
              ruta: '/usuarios',
              nombre: 'Usuarios del equipo',
              detalle: 'Inspectores, presupuestistas e ingenieros.',
              listo: u.filter((x) => x.activo).length > 1,
            },
          ]
        : []),
      ...(r
        ? [
            {
              ruta: '/insumos',
              nombre: 'Precios de los insumos',
              detalle:
                simulados || porCotizar
                  ? `De ${r.length} insumos, ${simulados} tienen precio simulado y ${porCotizar} están por cotizar. Complételos con los de sus proveedores.`
                  : 'Todos los insumos tienen precio.',
              listo: !simulados && !porCotizar,
            },
          ]
        : []),
    ].filter((p) => !p.listo);
  });

  constructor() {
    void this.cargar();
  }

  protected nueva(conPlano: boolean) {
    return nuevaCotizacion(this.dialogo, this.router, conPlano);
  }

  private async cargar() {
    try {
      if (this.verCotizaciones) {
        const [cotizaciones, planos] = await Promise.all([
          this.api.leer<CotizacionResumen[]>('cotizaciones'),
          this.api.leer<PlanoResumen[]>('planos'),
        ]);
        this.cotizaciones.set(cotizaciones.filter((c) => c.estado !== 'ANULADA').slice(0, 5));
        this.planos.set(planos.filter((p) => !p.cotizaciones.length).slice(0, 3));
        this.cargando.set(false);
      }
      if (this.sesion.puede('empresa.editar')) this.empresa.set(await this.api.leer('empresa'));
      if (this.sesion.puede('usuarios.crear')) this.usuarios.set(await this.api.leer('usuarios'));
      if (this.sesion.puede('precios.editar')) this.recursos.set(await this.api.leer('recursos'));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }
}
