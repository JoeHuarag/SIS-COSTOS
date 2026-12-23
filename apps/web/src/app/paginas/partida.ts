import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  calcularApu,
  METODOS_METRADO,
  type MetodoMetrado,
  type ModoLinea,
  TIPOS_RECURSO,
} from '@construct-cost/motor-calculo';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router, RouterLink } from '@angular/router';
import { Api, type Empresa, Sesion } from '../nucleo/api';
import {
  coincide,
  enArbol,
  type Especialidad,
  importe,
  type LineaPartida,
  NOMBRE_METODO,
  NOMBRE_TIPO,
  normalizarDecimal,
  type PartidaDetalle,
  type Recurso,
  type Unidad,
} from '../nucleo/catalogo';
import type { ConCambios } from '../nucleo/guardias';

interface Borrador {
  codigo: string;
  nombre: string;
  especialidadId: string;
  unidadId: string;
  especificacion: string;
  rendimiento: string;
  metodo: MetodoMetrado | null;
  cantidadBase: string;
  sugerida: boolean;
  activo: boolean;
  version: number;
  lineas: LineaPartida[];
}

const VACIO: Borrador = {
  codigo: '',
  nombre: '',
  especialidadId: '',
  unidadId: '',
  especificacion: '',
  rendimiento: '',
  metodo: null,
  cantidadBase: '',
  sugerida: false,
  activo: true,
  version: 0,
  lineas: [],
};

const NOMBRE_MODO: Record<ModoLinea, string> = {
  CANTIDAD: 'Cantidad',
  CUADRILLA: 'Cuadrilla',
  PORCENTAJE_MO: '% mano de obra',
};

@Component({
  selector: 'cc-partida',
  imports: [
    FormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    RouterLink,
  ],
  template: `
    <a routerLink="/partidas" class="inline-flex items-center gap-1 text-tenue hover:underline">
      <mat-icon aria-hidden="true">chevron_left</mat-icon>Partidas
    </a>
    @if (listo()) {
      @let b = borrador();
      <form (ngSubmit)="guardar()">
        <div class="mt-2 flex flex-wrap items-center gap-3">
          <h1 class="flex-1 text-2xl font-semibold tracking-tight">
            {{ esNueva() ? 'Nueva partida' : b.codigo + ' ' + b.nombre }}
          </h1>
          @if (!esNueva() && editable) {
            <a mat-button routerLink="/partidas/nueva" [queryParams]="{ copia: id() }">Duplicar</a>
          }
          @if (editable) {
            @if (sucio()) {
              <span class="text-tenue">Cambios sin guardar</span>
            }
            <button mat-flat-button [disabled]="!sucio() || guardando()">Guardar</button>
          }
        </div>

        <fieldset [disabled]="!editable" class="panel mt-5 grid gap-x-4 gap-y-1 p-5 md:grid-cols-6">
          <mat-form-field class="md:col-span-2">
            <mat-label>Código</mat-label>
            <input
              matInput
              name="codigo"
              maxlength="20"
              [placeholder]="esNueva() ? 'Automático' : ''"
              [ngModel]="b.codigo"
              (ngModelChange)="cambiar({ codigo: $event })"
            />
          </mat-form-field>
          <mat-form-field class="md:col-span-4">
            <mat-label>Descripción</mat-label>
            <input
              matInput
              required
              name="nombre"
              maxlength="200"
              [ngModel]="b.nombre"
              (ngModelChange)="cambiar({ nombre: $event })"
            />
          </mat-form-field>
          <mat-form-field class="md:col-span-3">
            <mat-label>Especialidad</mat-label>
            <mat-select
              required
              name="especialidad"
              [disabled]="!editable"
              [ngModel]="b.especialidadId"
              (ngModelChange)="cambiar({ especialidadId: $event })"
            >
              @for (e of especialidades(); track e.id) {
                <mat-option [value]="e.id" [class.pl-8!]="e.nivel">{{ e.codigo }} {{ e.nombre }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field class="md:col-span-1">
            <mat-label>Unidad</mat-label>
            <mat-select
              required
              name="unidad"
              [disabled]="!editable"
              [ngModel]="b.unidadId"
              (ngModelChange)="cambiar({ unidadId: $event })"
            >
              @for (u of unidades(); track u.id) {
                <mat-option [value]="u.id">{{ u.codigo }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field class="md:col-span-2">
            <mat-label>Rendimiento por jornada</mat-label>
            <input
              matInput
              name="rendimiento"
              inputmode="decimal"
              class="text-right"
              [ngModel]="b.rendimiento"
              (ngModelChange)="cambiar({ rendimiento: normalizar($event) })"
            />
            <span matTextSuffix>&nbsp;{{ unidadActual() }}/día</span>
            <mat-hint>Para cuadrillas, {{ jornada() }} h/día</mat-hint>
          </mat-form-field>
          <mat-form-field class="mt-3 md:col-span-6">
            <mat-label>Especificación técnica</mat-label>
            <textarea
              matInput
              name="especificacion"
              rows="2"
              maxlength="2000"
              [ngModel]="b.especificacion"
              (ngModelChange)="cambiar({ especificacion: $event })"
            ></textarea>
          </mat-form-field>
          <mat-form-field class="md:col-span-3">
            <mat-label>Estimación del metrado</mat-label>
            <mat-select
              name="metodo"
              [disabled]="!editable"
              [ngModel]="b.metodo"
              (ngModelChange)="cambiar({ metodo: $event })"
            >
              <mat-option [value]="null">Sin estimación, se escribe a mano</mat-option>
              @for (m of metodos; track m) {
                <mat-option [value]="m">Según {{ nombreMetodo[m].toLowerCase() }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field class="md:col-span-3">
            <mat-label>Cantidad base</mat-label>
            <input
              matInput
              name="cantidadBase"
              inputmode="decimal"
              class="text-right"
              [disabled]="!editable || !b.metodo"
              [ngModel]="b.cantidadBase"
              (ngModelChange)="cambiar({ cantidadBase: normalizar($event) })"
            />
            <span matTextSuffix>&nbsp;{{ unidadActual() }}</span>
            <mat-hint>Para una vivienda de 2 pisos de 95 m²</mat-hint>
          </mat-form-field>
          <mat-slide-toggle
            class="mt-2 md:col-span-3"
            name="sugerida"
            [disabled]="!editable"
            [ngModel]="b.sugerida"
            (ngModelChange)="cambiar({ sugerida: $event })"
            >Encendida en cotizaciones nuevas</mat-slide-toggle
          >
          @if (!esNueva()) {
            <mat-slide-toggle
              class="mt-2 md:col-span-3"
              name="activo"
              [disabled]="!editable"
              [ngModel]="b.activo"
              (ngModelChange)="cambiar({ activo: $event })"
              >{{ b.activo ? 'Partida activa' : 'Partida desactivada' }}</mat-slide-toggle
            >
          }
          @if (relacion(); as r) {
            @if (r.sustituyeA?.length) {
              <p class="mt-3 text-tenue md:col-span-6">
                En las cotizaciones nuevas reemplaza a {{ lista(r.sustituyeA) }}. Mientras falte cotizar un
                insumo, entra la anterior.
              </p>
            }
            @if (r.sustituidaPor?.length) {
              <p class="mt-3 text-tenue md:col-span-6">
                En las cotizaciones nuevas la reemplaza {{ lista(r.sustituidaPor) }}. Esta entra solo mientras
                falte cotizar un insumo de la nueva.
              </p>
            }
          }
        </fieldset>

        <h2 class="mt-7 text-lg font-semibold">Análisis de precio unitario</h2>
        <div class="panel mt-3 overflow-x-auto">
          <table class="tabla apu">
            <thead>
              <tr>
                <th>Insumo</th>
                <th>Unidad</th>
                <th>Cálculo</th>
                <th class="text-right!">Valor</th>
                <th class="text-right!">Desperdicio %</th>
                <th class="text-right!">Consumo</th>
                <th class="text-right!">Precio S/</th>
                <th class="text-right!">Parcial S/</th>
                <th><span class="sr-only">Quitar</span></th>
              </tr>
            </thead>
            @for (g of grupos(); track g.tipo) {
              <tbody>
                <tr class="bg-acento/8 font-semibold">
                  <td colspan="7" class="py-2!">{{ g.nombre }}</td>
                  <td class="py-2! text-right tabular-nums">{{ importe(g.total) }}</td>
                  <td class="py-2!"></td>
                </tr>
                @for (l of g.lineas; track l.recursoId) {
                  <tr>
                    <td>
                      {{ l.nombre }}
                      @if (l.modo !== 'PORCENTAJE_MO' && !+l.precio) {
                        <span class="ml-2 text-xs text-aviso">por cotizar</span>
                      } @else if (l.simulado) {
                        <span class="ml-2 text-xs text-tenue">simulado</span>
                      }
                    </td>
                    <td>{{ l.unidad }}</td>
                    <td class="py-1!">
                      <select
                        class="celda"
                        [name]="'modo' + l.i"
                        [disabled]="!editable"
                        [attr.aria-label]="'Cálculo de ' + l.nombre"
                        [ngModel]="l.modo"
                        (ngModelChange)="cambiarLinea(l.i, { modo: $event })"
                      >
                        @for (m of modos(l); track m) {
                          <option [value]="m">{{ nombreModo[m] }}</option>
                        }
                      </select>
                    </td>
                    <td class="py-1!">
                      <input
                        class="celda w-24 text-right"
                        inputmode="decimal"
                        [name]="'valor' + l.i"
                        [disabled]="!editable"
                        [attr.aria-label]="'Valor de ' + l.nombre"
                        [ngModel]="l.valor"
                        (ngModelChange)="cambiarLinea(l.i, { valor: normalizar($event) })"
                        (keydown.enter)="siguiente($event)"
                      />
                    </td>
                    <td class="py-1!">
                      @if (l.modo !== 'PORCENTAJE_MO') {
                        <input
                          class="celda w-20 text-right"
                          inputmode="decimal"
                          [name]="'desperdicio' + l.i"
                          [disabled]="!editable"
                          [attr.aria-label]="'Desperdicio de ' + l.nombre"
                          [ngModel]="l.desperdicio"
                          (ngModelChange)="cambiarLinea(l.i, { desperdicio: normalizar($event) })"
                          (keydown.enter)="siguiente($event)"
                        />
                      }
                    </td>
                    <td class="text-right tabular-nums">
                      {{ l.cantidad }}{{ l.modo === 'PORCENTAJE_MO' ? ' %' : '' }}
                    </td>
                    <td class="text-right tabular-nums">
                      {{ l.modo === 'PORCENTAJE_MO' ? '' : importe(l.precio) }}
                    </td>
                    <td class="text-right font-medium tabular-nums">{{ importe(l.parcial) }}</td>
                    <td class="w-12 py-0!">
                      @if (editable) {
                        <button
                          mat-icon-button
                          type="button"
                          (click)="quitar(l.i)"
                          [attr.aria-label]="'Quitar ' + l.nombre"
                        >
                          <mat-icon>close</mat-icon>
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            } @empty {
              <tbody>
                <tr>
                  <td colspan="9" class="text-tenue">Agregue insumos para calcular el precio.</td>
                </tr>
              </tbody>
            }
            <tfoot>
              <tr class="text-base font-semibold">
                <td colspan="7">
                  Precio unitario sin IGV{{ unidadActual() ? ', por ' + unidadActual() : '' }}
                </td>
                <td class="text-right tabular-nums" data-prueba="precio-unitario">
                  {{ importe(calculo().precioUnitario) }}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        @if (editable) {
          <mat-form-field class="mt-4 max-w-md">
            <mat-label>Agregar insumo</mat-label>
            <input
              #campo
              matInput
              name="agregar"
              autocomplete="off"
              [matAutocomplete]="lista"
              [ngModel]="buscado()"
              (ngModelChange)="buscado.set($event)"
              (keydown.enter)="$event.preventDefault()"
            />
            <mat-autocomplete
              #lista="matAutocomplete"
              autoActiveFirstOption
              [displayWith]="sinTexto"
              (optionSelected)="agregar($event.option.value); campo.value = ''"
            >
              @for (r of sugeridos(); track r.id) {
                <mat-option [value]="r">
                  {{ r.nombre }}
                  <span class="text-tenue">{{ nombreTipo[r.tipo] }}, {{ importe(r.precio) }} / {{ r.unidad.codigo }}</span>
                </mat-option>
              } @empty {
                @if (buscado()) {
                  <mat-option disabled>No existe. Créelo primero en Insumos.</mat-option>
                }
              }
            </mat-autocomplete>
          </mat-form-field>
        }
      </form>
    } @else {
      <p class="mt-6 text-tenue">Cargando…</p>
    }
  `,
  styles: `
    .apu td,
    .apu th {
      padding-inline: 10px;
    }
  `,
})
export class PartidaPagina implements ConCambios {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly sesion = inject(Sesion);

  readonly id = input.required<string>();
  /** Partida desde la que se copia. */
  readonly copia = input<string>();

  protected readonly editable = this.sesion.puede('catalogo.editar');
  protected readonly importe = importe;
  protected readonly normalizar = normalizarDecimal;
  protected readonly nombreTipo = NOMBRE_TIPO;
  protected readonly metodos = METODOS_METRADO;
  protected readonly nombreMetodo = NOMBRE_METODO;
  protected readonly nombreModo = NOMBRE_MODO;
  protected readonly sinTexto = () => '';

  protected readonly especialidades = signal<ReturnType<typeof enArbol>>([]);
  protected readonly unidades = signal<Unidad[]>([]);
  private readonly recursos = signal<Recurso[]>([]);
  protected readonly jornada = signal('8');
  protected readonly borrador = signal<Borrador>(VACIO);
  protected readonly relacion = signal<PartidaDetalle | null>(null);
  protected readonly lista = (l: PartidaDetalle['sustituyeA']) =>
    l?.map((p) => `${p.codigo} ${p.nombre}`).join(' y ');
  protected readonly listo = signal(false);
  protected readonly sucio = signal(false);
  protected readonly guardando = signal(false);
  protected readonly buscado = signal('');
  protected readonly esNueva = computed(() => this.id() === 'nueva');

  /** Vista inmediata. Al guardar, el servidor recalcula con el mismo motor. */
  protected readonly calculo = computed(() =>
    calcularApu({ horasJornada: this.jornada(), ...this.borrador() }),
  );
  protected readonly grupos = computed(() => {
    const c = this.calculo();
    const lineas = this.borrador().lineas.map((l, i) => ({ ...l, i, ...c.lineas[i]! }));
    return TIPOS_RECURSO.map((tipo) => ({
      tipo,
      nombre: NOMBRE_TIPO[tipo],
      total: c.porTipo[tipo],
      lineas: lineas.filter((l) => l.tipo === tipo),
    })).filter((g) => g.lineas.length);
  });
  protected readonly unidadActual = computed(
    () => this.unidades().find((u) => u.id === this.borrador().unidadId)?.codigo ?? '',
  );
  protected readonly sugeridos = computed(() => {
    const usados = new Set(this.borrador().lineas.map((l) => l.recursoId));
    return this.recursos()
      .filter((r) => r.activo && !usados.has(r.id) && coincide(r.nombre, this.buscado()))
      .slice(0, 30);
  });

  constructor() {
    effect(() => {
      const id = this.id();
      const copia = this.copia();
      untracked(() => void this.cargar(id, copia));
    });
  }

  hayCambios = () => this.sucio();

  private async cargar(id: string, copia?: string) {
    this.listo.set(false);
    const origen = id === 'nueva' ? copia : id;
    try {
      const [especialidades, unidades, recursos, partida, empresa] = await Promise.all([
        this.api.leer<Especialidad[]>('especialidades'),
        this.api.leer<Unidad[]>('unidades'),
        this.api.leer<Recurso[]>('recursos'),
        origen ? this.api.leer<PartidaDetalle>(`partidas/${origen}`) : null,
        // Una partida guardada ya trae la jornada.
        !origen && this.sesion.puede('empresa.ver') ? this.api.leer<Empresa>('empresa') : null,
      ]);
      this.especialidades.set(enArbol(especialidades));
      this.unidades.set(unidades);
      this.recursos.set(recursos);
      this.jornada.set(partida?.horasJornada ?? empresa?.horasJornada ?? '8');
      this.mostrar(partida);
      this.relacion.set(id === 'nueva' ? null : partida);
      if (partida && id === 'nueva') {
        this.borrador.update((b) => ({ ...b, codigo: '', nombre: `${b.nombre} (copia)`, activo: true, sugerida: false }));
        this.sucio.set(true);
      }
      this.listo.set(true);
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  private mostrar(p: PartidaDetalle | null) {
    this.borrador.set(
      p
        ? {
            codigo: p.codigo,
            nombre: p.nombre,
            especialidadId: p.especialidadId,
            unidadId: p.unidadId,
            especificacion: p.especificacion ?? '',
            rendimiento: p.rendimiento ?? '',
            metodo: p.metodo,
            cantidadBase: p.cantidadBase ?? '',
            sugerida: p.sugerida,
            activo: p.activo,
            version: p.version,
            lineas: p.lineas,
          }
        : VACIO,
    );
    this.sucio.set(false);
  }

  protected modos(l: LineaPartida): ModoLinea[] {
    if (l.tipo === 'MANO_OBRA') return ['CANTIDAD', 'CUADRILLA'];
    if (l.tipo === 'EQUIPO' || l.tipo === 'HERRAMIENTA') return ['CANTIDAD', 'CUADRILLA', 'PORCENTAJE_MO'];
    return l.modo === 'CANTIDAD' ? ['CANTIDAD'] : ['CANTIDAD', l.modo];
  }

  protected cambiar(c: Partial<Borrador>) {
    this.borrador.update((b) => ({ ...b, ...c }));
    this.sucio.set(true);
  }
  protected cambiarLinea(i: number, c: Partial<LineaPartida>) {
    if (c.modo === 'PORCENTAJE_MO') c = { ...c, desperdicio: '0' };
    this.cambiar({ lineas: this.borrador().lineas.map((l, k) => (k === i ? { ...l, ...c } : l)) });
  }
  protected quitar(i: number) {
    this.cambiar({ lineas: this.borrador().lineas.filter((_, k) => k !== i) });
  }
  protected agregar(r: Recurso) {
    const modo = r.tipo === 'HERRAMIENTA' ? 'PORCENTAJE_MO' : 'CANTIDAD';
    const { id: recursoId, tipo, nombre, precio, simulado } = r;
    this.buscado.set('');
    this.cambiar({
      lineas: [
        ...this.borrador().lineas,
        { recursoId, tipo, nombre, precio, simulado, unidad: r.unidad.codigo, modo, valor: '', desperdicio: '0' },
      ],
    });
  }

  /** Enter baja a la celda siguiente, como en Excel, en lugar de guardar. */
  protected siguiente(e: Event) {
    e.preventDefault();
    const celdas = [...document.querySelectorAll<HTMLInputElement>('.apu input.celda')];
    const otra = celdas[celdas.indexOf(e.target as HTMLInputElement) + 1];
    otra?.focus();
    otra?.select();
  }

  protected async guardar() {
    const b = this.borrador();
    if (this.guardando() || !this.sucio()) return;
    if (!b.nombre.trim() || !b.especialidadId || !b.unidadId)
      return this.api.avisar('Complete la descripción, la especialidad y la unidad');
    const vacia = b.lineas.find((l) => !l.valor);
    if (vacia) return this.api.avisar(`Falta el valor de ${vacia.nombre}`);
    if (b.metodo && !b.cantidadBase) return this.api.avisar('Escriba la cantidad base de la estimación');
    this.guardando.set(true);
    const { version, activo, lineas, ...datos } = b;
    const cuerpo = {
      ...datos,
      lineas: lineas.map(({ recursoId, modo, valor, desperdicio }) => ({
        recursoId,
        modo,
        valor,
        desperdicio: desperdicio || '0',
      })),
    };
    try {
      const nueva = this.esNueva();
      const p = nueva
        ? await this.api.enviar<PartidaDetalle>('POST', 'partidas', cuerpo)
        : await this.api.enviar<PartidaDetalle>('PUT', `partidas/${this.id()}`, {
            ...cuerpo,
            activo,
            version,
          });
      this.mostrar(p);
      this.api.avisar('Partida guardada');
      if (nueva) await this.router.navigate(['/partidas', p.id], { replaceUrl: true });
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.guardando.set(false);
    }
  }
}
