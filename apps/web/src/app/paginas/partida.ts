import { Component, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  calcularApu,
  decimal,
  METODOS_METRADO,
  METRADOS_PLANO,
  redondear,
  type MetodoMetrado,
  type MetradoPlano,
  type TipoRecurso,
} from '@construct-cost/motor-calculo';
import { MatAutocompleteModule, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router, RouterLink } from '@angular/router';
import { Api, type Empresa, Sesion } from '../nucleo/api';
import {
  agrupar,
  coincide,
  cuatroDecimales,
  despejarRendimiento,
  enArbol,
  enProporcion,
  type Especialidad,
  importe,
  type LineaPartida,
  NOMBRE_METODO,
  NOMBRE_METRADO_PLANO,
  NOMBRE_TIPO,
  normalizarDecimal,
  personal,
  type PartidaDetalle,
  type PartidaResumen,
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
  jornada: string;
  cuadrillas: number;
  metodo: MetodoMetrado | null;
  metradoPlano: MetradoPlano | null;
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
  jornada: '8',
  cuadrillas: 1,
  metodo: null,
  metradoPlano: null,
  cantidadBase: '',
  sugerida: false,
  activo: true,
  version: 0,
  lineas: [],
};

/** Orden y títulos de una hoja de análisis. Las herramientas van con los equipos. */
const GRUPOS: { nombre: string; tipos: TipoRecurso[] }[] = [
  { nombre: 'Mano de obra', tipos: ['MANO_OBRA'] },
  { nombre: 'Materiales', tipos: ['MATERIAL'] },
  { nombre: 'Equipos', tipos: ['HERRAMIENTA', 'EQUIPO'] },
  { nombre: 'Transporte', tipos: ['TRANSPORTE'] },
  { nombre: 'Subcontratos', tipos: ['SUBCONTRATO'] },
];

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
      @if (!esNueva()) {
        <section class="panel mt-3 grid gap-x-4 px-5 pt-5 md:grid-cols-[3fr_3fr_5fr]" aria-label="Elegir partida">
          <mat-form-field>
            <mat-label>Especialidad</mat-label>
            <mat-select [ngModel]="principalId()" (ngModelChange)="elegirPrincipal($event)">
              @for (e of principales(); track e.id; let i = $index) {
                <mat-option [value]="e.id">{{ i + 1 }}. {{ e.nombre }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Clasificación</mat-label>
            <mat-select [ngModel]="clasificacionId()" (ngModelChange)="elegirClasificacion($event)">
              <mat-option value="">Todas</mat-option>
              @for (e of clasificaciones(); track e.id) {
                <mat-option [value]="e.id">{{ e.nombre }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Partida</mat-label>
            <input
              #campoPartida
              #abrirPartidas="matAutocompleteTrigger"
              matInput
              autocomplete="off"
              [placeholder]="'Elija entre ' + cuantas() + ' partidas'"
              [matAutocomplete]="partidasDe"
              [ngModel]="textoPartida()"
              (ngModelChange)="textoPartida.set($event)"
              (focus)="campoPartida.select()"
              (blur)="restaurarTexto()"
            />
            <mat-icon matSuffix aria-hidden="true">arrow_drop_down</mat-icon>
            <mat-autocomplete
              #partidasDe="matAutocomplete"
              class="max-h-96!"
              [displayWith]="nombrePartida"
              (optionSelected)="abrirPartida($event.option.value)"
            >
              @for (g of opciones(); track g.id) {
                <mat-optgroup [label]="g.nombre">
                  @for (p of g.partidas; track p.id) {
                    <mat-option [value]="p">
                      {{ p.nombre }}
                      <span class="text-tenue">{{ p.codigo }}</span>
                    </mat-option>
                  }
                </mat-optgroup>
              } @empty {
                <mat-option disabled>No hay partidas que coincidan.</mat-option>
              }
            </mat-autocomplete>
          </mat-form-field>
        </section>
      }
      <form (ngSubmit)="guardar()">
        <div class="mt-5 flex flex-wrap items-center gap-3">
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
            <mat-label>Nombre de la partida</mat-label>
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
            <mat-label>Pertenece a</mat-label>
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
          <mat-form-field class="md:col-span-3">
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
          <details class="md:col-span-6">
            <summary class="cursor-pointer py-2 text-tenue">Opciones avanzadas: especificación y metrado automático</summary>
            <div class="mt-3 grid gap-x-4 gap-y-1 md:grid-cols-6">
              <mat-form-field class="md:col-span-6">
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
              <mat-form-field class="md:col-span-6">
                <mat-label>Si el plano se lee, usa</mat-label>
                <mat-select
                  name="metradoPlano"
                  [disabled]="!editable"
                  [ngModel]="b.metradoPlano"
                  (ngModelChange)="cambiar({ metradoPlano: $event })"
                >
                  <mat-option [value]="null">Ninguna cantidad del plano</mat-option>
                  @for (m of metradosPlano; track m) {
                    <mat-option [value]="m">{{ nombreMetradoPlano[m] }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
            </div>
          </details>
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
          <div class="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-linea px-4 py-3">
            <label class="flex items-center gap-2">
              Rendimiento
              <input
                class="celda w-24 text-right"
                name="rendimiento"
                inputmode="decimal"
                [disabled]="!editable"
                [ngModel]="b.rendimiento"
                (ngModelChange)="cambiarRendimiento(normalizar($event))"
              />
              {{ unidadActual() || 'unidades' }} / día
            </label>
            <label class="flex items-center gap-2">
              Jornada
              <select
                class="celda"
                name="jornada"
                [disabled]="!editable"
                [ngModel]="b.jornada"
                (ngModelChange)="escalar({ jornada: $event })"
              >
                @for (h of horas(); track h) {
                  <option [value]="h">{{ h }} h</option>
                }
              </select>
            </label>
            <label
              class="flex items-center gap-2"
              title="Multiplica a la vez el personal, los equipos por hora y el rendimiento"
            >
              Cuadrillas
              <select
                class="celda"
                name="cuadrillas"
                [disabled]="!editable"
                [ngModel]="b.cuadrillas"
                (ngModelChange)="escalar({ cuadrillas: $event })"
              >
                @for (n of cuadrillas; track n) {
                  <option [ngValue]="n">{{ n }}</option>
                }
              </select>
            </label>
            <span class="ml-auto text-base font-semibold">
              Costo unitario directo{{ unidadActual() ? ' por ' + unidadActual() : '' }}
              <span class="ml-3 tabular-nums" data-prueba="precio-unitario"
                >S/ {{ importe(calculo().precioUnitario) }}</span
              >
            </span>
          </div>
          <table class="tabla apu">
            <thead>
              <tr>
                <th>Código</th>
                <th>Descripción del recurso</th>
                <th>Unidad</th>
                <th class="text-right!">Cuadrilla</th>
                <th class="text-right!">Desperdicio %</th>
                <th class="text-right!">Cantidad</th>
                <th class="text-right!">Precio S/</th>
                <th class="text-right!">Parcial S/</th>
                <th><span class="sr-only">Quitar</span></th>
              </tr>
            </thead>
            @for (g of grupos(); track g.nombre) {
              <tbody>
                <tr class="bg-acento/8 font-semibold">
                  <td class="py-2!"></td>
                  <td colspan="8" class="py-2!">{{ g.nombre }}</td>
                </tr>
                @for (l of g.lineas; track l.recursoId) {
                  <tr>
                    <td class="text-tenue tabular-nums">{{ l.codigo }}</td>
                    <td>
                      {{ l.nombre }}
                      @if (l.modo !== 'PORCENTAJE_MO' && !+l.precio) {
                        <span class="ml-2 text-xs text-aviso">por cotizar</span>
                      } @else if (l.simulado) {
                        <span class="ml-2 text-xs text-tenue">simulado</span>
                      }
                    </td>
                    <td>{{ l.modo === 'PORCENTAJE_MO' ? '%MO' : l.unidad }}</td>
                    <td class="py-1! text-right">
                      @if (conCuadrilla(l)) {
                        <input
                          class="celda w-24 text-right"
                          inputmode="decimal"
                          [name]="'cuadrilla' + l.i"
                          [disabled]="!editable"
                          [attr.aria-label]="'Cuadrilla de ' + l.nombre"
                          [ngModel]="l.modo === 'CUADRILLA' ? l.valor : ''"
                          (focus)="entrarCuadrilla()"
                          (ngModelChange)="cambiarCuadrilla(l.i, $event)"
                          (keydown.enter)="siguiente($event)"
                        />
                      }
                    </td>
                    <td class="py-1! text-right">
                      @if (l.tipo === 'MATERIAL' || +l.desperdicio) {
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
                    <td class="py-1! text-right tabular-nums">
                      @if (l.modo === 'CUADRILLA' && l.tipo === 'MANO_OBRA' && !+l.desperdicio) {
                        <input
                          #horasHombreDe
                          class="celda w-28 text-right"
                          inputmode="decimal"
                          title="Rendimiento = cuadrilla × jornada ÷ esta cantidad"
                          [disabled]="!editable"
                          [attr.aria-label]="'Horas de ' + l.nombre"
                          [value]="cuatroDecimales(l.cantidad)"
                          (change)="cambiarHoras(l, horasHombreDe, l.cantidad)"
                          (keydown.enter)="siguiente($event)"
                        />
                      } @else if (l.modo === 'CUADRILLA') {
                        <span class="pr-[9px]">{{ cuatroDecimales(l.cantidad) }}</span>
                      } @else {
                        <input
                          class="celda w-28 text-right"
                          inputmode="decimal"
                          [name]="'cantidad' + l.i"
                          [disabled]="!editable"
                          [attr.aria-label]="'Cantidad de ' + l.nombre"
                          [ngModel]="l.valor"
                          (ngModelChange)="cambiarLinea(l.i, { valor: normalizar($event) })"
                          (keydown.enter)="siguiente($event)"
                        />
                        @if (+l.desperdicio) {
                          <span class="block pr-[9px] text-xs text-tenue"
                            >{{ cuatroDecimales(l.cantidad) }} con desperdicio</span
                          >
                        }
                      }
                    </td>
                    <td class="text-right tabular-nums">
                      {{ importe(l.modo === 'PORCENTAJE_MO' ? calculo().porTipo.MANO_OBRA : l.precio) }}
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
                <tr class="font-semibold">
                  <td colspan="7" class="py-2! text-right">Subtotal</td>
                  <td class="py-2! text-right tabular-nums">{{ importe(g.total) }}</td>
                  <td class="py-2!"></td>
                </tr>
              </tbody>
            } @empty {
              <tbody>
                <tr>
                  <td colspan="9" class="text-tenue">Agregue insumos para calcular el precio.</td>
                </tr>
              </tbody>
            }
          </table>
          <div class="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-linea px-4 py-3">
            <label class="flex items-center gap-2">
              Metrado
              <input
                class="celda w-24 text-right"
                name="metradoPrueba"
                inputmode="decimal"
                [ngModel]="metrado()"
                (ngModelChange)="metrado.set(normalizar($event))"
              />
              {{ unidadActual() }}
            </label>
            @if (prueba().dias; as dias) {
              <span>Días según rendimiento <span class="ml-1 font-medium tabular-nums">{{ dias }}</span></span>
            }
            <span class="ml-auto text-base font-semibold">
              Costo directo total
              <span class="ml-3 tabular-nums" data-prueba="costo-directo">S/ {{ importe(prueba().total) }}</span>
            </span>
          </div>
        </div>
        <p class="mt-2 text-tenue">El metrado de aquí es solo para probar: no se guarda ni cambia cotizaciones.</p>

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
  protected readonly metradosPlano = METRADOS_PLANO;
  protected readonly nombreMetradoPlano = NOMBRE_METRADO_PLANO;
  protected readonly cuatroDecimales = cuatroDecimales;
  protected readonly sinTexto = () => '';

  protected readonly especialidades = signal<ReturnType<typeof enArbol>>([]);
  private readonly partidas = signal<PartidaResumen[]>([]);
  protected readonly principalId = signal('');
  protected readonly clasificacionId = signal('');
  /** Texto buscado, o la partida abierta. */
  protected readonly textoPartida = signal<string | PartidaResumen>('');
  private readonly abrirPartidas = viewChild('abrirPartidas', { read: MatAutocompleteTrigger });
  protected readonly nombrePartida = (p: string | PartidaResumen | null) =>
    typeof p === 'string' ? p : (p?.nombre ?? '');
  protected readonly principales = computed(() => {
    const abierta = this.borrador().especialidadId;
    const suya = (e: Especialidad) => e.id === abierta || e.id === this.principalDe(abierta);
    return this.especialidades().filter((e) => !e.nivel && (e.activo || suya(e)));
  });
  private readonly deLaEspecialidad = computed(() =>
    agrupar(
      this.especialidades(),
      this.partidas().filter((p) => p.activo || p.id === this.id()),
      this.principalId(),
    ),
  );
  protected readonly clasificaciones = computed(() => this.deLaEspecialidad().filter((g) => g.padreId));
  private readonly elegidas = computed(() => {
    const c = this.clasificacionId();
    return this.deLaEspecialidad().filter((g) => !c || g.id === c);
  });
  protected readonly cuantas = computed(() => this.elegidas().reduce((n, g) => n + g.partidas.length, 0));
  protected readonly opciones = computed(() => {
    const texto = this.textoPartida();
    // Con una partida abierta se muestran todas las de su grupo.
    if (typeof texto !== 'string' || !texto) return this.elegidas();
    return this.elegidas()
      .map((g) => ({ ...g, partidas: g.partidas.filter((p) => coincide(`${p.codigo} ${p.nombre}`, texto)) }))
      .filter((g) => g.partidas.length);
  });
  protected readonly unidades = signal<Unidad[]>([]);
  private readonly recursos = signal<Recurso[]>([]);
  private readonly jornadaEmpresa = signal('8');
  /** Lo último escrito a mano: ir y volver de jornada o de cuadrillas no acumula redondeos. */
  private escrito = VACIO;
  private horasHombre = 0;
  /** Cómo estaba todo al entrar a una celda de cuadrilla, para calcular mientras se escribe. */
  private alEntrar = { borrador: VACIO, horasHombre: 0 };
  protected readonly cuadrillas = Array.from({ length: 20 }, (_, i) => i + 1);
  /** De 1 a 8 horas, más la de la empresa si es distinta. */
  protected readonly horas = computed(() => [
    ...new Set(['1', '2', '3', '4', '5', '6', '7', '8', this.jornadaEmpresa()]),
  ]);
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
    calcularApu({ horasJornada: this.borrador().jornada, ...this.borrador() }),
  );
  protected readonly grupos = computed(() => {
    const c = this.calculo();
    const lineas = this.borrador().lineas.map((l, i) => ({ ...l, i, ...c.lineas[i]! }));
    return GRUPOS.map(({ nombre, tipos }) => ({
      nombre,
      total: redondear(tipos.reduce((t, x) => t.plus(c.porTipo[x]), decimal('0'))),
      lineas: tipos.flatMap((tipo) => lineas.filter((l) => l.tipo === tipo)),
    })).filter((g) => g.lineas.length);
  });
  /** Prueba de cuánto costaría y duraría un metrado. No se guarda. */
  protected readonly metrado = signal('1');
  protected readonly prueba = computed(() => {
    const metrado = decimal(this.metrado());
    const rendimiento = decimal(this.borrador().rendimiento);
    const dias = rendimiento.gt(0) ? metrado.div(rendimiento) : null;
    return {
      total: redondear(metrado.times(this.calculo().precioUnitario)),
      dias: dias && redondear(dias, dias.lt(1) ? 4 : 2),
    };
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
    this.metrado.set('1');
    const origen = id === 'nueva' ? copia : id;
    try {
      const [especialidades, unidades, recursos, partida, empresa, partidas] = await Promise.all([
        this.api.leer<Especialidad[]>('especialidades'),
        this.api.leer<Unidad[]>('unidades'),
        this.api.leer<Recurso[]>('recursos'),
        origen ? this.api.leer<PartidaDetalle>(`partidas/${origen}`) : null,
        // Una partida guardada ya trae la jornada.
        !origen && this.sesion.puede('empresa.ver') ? this.api.leer<Empresa>('empresa') : null,
        id === 'nueva' ? [] : this.api.leer<PartidaResumen[]>('partidas'),
      ]);
      this.partidas.set(partidas);
      this.especialidades.set(enArbol(especialidades));
      this.unidades.set(unidades);
      this.recursos.set(recursos);
      this.jornadaEmpresa.set(partida?.jornadaEmpresa ?? empresa?.horasJornada ?? '8');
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
            jornada: p.horasJornada,
            cuadrillas: p.cuadrillas,
            metodo: p.metodo,
            metradoPlano: p.metradoPlano,
            cantidadBase: p.cantidadBase ?? '',
            sugerida: p.sugerida,
            activo: p.activo,
            version: p.version,
            lineas: p.lineas.map((l) => ({ ...l, valor: cuatroDecimales(l.valor) })),
          }
        : { ...VACIO, jornada: this.jornadaEmpresa() },
    );
    this.anclar();
    this.sucio.set(false);
    this.ubicar();
  }

  private principalDe(id: string) {
    const e = this.especialidades().find((x) => x.id === id);
    return e?.padreId ?? e?.id ?? '';
  }
  /** Los selectores vuelven a la partida abierta. */
  private ubicar() {
    const { especialidadId } = this.borrador();
    this.principalId.set(this.principalDe(especialidadId));
    this.clasificacionId.set(this.principalId() === especialidadId ? '' : especialidadId);
    this.textoPartida.set(this.partidas().find((p) => p.id === this.id()) ?? '');
  }
  protected elegirPrincipal(id: string) {
    this.principalId.set(id);
    this.elegirClasificacion('');
  }
  protected elegirClasificacion(id: string) {
    this.clasificacionId.set(id);
    this.textoPartida.set('');
    // Después de que se cierre la lista anterior.
    setTimeout(() => this.abrirPartidas()?.openPanel(), 200);
  }
  /** Al salir del campo sin elegir, vuelve a decir la partida abierta si sigue en la lista. */
  protected restaurarTexto() {
    const abierta = this.elegidas().flatMap((g) => g.partidas).find((p) => p.id === this.id());
    if (abierta) this.textoPartida.set(abierta);
  }
  protected async abrirPartida(p: PartidaResumen) {
    if (p.id === this.id()) return this.ubicar();
    // Falso si hay cambios sin guardar y la persona decide quedarse.
    if (!(await this.router.navigate(['/partidas', p.id]))) this.ubicar();
  }

  /** La cuadrilla da horas: no sirve para un equipo que se paga por día. */
  protected conCuadrilla(l: LineaPartida) {
    return l.modo === 'CUADRILLA' || (l.modo === 'CANTIDAD' && ['hh', 'hm', 'h'].includes(l.unidad));
  }
  /** Fija las horas-hombre por unidad que resultan de lo escrito: de ellas se despeja el rendimiento. */
  private anclar() {
    const b = this.borrador();
    this.escrito = b;
    this.horasHombre = (personal(b.lineas) * Number(b.jornada)) / Number(b.rendimiento) || 0;
  }
  protected entrarCuadrilla() {
    this.alEntrar = { borrador: this.borrador(), horasHombre: this.horasHombre };
  }
  /**
   * Con la cuadrilla vacía, la cantidad se escribe a mano. Al cambiar el personal se mantienen las
   * horas-hombre por unidad y se despeja el rendimiento; un trabajador nuevo suma horas y no lo cambia.
   */
  protected cambiarCuadrilla(i: number, texto: string) {
    const valor = normalizarDecimal(texto);
    const { borrador: antes, horasHombre } = this.alEntrar;
    const previa = antes.lineas[i];
    this.cambiarLinea(i, { modo: valor ? 'CUADRILLA' : 'CANTIDAD', valor });
    if (previa?.tipo !== 'MANO_OBRA') {
      this.escrito = this.borrador();
      return;
    }
    let rendimiento = antes.rendimiento;
    const jornada = Number(antes.jornada);
    const cambia = previa.modo === 'CUADRILLA' && Number(previa.valor) > 0 && Number(valor) > 0;
    if (cambia && horasHombre)
      rendimiento = this.exacto((personal(this.borrador().lineas) * jornada) / horasHombre);
    else if (!Number(rendimiento) && previa.modo === 'CANTIDAD')
      rendimiento = despejarRendimiento(Number(valor), jornada, Number(previa.valor));
    this.cambiar({ rendimiento });
    this.anclar();
    // Sin el redondeo del rendimiento: varios cambios seguidos no acumulan error.
    if (cambia && horasHombre) this.horasHombre = horasHombre;
  }
  /** Escribir las horas-hombre de una tabla despeja el rendimiento. */
  protected cambiarHoras(l: LineaPartida, campo: HTMLInputElement, cantidad: string) {
    const horas = Number(normalizarDecimal(campo.value));
    const rendimiento = despejarRendimiento(Number(l.valor), Number(this.borrador().jornada), horas);
    if (rendimiento && horas !== Number(cantidad)) this.cambiarRendimiento(rendimiento);
    else campo.value = cuatroDecimales(cantidad);
  }
  private exacto = (r: number) => (Number.isFinite(r) && r > 0 ? String(Number(r.toFixed(4))) : '');

  protected cambiar(c: Partial<Borrador>) {
    this.borrador.update((b) => ({ ...b, ...c }));
    this.sucio.set(true);
  }
  protected cambiarLinea(i: number, c: Partial<LineaPartida>) {
    this.cambiar({ lineas: this.borrador().lineas.map((l, k) => (k === i ? { ...l, ...c } : l)) });
  }
  protected quitar(i: number) {
    this.cambiar({ lineas: this.borrador().lineas.filter((_, k) => k !== i) });
    this.anclar();
  }
  protected agregar(r: Recurso) {
    const modo = r.unidad.codigo === '%' ? 'PORCENTAJE_MO' : 'CANTIDAD';
    const { id: recursoId, codigo, tipo, nombre, precio, simulado } = r;
    this.buscado.set('');
    this.cambiar({
      lineas: [
        ...this.borrador().lineas,
        { recursoId, codigo, tipo, nombre, precio, simulado, unidad: r.unidad.codigo, modo, valor: '', desperdicio: '0' },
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

  protected cambiarRendimiento(rendimiento: string) {
    this.cambiar({ rendimiento });
    this.anclar();
  }
  /** Más horas o más cuadrillas completas avanzan en proporción: el costo por unidad se mantiene. */
  protected escalar(c: Partial<Pick<Borrador, 'jornada' | 'cuadrillas'>>) {
    const { jornada, cuadrillas, lineas } = { ...this.borrador(), ...c };
    const antes = this.escrito;
    this.cambiar({
      jornada,
      cuadrillas,
      rendimiento: enProporcion(
        antes.rendimiento,
        Number(antes.jornada) * antes.cuadrillas,
        Number(jornada) * cuadrillas,
      ),
      lineas: lineas.map((l) => {
        const base = antes.lineas.find((x) => x.recursoId === l.recursoId);
        return l.modo === 'CUADRILLA' && base && cuadrillas !== this.borrador().cuadrillas
          ? { ...l, valor: enProporcion(base.valor, antes.cuadrillas, cuadrillas) }
          : l;
      }),
    });
  }

  protected async guardar() {
    const b = this.borrador();
    if (this.guardando() || !this.sucio()) return;
    if (!b.nombre.trim() || !b.especialidadId || !b.unidadId)
      return this.api.avisar('Complete el nombre, a qué especialidad pertenece y la unidad');
    const vacia = b.lineas.find((l) => !Number(l.valor));
    if (vacia) return this.api.avisar(`Falta la cuadrilla o la cantidad de ${vacia.nombre}`);
    if (b.metodo && !b.cantidadBase) return this.api.avisar('Escriba la cantidad base de la estimación');
    this.guardando.set(true);
    const { version, activo, lineas, jornada, ...datos } = b;
    const cuerpo = {
      ...datos,
      // Si coincide con la de la empresa, la sigue cuando esta cambie.
      horasJornada: jornada === this.jornadaEmpresa() ? null : Number(jornada),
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
