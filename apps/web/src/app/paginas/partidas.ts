import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Api, Sesion } from '../nucleo/api';
import { coincide, enArbol, type Especialidad, importe, type PartidaResumen } from '../nucleo/catalogo';
import type { Cotizacion } from '../nucleo/cotizacion';
import { BotonCapeco } from './capeco';
import { DialogoLlevar } from './dialogo-llevar';
import { abrirDialogo } from './dialogos-comercial';

@Component({
  selector: 'cc-partidas',
  imports: [
    BotonCapeco,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    RouterLink,
  ],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex-1">
        <h1 class="text-2xl font-semibold tracking-tight">Análisis de precios unitarios (APU)</h1>
        @if (porRevisar()) {
          <p class="mt-1 text-tenue">
            Antes de cotizar, reemplace en Insumos los precios marcados como simulados y complete los
            que están por cotizar.
          </p>
        }
      </div>
      <a mat-button routerLink="/especialidades">Especialidades y unidades</a>
      @if (sesion.puede('precios.editar') && conPrecios) {
        <cc-boton-capeco (actualizado)="cargar()" />
      }
      @if (editable) {
        <a mat-flat-button routerLink="/partidas/nueva"><mat-icon>add</mat-icon>Agregar partida</a>
      }
    </div>

    <div class="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
      <mat-form-field class="max-w-sm" subscriptSizing="dynamic">
        <mat-label>Especialidad</mat-label>
        <mat-select [ngModel]="especialidadId()" (ngModelChange)="especialidadId.set($event)">
          <mat-option value="">Todas</mat-option>
          @for (e of principales(); track e.id; let i = $index) {
            <mat-option [value]="e.id">{{ i + 1 }}. {{ e.nombre }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <mat-form-field class="max-w-xs" subscriptSizing="dynamic">
        <mat-label>Buscar por código o nombre</mat-label>
        <input matInput type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
      </mat-form-field>
      <mat-checkbox [ngModel]="inactivas()" (ngModelChange)="inactivas.set($event)">
        Mostrar desactivadas
      </mat-checkbox>
      <span class="ml-auto flex">
        <button mat-button (click)="cerradas.set([])">Expandir</button>
        <button mat-button (click)="contraer()">Contraer</button>
      </span>
    </div>

    @if (puedeLlevar && partidas().length) {
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <button mat-flat-button [disabled]="!marcadas().size" (click)="llevar()">
          <mat-icon>request_quote</mat-icon>Llevar a cotización{{ marcadas().size ? ' (' + marcadas().size + ')' : '' }}
        </button>
        @if (!marcadas().size) {
          <span class="text-tenue">Marque las partidas que va a cotizar.</span>
        }
      </div>
    }
    <div class="panel mt-4 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            @if (puedeLlevar) {
              <th class="w-12 py-0!">
                <mat-checkbox
                  aria-label="Marcar todas"
                  [disabled]="!marcables().length"
                  [checked]="todas()"
                  [indeterminate]="!todas() && !!marcadas().size"
                  (change)="marcarTodas($event.checked)"
                />
              </th>
            }
            <th class="w-24">Código</th>
            <th>Partida</th>
            <th class="w-20">Unidad</th>
            @if (conPrecios) {
              <th class="w-40 text-right!">Precio unitario S/</th>
            }
            @if (editable) {
              <th class="w-14"><span class="sr-only">Quitar</span></th>
            }
          </tr>
        </thead>
        @for (g of grupos(); track g.id) {
          <tbody>
            <tr class="bg-acento/8">
              @if (puedeLlevar) {
                <td class="py-1!"></td>
              }
              <td class="py-1! font-semibold">{{ g.codigo }}</td>
              <td class="py-1!" [attr.colspan]="columnas - 1 - +puedeLlevar">
                <button
                  class="flex w-full cursor-pointer items-center gap-2 py-1 text-left font-semibold"
                  [attr.aria-expanded]="g.abierta"
                  (click)="alternar(g.id)"
                >
                  <mat-icon aria-hidden="true">{{ g.abierta ? 'expand_more' : 'chevron_right' }}</mat-icon>
                  {{ g.nombre }}
                  <span class="font-normal text-tenue">{{ g.partidas.length }}</span>
                </button>
              </td>
            </tr>
            @if (g.abierta) {
              @for (p of g.partidas; track p.id) {
                <tr [class.opacity-60]="!p.activo">
                  @if (puedeLlevar) {
                    <td class="py-0!">
                      <mat-checkbox
                        [aria-label]="'Marcar ' + p.nombre"
                        [disabled]="!p.activo"
                        [checked]="marcadas().has(p.id)"
                        (change)="marcar(p.id)"
                      />
                    </td>
                  }
                  <td class="tabular-nums">{{ p.codigo }}</td>
                  <td>
                    @if (conPrecios) {
                      <a class="font-medium text-acento hover:underline" [routerLink]="['/partidas', p.id]">{{
                        p.nombre
                      }}</a>
                    } @else {
                      <span class="font-medium">{{ p.nombre }}</span>
                    }
                    @if (!p.activo) {
                      <span class="ml-2 text-inactivo">Desactivada</span>
                    }
                  </td>
                  <td>{{ p.unidad.codigo }}</td>
                  @if (conPrecios) {
                    <td class="text-right tabular-nums">
                      @if (p.porCotizar) {
                        <span class="mr-3 text-xs text-aviso">por cotizar</span>
                      } @else if (p.simulado) {
                        <span class="mr-3 text-xs text-tenue">simulado</span>
                      }
                      {{ importe(p.precioUnitario) }}
                    </td>
                  }
                  @if (editable) {
                    <td class="py-0!">
                      <button
                        mat-icon-button
                        title="Quitar de la lista. Sigue en el catálogo."
                        [attr.aria-label]="'Quitar ' + p.nombre + ' de la lista'"
                        (click)="quitar(p)"
                      >
                        <mat-icon>close</mat-icon>
                      </button>
                    </td>
                  }
                </tr>
              }
            }
          </tbody>
        } @empty {
          <tbody>
            <tr>
              <td [attr.colspan]="columnas" class="text-tenue">
                @if (cargando()) {
                  Cargando…
                } @else if (partidas().length) {
                  No hay partidas que coincidan.
                } @else {
                  Aún no hay partidas en la lista.
                  {{ editable ? 'Use Agregar partida para elegir una guardada o crear la suya.' : '' }}
                }
              </td>
            </tr>
          </tbody>
        }
      </table>
    </div>
  `,
})
export class Partidas {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly sesion = inject(Sesion);
  protected readonly conPrecios = this.sesion.puede('precios.ver');
  protected readonly editable = this.sesion.puede('catalogo.editar') && this.conPrecios;
  protected readonly puedeLlevar = this.sesion.puede('cotizaciones.editar');
  protected readonly columnas = 3 + Number(this.conPrecios) + Number(this.editable) + Number(this.puedeLlevar);
  protected readonly importe = importe;
  private readonly especialidades = signal<Especialidad[]>([]);
  protected readonly partidas = signal<PartidaResumen[]>([]);
  protected readonly cargando = signal(true);
  protected readonly especialidadId = signal('');
  protected readonly principales = computed(() =>
    this.especialidades().filter((e) => !e.padreId && (e.activo || this.inactivas())),
  );
  protected readonly busqueda = signal('');
  protected readonly inactivas = signal(false);
  protected readonly cerradas = signal<string[]>([]);
  protected readonly porRevisar = computed(() => this.partidas().some((p) => p.simulado || p.porCotizar));

  protected readonly grupos = computed(() => {
    const busqueda = this.busqueda();
    const visibles = Map.groupBy(
      this.partidas().filter(
        (p) => (this.inactivas() || p.activo) && coincide(`${p.codigo} ${p.nombre}`, busqueda),
      ),
      (p) => p.especialidadId,
    );
    return enArbol(this.especialidades())
      .filter((e) => {
        const elegida = this.especialidadId();
        return visibles.has(e.id) && (!elegida || e.id === elegida || e.padreId === elegida);
      })
      .map((e) => ({
        ...e,
        partidas: visibles.get(e.id)!,
        abierta: !!busqueda || !this.cerradas().includes(e.id),
      }));
  });

  /** Las que se ven con el filtro actual. Una desactivada no se cotiza. */
  protected readonly marcables = computed(() =>
    this.grupos().flatMap((g) => g.partidas.filter((p) => p.activo).map((p) => p.id)),
  );
  protected readonly marcadas = signal<ReadonlySet<string>>(new Set());
  protected readonly todas = computed(
    () => !!this.marcables().length && this.marcables().every((id) => this.marcadas().has(id)),
  );

  constructor() {
    void this.cargar();
  }

  protected async cargar() {
    try {
      const [e, p] = await Promise.all([
        this.api.leer<Especialidad[]>('especialidades'),
        this.api.leer<PartidaResumen[]>('partidas'),
      ]);
      this.especialidades.set(e);
      this.partidas.set(p.filter((x) => x.enLista));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }

  protected marcar(id: string) {
    this.marcadas.update((l) => {
      const nuevas = new Set(l);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });
  }
  protected marcarTodas(si: boolean) {
    const visibles = this.marcables();
    this.marcadas.update((l) => new Set(si ? [...l, ...visibles] : [...l].filter((id) => !visibles.includes(id))));
  }
  protected async llevar() {
    const ids = [...this.marcadas()];
    const c = await abrirDialogo<Cotizacion>(this.dialogo, DialogoLlevar, ids, '560px');
    if (!c) return;
    await this.router.navigate(['/cotizaciones', c.id]);
    this.api.avisar(`${ids.length === 1 ? '1 partida llevada' : `${ids.length} partidas llevadas`} a ${c.numero}`);
  }

  protected async quitar(p: PartidaResumen) {
    try {
      await this.api.enviar('DELETE', `partidas/${p.id}/lista`);
      this.partidas.update((l) => l.filter((x) => x.id !== p.id));
      if (this.marcadas().has(p.id)) this.marcar(p.id);
      this.api.avisar(`${p.nombre}: fuera de la lista. Sigue en el catálogo.`);
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected contraer() {
    this.cerradas.set(this.especialidades().map((e) => e.id));
  }
  protected alternar(id: string) {
    this.cerradas.update((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }
}
