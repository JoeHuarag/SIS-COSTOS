import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Api, mensajeDe } from '../nucleo/api';
import { coincide, importe, normalizarDecimal, type PartidaResumen, type Unidad } from '../nucleo/catalogo';
import type { Cotizacion } from '../nucleo/cotizacion';

@Component({
  selector: 'cc-dialogo-agregar',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Agregar partida</h2>
    <form (ngSubmit)="guardar()">
      <mat-dialog-content class="pt-2!">
        <mat-button-toggle-group
          name="modo"
          aria-label="Origen de la partida"
          hideSingleSelectionIndicator
          [ngModel]="propia()"
          (ngModelChange)="propia.set($event)"
        >
          <mat-button-toggle [value]="true">Solo para esta cotización</mat-button-toggle>
          <mat-button-toggle [value]="false">Del catálogo</mat-button-toggle>
        </mat-button-toggle-group>
        @if (propia()) {
          <div class="mt-5 grid gap-x-4 gap-y-1 sm:grid-cols-3">
            <mat-form-field class="sm:col-span-3">
              <mat-label>Descripción</mat-label>
              <input matInput name="nombre" maxlength="200" autocomplete="off" [(ngModel)]="nombre" />
            </mat-form-field>
            <mat-form-field class="sm:col-span-3">
              <mat-label>Especialidad</mat-label>
              <mat-select name="seccion" [(ngModel)]="seccionId">
                @for (s of datos.cotizacion.secciones; track s.id) {
                  <mat-option [value]="s.id">{{ s.codigo }} {{ s.nombre }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Unidad</mat-label>
              <mat-select name="unidad" [(ngModel)]="unidad">
                @for (u of unidades(); track u.id) {
                  <mat-option [value]="u.codigo">{{ u.codigo }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Metrado</mat-label>
              <input matInput name="metrado" inputmode="decimal" class="text-right" [(ngModel)]="metrado" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Precio unitario S/</mat-label>
              <input matInput name="precio" inputmode="decimal" class="text-right" [(ngModel)]="precio" />
            </mat-form-field>
          </div>
        } @else {
          <mat-form-field class="mt-5" subscriptSizing="dynamic">
            <mat-label>Buscar en el catálogo</mat-label>
            <input matInput type="search" name="buscar" autocomplete="off" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
          </mat-form-field>
          <ul class="mt-2 max-h-72 overflow-y-auto">
            @for (p of encontradas(); track p.id) {
              <li>
                <label class="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-acento/5">
                  <input type="radio" name="catalogo" class="accent-acento" [value]="p.id" [(ngModel)]="catalogoId" />
                  <span class="flex-1">{{ p.codigo }} {{ p.nombre }}</span>
                  @if (p.porCotizar) {
                    <span class="text-xs text-aviso">por cotizar</span>
                  }
                  <span class="text-tenue tabular-nums">{{ importe(p.precioUnitario) }} / {{ p.unidad.codigo }}</span>
                </label>
              </li>
            } @empty {
              <li class="p-2 text-tenue">No hay partidas que coincidan.</li>
            }
          </ul>
          <p class="mt-2 text-tenue">
            Una partida puede repetirse, por ejemplo para separar el metrado por piso.
          </p>
        }
        @if (error()) {
          <p role="alert" class="mt-2 text-inactivo">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">Agregar</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class DialogoAgregar {
  private readonly api = inject(Api);
  private readonly ref = inject<MatDialogRef<DialogoAgregar, Cotizacion>>(MatDialogRef);
  protected readonly datos = inject<{ cotizacion: Cotizacion }>(MAT_DIALOG_DATA);
  protected readonly importe = importe;
  protected readonly propia = signal(true);
  protected readonly unidades = signal<Unidad[]>([]);
  private readonly catalogo = signal<PartidaResumen[]>([]);
  protected readonly busqueda = signal('');
  protected readonly encontradas = computed(() =>
    this.catalogo().filter((p) => p.activo && coincide(`${p.codigo} ${p.nombre}`, this.busqueda())),
  );
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected nombre = '';
  protected seccionId = '';
  protected unidad = '';
  protected metrado = '';
  protected precio = '';
  protected catalogoId = '';

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.unidades.set(await this.api.leer('unidades'));
      this.catalogo.set(await this.api.leer('partidas'));
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }

  protected async guardar() {
    const metrado = normalizarDecimal(this.metrado);
    const precio = normalizarDecimal(this.precio);
    if (this.propia()) {
      if (!this.nombre.trim() || !this.seccionId || !this.unidad)
        return this.error.set('Complete la descripción, la especialidad y la unidad');
      if (!/^\d{1,9}(\.\d{1,3})?$/.test(metrado) || !/^\d{1,9}(\.\d{1,2})?$/.test(precio))
        return this.error.set('El metrado admite 3 decimales y el precio, 2');
    } else if (!this.catalogoId) return this.error.set('Elija una partida');
    this.guardando.set(true);
    this.error.set('');
    const { id, version } = this.datos.cotizacion;
    try {
      this.ref.close(
        await this.api.enviar<Cotizacion>('POST', `cotizaciones/${id}/partidas`, {
          version,
          ...(this.propia()
            ? { nombre: this.nombre, seccionId: this.seccionId, unidad: this.unidad, metrado, precio }
            : { catalogoId: this.catalogoId }),
        }),
      );
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

export interface Actualizacion {
  antes: string;
  despues: string;
  partidas: {
    id: string;
    codigo: string;
    nombre: string;
    incluida: boolean;
    precioManual: boolean;
    antes: string;
    despues: string;
  }[];
}

@Component({
  selector: 'cc-dialogo-actualizar',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>Actualizar precios del catálogo</h2>
    <mat-dialog-content>
      <p>
        {{ conTotal ? 'El total' : 'El costo directo' }} pasa de
        <strong>S/ {{ importe(datos.antes) }}</strong> a <strong>S/ {{ importe(datos.despues) }}</strong
        >. Los metrados y precios escritos a mano se conservan.
      </p>
      <table class="tabla mt-3">
        <thead>
          <tr>
            <th>Partida</th>
            <th class="text-right!">Precio actual S/</th>
            <th class="text-right!">Precio nuevo S/</th>
          </tr>
        </thead>
        <tbody>
          @for (p of datos.partidas; track p.id) {
            <tr>
              <td>
                {{ p.codigo }} {{ p.nombre }}
                @if (p.precioManual) {
                  <span class="text-tenue">conserva su precio manual</span>
                } @else if (!p.incluida) {
                  <span class="text-tenue">excluida</span>
                }
              </td>
              <td class="text-right tabular-nums">{{ importe(p.antes) }}</td>
              <td class="text-right font-medium tabular-nums">{{ importe(p.despues) }}</td>
            </tr>
          }
        </tbody>
      </table>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancelar</button>
      <button mat-flat-button [mat-dialog-close]="true">Actualizar {{ datos.partidas.length }} partidas</button>
    </mat-dialog-actions>
  `,
})
export class DialogoActualizar {
  protected readonly datos = inject<Actualizacion & { conTotal: boolean }>(MAT_DIALOG_DATA);
  protected readonly conTotal = this.datos.conTotal;
  protected readonly importe = importe;
}
