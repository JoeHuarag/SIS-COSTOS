import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Api, mensajeDe, Sesion } from '../nucleo/api';
import { coincide, importe, normalizarDecimal } from '../nucleo/catalogo';
import type { Cotizacion, CotizacionResumen, Proyecto } from '../nucleo/cotizacion';
import { abrirDialogo, DialogoProyecto } from './dialogos-comercial';

@Component({
  selector: 'cc-dialogo-cotizacion',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>Nueva cotización</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-y-1 pt-2!">
        <div class="flex items-start gap-2">
          <mat-form-field class="flex-1">
            <mat-label>Proyecto</mat-label>
            <mat-select formControlName="proyectoId">
              @for (p of proyectos(); track p.id) {
                <mat-option [value]="p.id">{{ p.nombre }}, {{ p.cliente.nombre }}</mat-option>
              }
            </mat-select>
            <mat-error>Elija un proyecto</mat-error>
          </mat-form-field>
          @if (puedeCrear) {
            <button mat-button type="button" class="mt-1.5 shrink-0" (click)="nuevoProyecto()">
              Nuevo proyecto
            </button>
          }
        </div>
        <div class="grid grid-cols-2 gap-4">
          <mat-form-field>
            <mat-label>Número de pisos</mat-label>
            <input matInput type="number" min="1" max="60" step="1" formControlName="pisos" class="text-right" />
            <mat-error>Entre 1 y 60</mat-error>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Área por piso</mat-label>
            <input matInput inputmode="decimal" formControlName="area" class="text-right" />
            <span matTextSuffix>&nbsp;m²</span>
            <mat-error>Mayor que cero, hasta 2 decimales</mat-error>
          </mat-form-field>
        </div>
        <mat-form-field>
          <mat-label>Título (opcional)</mat-label>
          <input matInput formControlName="titulo" maxlength="120" autocomplete="off" />
          <mat-hint>Para distinguir varias opciones del mismo proyecto</mat-hint>
        </mat-form-field>
        @if (error()) {
          <p role="alert" class="text-inactivo">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">Crear</button>
      </mat-dialog-actions>
    </form>
  `,
})
class DialogoCotizacion {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly ref = inject<MatDialogRef<DialogoCotizacion, Cotizacion>>(MatDialogRef);
  protected readonly puedeCrear = inject(Sesion).puede('comercial.editar');
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    proyectoId: ['', Validators.required],
    pisos: [1, [Validators.required, Validators.min(1), Validators.max(60), Validators.pattern(/^\d+$/)]],
    area: ['', [Validators.required, Validators.pattern(/^\s*(?!0+([.,]0+)?\s*$)\d{1,6}([.,]\d{1,2})?\s*$/)]],
    titulo: [''],
  });

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.proyectos.set((await this.api.leer<Proyecto[]>('proyectos')).filter((p) => p.activo));
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }

  protected async nuevoProyecto() {
    const p = await abrirDialogo<Proyecto>(this.dialogo, DialogoProyecto, null, '520px');
    if (!p) return;
    await this.cargar();
    this.form.controls.proyectoId.setValue(p.id);
  }

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    const { proyectoId, pisos, area, titulo } = this.form.getRawValue();
    try {
      this.ref.close(
        await this.api.enviar<Cotizacion>('POST', 'cotizaciones', {
          proyectoId,
          titulo,
          areas: Array.from({ length: pisos }, () => normalizarDecimal(area)),
        }),
      );
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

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
    <div class="panel mt-4 overflow-x-auto">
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
                @if (c.estado === 'ANULADA') {
                  <div class="text-inactivo">Anulada</div>
                }
              </td>
              <td>
                <span class="font-medium">{{ c.proyecto.nombre }}</span>
                @if (c.titulo) {
                  <span>, {{ c.titulo }}</span>
                }
                <div class="text-tenue">{{ c.proyecto.cliente.nombre }}</div>
              </td>
              <td class="whitespace-nowrap">
                {{ importe(c.areaTotal) }} m²
                <div class="text-tenue">{{ c.pisos }} {{ c.pisos === 1 ? 'piso' : 'pisos' }}</div>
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

  protected async nueva() {
    const c = await abrirDialogo<Cotizacion>(this.dialogo, DialogoCotizacion, null, '560px');
    if (c) await this.router.navigate(['/cotizaciones', c.id]);
  }
}
