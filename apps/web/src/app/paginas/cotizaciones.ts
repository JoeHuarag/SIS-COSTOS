import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { Api, Sesion } from '../nucleo/api';
import { coincide, importe } from '../nucleo/catalogo';
import { type CotizacionResumen, NOMBRE_ESTADO } from '../nucleo/cotizacion';
import { nuevaCotizacion } from './dialogo-nueva-cotizacion';

const POR_PAGINA = 10;

@Component({
  selector: 'cc-cotizaciones',
  imports: [
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    RouterLink,
  ],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Cotizaciones</h1>
      @if (editable) {
        <button mat-flat-button (click)="nueva()"><mat-icon>add</mat-icon>Nueva cotización</button>
      }
    </div>
    <div class="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
      <mat-form-field class="max-w-md" subscriptSizing="dynamic">
        <mat-label>Buscar por número, proyecto o cliente</mat-label>
        <input matInput type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
      </mat-form-field>
      <mat-checkbox [ngModel]="anuladas()" (ngModelChange)="anuladas.set($event)">Mostrar anuladas</mat-checkbox>
    </div>
    <div class="panel mt-4 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th>Número</th>
            <th>Proyecto</th>
            <th>Obra</th>
            <th class="text-right!">Costo directo S/</th>
            @if (conMargenes) {
              <th class="text-right!">Total con IGV S/</th>
            }
            <th>Actualizada</th>
            @if (editable) {
              <th><span class="sr-only">Acciones</span></th>
            }
          </tr>
        </thead>
        <tbody>
          @for (c of deLaPagina(); track c.id) {
            <tr [class.opacity-60]="c.estado === 'ANULADA'">
              <td class="whitespace-nowrap">
                <a class="font-medium text-acento hover:underline" [routerLink]="['/cotizaciones', c.id]">{{
                  c.numero
                }}</a>
                <div
                  [class.text-inactivo]="c.estado === 'ANULADA'"
                  [class.text-acento]="c.estado === 'APROBADA' && !c.reemplazada"
                  [class.text-tenue]="c.estado === 'BORRADOR' || c.reemplazada"
                >
                  {{ c.reemplazada && c.estado === 'APROBADA' ? 'Reemplazada' : estado[c.estado] }}
                </div>
              </td>
              <td>
                <span class="font-medium">{{ c.proyecto.nombre }}</span>
                @if (c.titulo) {
                  <span>, {{ c.titulo }}</span>
                }
                <div class="text-tenue">{{ c.proyecto.cliente.nombre }}</div>
              </td>
              <td class="whitespace-nowrap">
                @if (c.pisos) {
                  {{ importe(c.areaTotal) }} m²
                  <div class="text-tenue">{{ c.pisos }} {{ c.pisos === 1 ? 'piso' : 'pisos' }}</div>
                } @else {
                  <span class="text-tenue">Sin área</span>
                }
              </td>
              <td class="text-right tabular-nums">{{ importe(c.costoDirecto) }}</td>
              @if (conMargenes) {
                <td class="text-right font-medium tabular-nums">{{ importe(c.total) }}</td>
              }
              <td class="whitespace-nowrap">{{ c.actualizadoEn | date: 'dd/MM/yyyy' }}</td>
              @if (editable) {
                <td class="w-12 py-0! text-right">
                  @if (c.estado === 'APROBADA') {
                    <mat-icon class="mr-1 align-middle text-tenue!" title="Aprobada: no se puede eliminar" aria-hidden="true"
                      >lock</mat-icon
                    >
                  } @else {
                    <button mat-icon-button [attr.aria-label]="'Eliminar ' + c.numero" (click)="eliminar(c)">
                      <mat-icon>delete</mat-icon>
                    </button>
                  }
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td [attr.colspan]="5 + +conMargenes + +editable" class="text-tenue">
                {{
                  cargando()
                    ? 'Cargando…'
                    : busqueda()
                      ? 'No hay cotizaciones que coincidan.'
                      : 'Aún no hay cotizaciones.'
                }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (paginas() > 1) {
      <nav class="mt-3 flex items-center justify-end gap-2" aria-label="Páginas de cotizaciones">
        <span class="text-tenue tabular-nums" aria-live="polite">{{ rango() }}</span>
        <button mat-button [disabled]="pagina() === 0" (click)="pagina.set(pagina() - 1)">
          <mat-icon>chevron_left</mat-icon>Más recientes
        </button>
        <button mat-button [disabled]="pagina() === paginas() - 1" (click)="pagina.set(pagina() + 1)">
          <mat-icon iconPositionEnd>chevron_right</mat-icon>Anteriores
        </button>
      </nav>
    }
  `,
})
export class Cotizaciones {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly sesion = inject(Sesion);
  /** Búsqueda inicial, desde el enlace de un proyecto. */
  readonly buscar = input<string>();
  protected readonly editable = this.sesion.puede('cotizaciones.editar');
  protected readonly conMargenes = this.sesion.puede('cotizaciones.margenes');
  protected readonly importe = importe;
  protected readonly estado = NOMBRE_ESTADO;
  private readonly cotizaciones = signal<CotizacionResumen[]>([]);
  protected readonly cargando = signal(true);
  protected readonly busqueda = signal('');
  protected readonly anuladas = signal(false);
  protected readonly visibles = computed(() =>
    this.cotizaciones().filter(
      (c) =>
        (this.anuladas() || c.estado !== 'ANULADA') &&
        coincide(
          [c.numero, c.titulo, c.proyecto.nombre, c.proyecto.cliente.nombre].filter(Boolean).join(' '),
          this.busqueda(),
        ),
    ),
  );

  protected readonly paginas = computed(() => Math.ceil(this.visibles().length / POR_PAGINA));
  /** Vuelve a las más recientes cuando cambia la búsqueda o el filtro. */
  protected readonly pagina = linkedSignal({ source: this.visibles, computation: () => 0 });
  protected readonly deLaPagina = computed(() =>
    this.visibles().slice(this.pagina() * POR_PAGINA, (this.pagina() + 1) * POR_PAGINA),
  );
  protected readonly rango = computed(() => {
    const desde = this.pagina() * POR_PAGINA;
    const total = this.visibles().length;
    return `${desde + 1} a ${Math.min(desde + POR_PAGINA, total)} de ${total}`;
  });

  constructor() {
    effect(() => this.busqueda.set(this.buscar() ?? ''));
    void this.cargar();
  }

  private async cargar() {
    try {
      this.cotizaciones.set(await this.api.leer('cotizaciones'));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }

  protected async eliminar(c: CotizacionResumen) {
    if (!confirm(`¿Eliminar ${c.numero}, ${c.proyecto.nombre}? No se puede deshacer.`)) return;
    try {
      await this.api.enviar('DELETE', `cotizaciones/${c.id}?version=${c.version}`);
      this.api.avisar(`${c.numero} eliminada`);
    } catch (e) {
      this.api.avisarError(e);
    }
    const pagina = this.pagina();
    await this.cargar();
    this.pagina.set(Math.max(0, Math.min(pagina, this.paginas() - 1)));
  }

  protected nueva() {
    return nuevaCotizacion(this.dialogo, this.router);
  }
}
