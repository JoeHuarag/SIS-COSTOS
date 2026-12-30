import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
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
          </tr>
        </thead>
        <tbody>
          @for (c of visibles(); track c.id) {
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
            </tr>
          } @empty {
            <tr>
              <td [attr.colspan]="conMargenes ? 6 : 5" class="text-tenue">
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

  protected nueva() {
    return nuevaCotizacion(this.dialogo, this.router);
  }
}
