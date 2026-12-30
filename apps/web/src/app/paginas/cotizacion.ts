import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { calcularCotizacion, revisarCotizacion, type Rubro, RUBROS, type Tasa } from '@construct-cost/motor-calculo';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router, RouterLink } from '@angular/router';
import { Api, Sesion } from '../nucleo/api';
import { importe, NOMBRE_TIPO, normalizarDecimal } from '../nucleo/catalogo';
import {
  advertencias,
  avance,
  type Cotizacion,
  type Margenes,
  NOMBRE_ESTADO,
  NOMBRE_OBRA,
  paraCalcular,
  type PartidaCotizada,
  type PasoCotizacion,
} from '../nucleo/cotizacion';
import type { ConCambios } from '../nucleo/guardias';
import { abrirDialogo } from './dialogos-comercial';
import { type Actualizacion, DialogoActualizar, DialogoAgregar } from './dialogos-cotizacion';

const NOMBRE_RUBRO: Record<Rubro, string> = { ...NOMBRE_TIPO, SIN_DETALLE: 'Precios escritos a mano' };
const ADICIONALES: readonly { tasa: Exclude<Tasa, 'igv'>; nombre: string }[] = [
  { tasa: 'contingencia', nombre: 'Contingencia' },
  { tasa: 'imprevistos', nombre: 'Imprevistos' },
  { tasa: 'transporte', nombre: 'Transporte' },
  { tasa: 'gastosGenerales', nombre: 'Gastos generales' },
  { tasa: 'utilidad', nombre: 'Utilidad' },
];
const TASA = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

@Component({
  selector: 'cc-cotizacion',
  imports: [
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSlideToggleModule,
    RouterLink,
  ],
  template: `
    <a routerLink="/cotizaciones" class="inline-flex items-center gap-1 text-tenue hover:underline">
      <mat-icon aria-hidden="true">chevron_left</mat-icon>Cotizaciones
    </a>
    @if (borrador(); as c) {
      @let r = calculo()!;
      <div class="mt-2 flex flex-wrap items-start gap-3">
        <div class="flex-1">
          <h1 class="text-2xl font-semibold tracking-tight">{{ c.proyecto.nombre }}</h1>
          <p class="mt-1 text-tenue">
            {{ c.numero }}, {{ c.proyecto.cliente.nombre }}, {{ obra[c.proyecto.tipoObra] }}
            @if (c.estado === 'ANULADA') {
              <span class="font-medium text-inactivo">Anulada</span>
            }
          </p>
          @if (c.estado === 'APROBADA') {
            <p class="mt-1 flex items-center gap-2 font-medium text-acento">
              <mat-icon aria-hidden="true">lock</mat-icon>
              Aprobada por {{ c.aprobadoPor }} el {{ c.aprobadoEn | date: 'dd/MM/yyyy' }}
            </p>
          }
          @if (c.versiones.length > 1) {
            <p class="mt-1 flex flex-wrap gap-x-4">
              @for (v of c.versiones; track v.id) {
                @if (v.id === c.id) {
                  <span class="font-medium">Versión {{ v.revision }}</span>
                } @else {
                  <a class="text-acento hover:underline" [routerLink]="['/cotizaciones', v.id]"
                    >Versión {{ v.revision }}, {{ nombreEstado[v.estado].toLowerCase() }}</a
                  >
                }
              }
            </p>
          }
        </div>
        @if (editable()) {
          <button mat-stroked-button (click)="agregar()"><mat-icon>add</mat-icon>Agregar partidas</button>
        }
        @if (c.margenes) {
          <button mat-stroked-button [matMenuTriggerFor]="descargas" [disabled]="ocupado()">
            <mat-icon>download</mat-icon>Descargar
          </button>
          <mat-menu #descargas="matMenu" xPosition="before">
            <button mat-menu-item (click)="descargar('pdf')">PDF para el cliente</button>
            <button mat-menu-item (click)="descargar('detallado')">PDF detallado</button>
            <button mat-menu-item (click)="descargar('excel')">Excel con fórmulas</button>
          </mat-menu>
        }
        @if (c.estado === 'BORRADOR' && c.margenes && puedeAprobar) {
          <button mat-stroked-button [disabled]="ocupado()" (click)="aprobar()">
            <mat-icon>lock</mat-icon>Aprobar
          </button>
        }
        @if (c.estado === 'APROBADA' && puedeEditar && !enBorrador()) {
          <button mat-flat-button [disabled]="ocupado()" (click)="nuevaVersion()">Nueva versión</button>
        }
        @if (puedeEditar) {
          <button mat-icon-button [matMenuTriggerFor]="acciones" aria-label="Más acciones">
            <mat-icon>more_vert</mat-icon>
          </button>
          <mat-menu #acciones="matMenu" xPosition="before">
            @if (editable()) {
              <button mat-menu-item (click)="actualizarPrecios()">Actualizar precios del catálogo</button>
            }
            <button mat-menu-item (click)="duplicar()">Duplicar</button>
            @if (c.estado !== 'APROBADA') {
              <button mat-menu-item (click)="cambiarEstado()">
                {{ c.estado === 'ANULADA' ? 'Reactivar' : 'Anular' }}
              </button>
              <button mat-menu-item [disabled]="ocupado()" (click)="eliminar()">Eliminar</button>
            }
          </mat-menu>
        }
      </div>

      @if (editable()) {
        <ol class="panel mt-5 grid grid-cols-2 lg:grid-cols-4" aria-label="Avance de la cotización">
          @for (p of pasos(); track p.clave) {
            <li>
              <button
                class="flex size-full cursor-pointer items-start gap-3 rounded-lg px-4 py-3 text-left hover:bg-acento/5 disabled:cursor-default"
                [class.bg-acento/10]="p === actual()"
                [attr.aria-current]="p === actual() ? 'step' : null"
                [disabled]="ocupado() || (p.clave === 'aprobar' && (p !== actual() || !puedeAprobar || !c.margenes))"
                (click)="irA(p.clave)"
              >
                <mat-icon
                  class="shrink-0"
                  [class]="p.listo ? 'text-activo!' : p === actual() ? 'text-acento!' : 'text-tenue!'"
                  aria-hidden="true"
                  >{{ p.listo ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon
                >
                <span>
                  <span class="block font-medium">{{ $index + 1 }}. {{ p.nombre }}</span>
                  <span [class]="p === actual() ? 'text-texto' : 'text-tenue'">{{ p.detalle }}</span>
                </span>
              </button>
            </li>
          }
        </ol>
      }

      <section class="panel mt-5 p-5" aria-label="Datos de la obra">
        <div class="grid gap-x-4 gap-y-1 md:grid-cols-6">
          <mat-form-field class="md:col-span-1">
            <mat-label>Pisos</mat-label>
            <input
              matInput
              type="number"
              min="1"
              max="60"
              class="text-right"
              [disabled]="!editable() || !c.areas.length"
              [ngModel]="c.areas.length || null"
              (ngModelChange)="cambiarPisos($event)"
            />
          </mat-form-field>
          <mat-form-field class="md:col-span-2">
            <mat-label>{{ distintas() ? 'Área del piso 1' : c.porActividades ? 'Área por piso (opcional)' : 'Área por piso' }}</mat-label>
            <input
              matInput
              inputmode="decimal"
              class="text-right"
              [disabled]="!editable()"
              [ngModel]="c.areas[0] ?? ''"
              (ngModelChange)="cambiarArea(0, $event)"
            />
            <span matTextSuffix>&nbsp;m²</span>
            @if (c.areas.length) {
              <mat-hint>{{ importe(r.areaTotal) }} m² en total</mat-hint>
            } @else {
              <mat-hint>Con el área se estiman algunos metrados</mat-hint>
            }
          </mat-form-field>
          <mat-form-field class="md:col-span-3">
            <mat-label>Título (opcional)</mat-label>
            <input
              matInput
              maxlength="120"
              [disabled]="!editable()"
              [ngModel]="c.titulo"
              (ngModelChange)="cambiar({ titulo: $event })"
            />
          </mat-form-field>
          @if (distintas()) {
            <div class="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4 md:col-span-6">
              @for (a of c.areas; track $index) {
                @if ($index) {
                  <label class="flex items-center gap-2">
                    <span class="whitespace-nowrap text-tenue">Piso {{ $index + 1 }}</span>
                    <input
                      class="celda w-full text-right"
                      inputmode="decimal"
                      [disabled]="!editable()"
                      [ngModel]="a"
                      (ngModelChange)="cambiarArea($index, $event)"
                    />
                  </label>
                }
              }
            </div>
          }
          @if (c.areas.length > 1) {
            <mat-checkbox
              class="md:col-span-6"
              [disabled]="!editable()"
              [ngModel]="distintas()"
              (ngModelChange)="cambiarDistintas($event)"
              >Los pisos tienen áreas distintas</mat-checkbox
            >
          }
          @if (c.plano; as p) {
            <p class="mt-1 flex flex-wrap items-center gap-x-3 md:col-span-6">
              <span
                >Áreas medidas en
                <a class="font-medium break-words text-acento hover:underline" [routerLink]="['/planos', p.id]">{{
                  p.nombre
                }}</a></span
              >
              @if (difiereDelPlano()) {
                <span class="text-aviso">El plano mide {{ p.areas.join(', ') }} m²</span>
              } @else if (p.cantidades) {
                <span class="text-aviso">El plano tiene cantidades que esta cotización no usa todavía</span>
              }
              @if (editable() && (difiereDelPlano() || p.cantidades)) {
                <button mat-button [disabled]="ocupado()" (click)="usarPlano()">Traer del plano</button>
              }
            </p>
          }
        </div>
      </section>

      @if (avisos().length) {
        <ul class="mt-4 grid gap-2 rounded-lg border border-linea bg-panel p-4" aria-label="Por revisar">
          @for (a of avisos(); track a) {
            <li class="flex gap-3">
              <mat-icon class="shrink-0 text-aviso!" aria-hidden="true">warning</mat-icon>{{ a }}
            </li>
          }
        </ul>
      }

      <div class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id="t-presupuesto" class="flex-1 text-lg font-semibold">Presupuesto</h2>
        @if (!c.porActividades) {
          <mat-checkbox [ngModel]="todas()" (ngModelChange)="todas.set($event)">
            Mostrar partidas no incluidas ({{ apagadas() }})
          </mat-checkbox>
        }
        <button mat-button (click)="cerradas.set(cerradas().length ? [] : idsSecciones())">
          {{ cerradas().length ? 'Expandir' : 'Contraer' }}
        </button>
      </div>
      <div class="panel mt-2 overflow-x-auto overflow-y-hidden">
        <table class="tabla hoja">
          <thead>
            <tr>
              @if (!c.porActividades) {
                <th class="w-14"><span class="sr-only">Incluir</span></th>
              }
              <th>Partida</th>
              <th>Ud.</th>
              <th class="text-right!">Metrado</th>
              <th class="text-right!">P. unitario S/</th>
              <th class="text-right!">Parcial S/</th>
              <th><span class="sr-only">Quitar</span></th>
            </tr>
          </thead>
          @for (g of grupos(); track g.id) {
            <tbody>
              <tr class="bg-acento/8" [class.apagada]="!g.activa">
                @if (!c.porActividades) {
                <td class="py-1!">
                  <mat-slide-toggle
                    hideIcon
                    [disabled]="!editable()"
                    [aria-label]="'Incluir ' + g.nombre"
                    [ngModel]="g.incluida"
                    (ngModelChange)="incluirSeccion(g.id, $event)"
                  />
                </td>
                }
                <td class="py-1! font-semibold" colspan="3" [class.pl-8!]="g.padreId">
                  @if (g.partidas.length) {
                    <button
                      class="flex cursor-pointer items-center gap-1 text-left"
                      [attr.aria-expanded]="g.abierta"
                      (click)="alternar(g.id)"
                    >
                      <mat-icon aria-hidden="true">{{ g.abierta ? 'expand_more' : 'chevron_right' }}</mat-icon>
                      {{ g.codigo }} {{ g.nombre }}
                    </button>
                  } @else {
                    <span class="pl-7">{{ g.codigo }} {{ g.nombre }}</span>
                  }
                </td>
                <td class="py-1! text-right text-tenue tabular-nums">{{ g.participacion }} %</td>
                <td class="py-1! text-right font-semibold tabular-nums">{{ importe(g.total) }}</td>
                <td class="py-1!"></td>
              </tr>
              @if (g.abierta) {
                @for (p of g.partidas; track p.id) {
                  @let x = r.partidas[p.id]!;
                  <tr [class.apagada]="!x.activa">
                    @if (!c.porActividades) {
                    <td class="py-1!">
                      <mat-checkbox
                        [disabled]="!editable()"
                        [aria-label]="'Incluir ' + p.nombre"
                        [ngModel]="p.incluida"
                        (ngModelChange)="incluirPartida(p, $event)"
                      />
                    </td>
                    }
                    <td class="min-w-52">
                      <span class="mr-1 text-tenue tabular-nums">{{ p.codigo }}</span>
                      @if (p.origenId && verApu) {
                        <a class="hover:underline" title="Ver su análisis de precio" [routerLink]="['/partidas', p.origenId]">{{
                          p.nombre
                        }}</a>
                      } @else {
                        {{ p.nombre }}
                      }
                    </td>
                    <td>{{ p.unidad }}</td>
                    <td class="py-1! text-right whitespace-nowrap">
                      @if (p.metradoManual !== null) {
                        @if ((p.metodo || p.metradoPlano) && editable()) {
                          <button
                            class="mr-1 cursor-pointer text-xs text-acento underline"
                            [title]="p.metradoPlano ? 'Volver al metrado del plano' : 'Volver al estimado por área'"
                            [attr.aria-label]="
                              'Volver al metrado ' + (p.metradoPlano ? 'del plano' : 'estimado') + ' de ' + p.nombre
                            "
                            (click)="cambiarPartida(p.id, { metradoManual: null })"
                          >
                            manual
                          </button>
                        } @else {
                          <span class="mr-1 text-xs text-tenue">manual</span>
                        }
                      } @else if (x.activa && !+x.metrado) {
                        <span class="mr-1 text-xs font-medium text-aviso">por llenar</span>
                      } @else if (p.metradoPlano) {
                        <span class="mr-1 text-xs font-medium text-acento">del plano</span>
                      } @else if (p.metodo) {
                        <span class="mr-1 text-xs text-tenue">estimado</span>
                      }
                      <input
                        class="celda metrado w-28 text-right"
                        [id]="'metrado-' + p.id"
                        [class.border-aviso!]="x.activa && !+x.metrado"
                        inputmode="decimal"
                        [disabled]="!editable()"
                        [attr.aria-label]="'Metrado de ' + p.nombre"
                        [ngModel]="p.metradoManual ?? x.metrado"
                        (ngModelChange)="escribirMetrado(p, x.metrado, $event)"
                        (blur)="p.metradoManual === '' && cambiarPartida(p.id, { metradoManual: null })"
                        (keydown.enter)="siguiente($event, '.metrado')"
                      />
                    </td>
                    <td class="py-1! text-right whitespace-nowrap">
                      @if (p.precioManual !== null) {
                        @if (p.apu && editable()) {
                          <button
                            class="mr-1 cursor-pointer text-xs text-acento underline"
                            title="Volver al precio del APU"
                            [attr.aria-label]="'Volver al precio del APU de ' + p.nombre"
                            (click)="cambiarPartida(p.id, { precioManual: null })"
                          >
                            manual
                          </button>
                        } @else {
                          <span class="mr-1 text-xs text-tenue">manual</span>
                        }
                      }
                      <input
                        class="celda precio w-24 text-right"
                        [id]="'precio-' + p.id"
                        inputmode="decimal"
                        [disabled]="!editable()"
                        [attr.aria-label]="'Precio unitario de ' + p.nombre"
                        [ngModel]="p.precioManual ?? x.precioUnitario"
                        (ngModelChange)="escribirPrecio(p, x.precioUnitario, $event)"
                        (blur)="
                          p.precioManual === '' && cambiarPartida(p.id, { precioManual: p.apu ? null : '0' })
                        "
                        (keydown.enter)="siguiente($event, '.precio')"
                      />
                    </td>
                    <td class="text-right font-medium tabular-nums">{{ importe(x.parcial) }}</td>
                    <td class="w-10 py-0!">
                      @if (editable() && (c.porActividades || !p.origenId)) {
                        <button mat-icon-button (click)="quitar(p)" [attr.aria-label]="'Quitar ' + p.nombre">
                          <mat-icon>close</mat-icon>
                        </button>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          } @empty {
            <tbody>
              <tr>
                <td [attr.colspan]="c.porActividades ? 6 : 7" class="py-10! text-center">
                  <p class="text-tenue">Todavía no hay partidas en esta cotización.</p>
                  @if (editable()) {
                    <button mat-flat-button class="mt-4" (click)="agregar()">
                      <mat-icon>add</mat-icon>Agregar partidas
                    </button>
                  }
                </td>
              </tr>
            </tbody>
          }
        </table>
      </div>

      <div class="mt-6 grid items-start gap-5 lg:grid-cols-2">
        <section class="panel p-5" aria-labelledby="t-rubros">
          <h2 id="t-rubros" class="text-lg font-semibold">Composición del costo directo</h2>
          <dl class="mt-3">
            @for (x of rubros(); track x.nombre) {
              <div class="flex justify-between gap-4 border-b border-linea py-2 last:border-0">
                <dt>{{ x.nombre }}</dt>
                <dd class="tabular-nums">{{ importe(x.valor) }}</dd>
              </div>
            } @empty {
              <p class="text-tenue">No hay partidas incluidas.</p>
            }
          </dl>
          <mat-form-field class="mt-4">
            <mat-label>Notas internas</mat-label>
            <textarea
              matInput
              rows="3"
              maxlength="2000"
              [disabled]="!editable()"
              [ngModel]="c.notas"
              (ngModelChange)="cambiar({ notas: $event })"
            ></textarea>
          </mat-form-field>
        </section>

        @if (c.margenes; as m) {
          <section class="panel p-5" aria-labelledby="t-totales">
            <h2 id="t-totales" class="text-lg font-semibold">Totales</h2>
            <table class="mt-3 w-full tabular-nums totales">
              <tbody>
                <tr class="font-semibold">
                  <th scope="row">Costo directo</th>
                  <td></td>
                  <td>{{ importe(r.costoDirecto) }}</td>
                </tr>
                @for (a of adicionales; track a.tasa) {
                  <tr>
                    <th scope="row">{{ a.nombre }}</th>
                    <td class="whitespace-nowrap">
                      <input
                        class="celda w-18 text-right"
                        inputmode="decimal"
                        [disabled]="!editable()"
                        [attr.aria-label]="a.nombre + ', porcentaje'"
                        [ngModel]="m[a.tasa]"
                        (ngModelChange)="cambiarMargen(a.tasa, $event)"
                      />
                      %
                    </td>
                    <td>{{ importe(r[a.tasa]) }}</td>
                  </tr>
                }
                <tr class="border-t border-linea">
                  <th scope="row">Subtotal</th>
                  <td></td>
                  <td>{{ importe(r.subtotal) }}</td>
                </tr>
                <tr>
                  <th scope="row">Descuento</th>
                  <td class="whitespace-nowrap">
                    <input
                      class="celda w-24 text-right"
                      inputmode="decimal"
                      aria-label="Descuento"
                      [disabled]="!editable()"
                      [ngModel]="m.descuento"
                      (ngModelChange)="cambiarMargen('descuento', $event)"
                    />
                    <select
                      class="celda ml-1"
                      aria-label="Tipo de descuento"
                      [disabled]="!editable()"
                      [ngModel]="m.descuentoModo"
                      (ngModelChange)="cambiarMargenes({ descuentoModo: $event })"
                    >
                      <option value="PORCENTAJE">%</option>
                      <option value="MONTO">S/</option>
                    </select>
                  </td>
                  <td>{{ r.descuento === '0.00' ? '' : '-' }}{{ importe(r.descuento) }}</td>
                </tr>
                <tr>
                  <th scope="row">Base imponible</th>
                  <td></td>
                  <td>{{ importe(r.baseImponible) }}</td>
                </tr>
                <tr>
                  <th scope="row">IGV</th>
                  <td class="whitespace-nowrap">
                    <input
                      class="celda w-18 text-right"
                      inputmode="decimal"
                      aria-label="IGV, porcentaje"
                      [disabled]="!editable()"
                      [ngModel]="m.igv"
                      (ngModelChange)="cambiarMargen('igv', $event)"
                    />
                    %
                  </td>
                  <td>{{ importe(r.igv) }}</td>
                </tr>
                <tr class="border-t border-linea text-lg font-semibold">
                  <th scope="row">Total</th>
                  <td></td>
                  <td>{{ importe(r.total) }}</td>
                </tr>
                @if (c.areas.length) {
                  <tr class="text-tenue">
                    <th scope="row">Por m² sin IGV</th>
                    <td></td>
                    <td>{{ importe(r.porM2SinIgv) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
        }
      </div>

      <section class="panel mt-5 p-5" aria-labelledby="t-cliente">
        <h2 id="t-cliente" class="text-lg font-semibold">Para el cliente</h2>
        <p class="mt-1 text-tenue">Sale en el PDF y en el Excel.</p>
        <div class="mt-3 grid gap-x-4 md:grid-cols-6">
          <mat-form-field class="md:col-span-1">
            <mat-label>Validez</mat-label>
            <input
              matInput
              type="number"
              min="1"
              max="365"
              class="text-right"
              [disabled]="!editable()"
              [ngModel]="c.validezDias"
              (ngModelChange)="cambiar({ validezDias: $event })"
            />
            <span matTextSuffix>&nbsp;días</span>
          </mat-form-field>
          <mat-form-field class="md:col-span-5">
            <mat-label>Condiciones: forma de pago, plazo y lo que no incluye</mat-label>
            <textarea
              matInput
              rows="4"
              maxlength="2000"
              [disabled]="!editable()"
              [ngModel]="c.condiciones"
              (ngModelChange)="cambiar({ condiciones: $event })"
            ></textarea>
          </mat-form-field>
        </div>
      </section>

      <div
        class="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-linea bg-panel px-4 py-3 md:-mx-7 md:px-7"
      >
        <div>
          <div class="text-xs text-tenue">Costo directo S/</div>
          <div class="font-semibold tabular-nums" data-prueba="directo">{{ importe(r.costoDirecto) }}</div>
        </div>
        @if (c.margenes) {
          <div>
            <div class="text-xs text-tenue">Total con IGV S/</div>
            <div class="text-lg font-semibold tabular-nums" data-prueba="total">{{ importe(r.total) }}</div>
          </div>
          @if (c.areas.length) {
            <div>
              <div class="text-xs text-tenue">Por m² S/</div>
              <div class="font-semibold tabular-nums">{{ importe(r.porM2) }}</div>
            </div>
          }
        }
        @if (editable()) {
          <div class="ml-auto flex items-center gap-3">
            @if (sucio()) {
              <span class="text-tenue">Cambios sin guardar</span>
            }
            <button mat-flat-button [disabled]="!sucio() || ocupado()" (click)="guardar()">Guardar</button>
          </div>
        }
      </div>
    } @else {
      <p class="mt-6 text-tenue">{{ fallo() ? 'No se pudo abrir la cotización.' : 'Cargando…' }}</p>
    }
  `,
  styles: `
    .hoja td,
    .hoja th {
      padding-inline: 10px;
    }
    .apagada td:not(:first-child) {
      opacity: 0.5;
    }
    .totales th {
      font-weight: inherit;
      text-align: left;
    }
    .totales th,
    .totales td {
      padding-block: 6px;
    }
    .totales td {
      text-align: right;
    }
  `,
})
export class CotizacionPagina implements ConCambios {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly sesion = inject(Sesion);
  protected readonly puedeEditar = this.sesion.puede('cotizaciones.editar');
  protected readonly puedeAprobar = this.sesion.puede('cotizaciones.aprobar');
  protected readonly verApu = this.sesion.puede('catalogo.ver') && this.sesion.puede('precios.ver');
  readonly id = input.required<string>();

  protected readonly importe = importe;
  protected readonly obra = NOMBRE_OBRA;
  protected readonly nombreEstado = NOMBRE_ESTADO;
  protected readonly adicionales = ADICIONALES;
  protected readonly borrador = signal<Cotizacion | null>(null);
  protected readonly sucio = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly fallo = signal(false);
  protected readonly todas = signal(false);
  protected readonly distintas = signal(false);
  protected readonly cerradas = signal<string[]>([]);
  /** Lo que se apaga sigue a la vista hasta salir, para poder corregir un clic. */
  private readonly recientes = signal<ReadonlySet<string>>(new Set());

  protected readonly enBorrador = computed(() =>
    this.borrador()?.versiones.some((v) => v.estado === 'BORRADOR'),
  );
  protected readonly editable = computed(
    () => this.puedeEditar && this.borrador()?.estado === 'BORRADOR',
  );
  /** Vista inmediata. Al guardar, el servidor recalcula con el mismo motor. */
  protected readonly calculo = computed(() => {
    const c = this.borrador();
    return c && calcularCotizacion(paraCalcular(c));
  });
  protected readonly avisos = computed(() => {
    const c = this.borrador();
    return c?.estado === 'BORRADOR' ? advertencias(c, this.calculo()!) : [];
  });
  protected readonly pasos = computed(() => {
    const c = this.borrador();
    return c ? avance(c, this.calculo()!) : [];
  });
  protected readonly actual = computed(() => this.pasos().find((p) => !p.listo));
  protected readonly apagadas = computed(
    () => this.borrador()?.partidas.filter((p) => !p.incluida).length ?? 0,
  );
  protected readonly rubros = computed(() => {
    const r = this.calculo();
    return RUBROS.map((k) => ({ nombre: NOMBRE_RUBRO[k], valor: r?.porRubro[k] ?? '0.00' })).filter(
      (x) => x.valor !== '0.00',
    );
  });
  protected readonly grupos = computed(() => {
    const c = this.borrador();
    const r = this.calculo();
    if (!c || !r) return [];
    const visible = (p: PartidaCotizada) => this.todas() || p.incluida || this.recientes().has(p.id);
    const partidas = Map.groupBy(c.partidas.filter(visible), (p) => p.seccionId);
    const conHijas = new Set(c.secciones.filter((s) => partidas.has(s.id)).map((s) => s.padreId));
    const fila = (s: Cotizacion['secciones'][number]) => ({
      ...s,
      ...r.secciones[s.id]!,
      partidas: partidas.get(s.id) ?? [],
      abierta: !this.cerradas().includes(s.id),
    });
    return c.secciones
      .filter((s) => !s.padreId)
      .flatMap((s) => [s, ...c.secciones.filter((h) => h.padreId === s.id)])
      .filter((s) => partidas.has(s.id) || conHijas.has(s.id))
      .map(fila);
  });
  protected readonly idsSecciones = computed(() => this.borrador()?.secciones.map((s) => s.id) ?? []);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.cargar(id));
    });
  }

  hayCambios = () => this.sucio();

  private async cargar(id: string) {
    if (this.borrador()?.id === id) return;
    this.borrador.set(null);
    this.fallo.set(false);
    try {
      this.mostrar(await this.api.leer<Cotizacion>(`cotizaciones/${id}`));
      this.distintas.set(new Set(this.borrador()!.areas).size > 1);
      this.recientes.set(new Set());
      this.cerradas.set([]);
    } catch (e) {
      this.fallo.set(true);
      this.api.avisarError(e);
    }
  }

  private mostrar(c: Cotizacion) {
    this.borrador.set(c);
    this.sucio.set(false);
  }

  protected cambiar(cambio: Partial<Cotizacion>) {
    this.borrador.update((c) => c && { ...c, ...cambio });
    this.sucio.set(true);
  }

  protected cambiarPisos(n: number | null) {
    const { areas } = this.borrador()!;
    if (!n || !Number.isInteger(n) || n < 1 || n > 60 || n === areas.length) return;
    const ultima = areas.at(-1)!;
    this.cambiar({ areas: Array.from({ length: n }, (_, i) => areas[i] ?? ultima) });
  }
  protected cambiarArea(i: number, valor: string) {
    const area = normalizarDecimal(valor);
    const { porActividades, areas } = this.borrador()!;
    if (porActividades && !this.distintas() && (!area || !areas.length))
      return this.cambiar({ areas: area ? [area] : [] });
    this.cambiar({
      areas: this.borrador()!.areas.map((a, k) => (k === i || !this.distintas() ? area : a)),
    });
  }
  protected cambiarDistintas(si: boolean) {
    this.distintas.set(si);
    const { areas } = this.borrador()!;
    if (!si && new Set(areas).size > 1) this.cambiar({ areas: areas.map(() => areas[0]!) });
  }

  protected readonly difiereDelPlano = computed(() => {
    const c = this.borrador();
    if (c?.estado !== 'BORRADOR' || !c.plano || c.plano.pendientes.length) return false;
    const { areas } = c.plano;
    return areas.length !== c.areas.length || areas.some((a, i) => Number(a) !== Number(c.areas[i]));
  });
  /** El servidor trae áreas y cantidades. Lo escrito a mano se conserva. */
  protected async usarPlano() {
    if (!(await this.sinPendientes())) return;
    const { id, version } = this.borrador()!;
    await this.aplicar(
      () => this.api.enviar('POST', `cotizaciones/${id}/plano`, { version }),
      'Áreas y cantidades traídas del plano',
    );
  }

  protected cambiarMargenes(m: Partial<Margenes>) {
    this.cambiar({ margenes: { ...this.borrador()!.margenes!, ...m } });
  }
  protected cambiarMargen(clave: Tasa | 'descuento', valor: string) {
    this.cambiarMargenes({ [clave]: normalizarDecimal(valor) });
  }

  protected incluirSeccion(id: string, incluida: boolean) {
    this.cambiar({
      secciones: this.borrador()!.secciones.map((s) => (s.id === id ? { ...s, incluida } : s)),
    });
  }
  protected incluirPartida(p: PartidaCotizada, incluida: boolean) {
    this.recientes.update((r) => new Set(r).add(p.id));
    this.cambiarPartida(p.id, { incluida });
  }
  protected cambiarPartida(id: string, cambio: Partial<PartidaCotizada>) {
    this.cambiar({
      partidas: this.borrador()!.partidas.map((p) => (p.id === id ? { ...p, ...cambio } : p)),
    });
  }
  protected escribirMetrado(p: PartidaCotizada, actual: string, valor: string) {
    const v = normalizarDecimal(valor);
    if (v !== (p.metradoManual ?? actual)) this.cambiarPartida(p.id, { metradoManual: v });
  }
  protected escribirPrecio(p: PartidaCotizada, actual: string, valor: string) {
    const v = normalizarDecimal(valor);
    if (v !== (p.precioManual ?? actual)) this.cambiarPartida(p.id, { precioManual: v });
  }

  /** Lleva a lo primero que falta en ese paso. */
  protected irA(paso: PasoCotizacion['clave']) {
    if (paso === 'aprobar') return this.aprobar();
    const c = this.borrador()!;
    const { sinMetrado, sinPrecio, incompletas } = revisarCotizacion(paraCalcular(c), this.calculo()!);
    if (paso === 'partidas' && this.actual()?.clave === 'partidas') return this.agregar();
    const falta = paso === 'metrado' ? sinMetrado[0] : paso === 'totales' ? [...sinPrecio, ...incompletas][0] : undefined;
    if (falta) this.cerradas.set([]);
    // Espera a que se dibujen las filas que estaban contraídas.
    setTimeout(() => {
      const celda = document.querySelector<HTMLInputElement>(`[id="${paso === 'metrado' ? 'metrado' : 'precio'}-${falta}"]`);
      const destino = celda || document.getElementById(paso === 'totales' ? (c.margenes ? 't-totales' : 't-rubros') : 't-presupuesto');
      destino?.scrollIntoView({ block: 'center' });
      celda?.focus({ preventScroll: true });
      celda?.select();
    });
    return undefined;
  }

  /** Enter baja por la misma columna, como en Excel. */
  protected siguiente(e: Event, columna: string) {
    e.preventDefault();
    const celdas = [...document.querySelectorAll<HTMLInputElement>(`.hoja ${columna}`)];
    const otra = celdas[celdas.indexOf(e.target as HTMLInputElement) + 1];
    otra?.focus();
    otra?.select();
  }

  protected alternar(id: string) {
    this.cerradas.update((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }

  private error(c: Cotizacion): string | null {
    if (!Number.isInteger(c.validezDias) || c.validezDias < 1 || c.validezDias > 365)
      return 'La validez va de 1 a 365 días';
    if (c.areas.some((a) => !/^\d{1,6}(\.\d{1,2})?$/.test(a) || !Number(a)))
      return 'Revise el área: debe ser mayor que cero, con hasta 2 decimales';
    for (const p of c.partidas) {
      if (p.metradoManual !== null && !/^\d{1,9}(\.\d{1,3})?$/.test(p.metradoManual))
        return `Revise el metrado de ${p.nombre}: número positivo, hasta 3 decimales`;
      if (p.precioManual !== null && !/^\d{1,9}(\.\d{1,2})?$/.test(p.precioManual))
        return `Revise el precio de ${p.nombre}: número positivo, hasta 2 decimales`;
    }
    if (c.margenes) {
      const { descuento, descuentoModo, ...tasas } = c.margenes;
      if (Object.values(tasas).some((t) => !TASA.test(t)))
        return 'Los porcentajes van de 0 a 100, con hasta 2 decimales';
      if (!(descuentoModo === 'PORCENTAJE' ? TASA : /^\d{1,12}(\.\d{1,2})?$/).test(descuento))
        return 'Revise el descuento';
    }
    return null;
  }

  protected guardar(): Promise<boolean> {
    const c = this.borrador()!;
    const error = this.error(c);
    if (error) {
      this.api.avisar(error);
      return Promise.resolve(false);
    }
    return this.aplicar(
      () =>
        this.api.enviar<Cotizacion>('PUT', `cotizaciones/${c.id}`, {
          version: c.version,
          titulo: c.titulo,
          notas: c.notas,
          condiciones: c.condiciones,
          validezDias: c.validezDias,
          areas: c.areas,
          ...(c.margenes ? { margenes: c.margenes } : {}),
          secciones: c.secciones.map(({ id, incluida }) => ({ id, incluida })),
          partidas: c.partidas.map(({ id, incluida, nombre, metradoManual, precioManual }) => ({
            id,
            incluida,
            nombre,
            metradoManual,
            precioManual,
          })),
        }),
      'Cotización guardada',
    );
  }

  /** Ejecuta un cambio en el servidor y muestra su resultado. */
  private async aplicar(accion: () => Promise<Cotizacion>, mensaje: string): Promise<boolean> {
    if (this.ocupado()) return false;
    this.ocupado.set(true);
    try {
      this.mostrar(await accion());
      this.api.avisar(mensaje);
      return true;
    } catch (e) {
      this.api.avisarError(e);
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Las acciones del servidor parten de lo guardado. */
  private async sinPendientes(): Promise<boolean> {
    return !this.sucio() || (await this.guardar());
  }

  protected async agregar() {
    if (!(await this.sinPendientes())) return;
    const antes = this.borrador()!;
    const c = await abrirDialogo<Cotizacion>(this.dialogo, DialogoAgregar, { cotizacion: antes }, '760px');
    if (!c) return;
    this.mostrar(c);
    const n = c.partidas.length - antes.partidas.length;
    this.api.avisar(n === 1 ? 'Partida agregada' : `${n} partidas agregadas`);
  }

  protected async quitar(p: PartidaCotizada) {
    // Lo que viene del catálogo se vuelve a agregar igual; lo escrito a mano se perdería.
    const sePierde = !p.origenId || p.metradoManual !== null || p.precioManual !== null;
    if (sePierde && !confirm(`¿Quitar ${p.nombre} de esta cotización? Se pierde lo que escribió a mano.`)) return;
    if (!(await this.sinPendientes())) return;
    const { id, version } = this.borrador()!;
    await this.aplicar(
      () => this.api.enviar('DELETE', `cotizaciones/${id}/partidas/${p.id}?version=${version}`),
      'Partida quitada',
    );
  }

  protected async actualizarPrecios() {
    if (!(await this.sinPendientes())) return;
    const { id, version, margenes } = this.borrador()!;
    try {
      const cambios = await this.api.leer<Actualizacion>(`cotizaciones/${id}/actualizacion`);
      if (!cambios.partidas.length) return this.api.avisar('Los precios ya están al día con el catálogo');
      const datos = { ...cambios, conTotal: !!margenes };
      if (!(await abrirDialogo<true>(this.dialogo, DialogoActualizar, datos))) return;
      await this.aplicar(
        () => this.api.enviar('POST', `cotizaciones/${id}/actualizacion`, { version }),
        'Precios actualizados',
      );
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async descargar(tipo: 'pdf' | 'detallado' | 'excel') {
    if (!(await this.sinPendientes())) return;
    const { id, numero } = this.borrador()!;
    this.ocupado.set(true);
    try {
      const [ruta, nombre] = {
        pdf: ['pdf', `${numero}.pdf`],
        detallado: ['pdf?detalle=1', `${numero}-detallado.pdf`],
        excel: ['excel', `${numero}.xlsx`],
      }[tipo] as [string, string];
      await this.api.descargar(`cotizaciones/${id}/${ruta}`, nombre);
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.ocupado.set(false);
    }
  }

  protected async aprobar() {
    if (!(await this.sinPendientes())) return;
    const c = this.borrador()!;
    const { simuladas } = revisarCotizacion(paraCalcular(c), this.calculo()!);
    const aviso = simuladas.length
      ? `\n\nAtención: ${simuladas.length} partidas usan precios simulados, que no son cotizaciones reales de un proveedor.`
      : '';
    const total = importe(this.calculo()!.total);
    if (
      !confirm(
        `¿Aprobar ${c.numero} por S/ ${total}?\n\nQueda cerrada: no se podrá modificar ni anular. Para cambiar algo se crea una versión nueva.${aviso}`,
      )
    )
      return;
    await this.aplicar(
      () =>
        this.api.enviar('POST', `cotizaciones/${c.id}/aprobar`, {
          version: c.version,
          aceptaSimulados: simuladas.length > 0,
        }),
      'Cotización aprobada',
    );
  }

  protected async nuevaVersion() {
    try {
      const c = await this.api.enviar<Cotizacion>('POST', `cotizaciones/${this.id()}/version`);
      await this.router.navigate(['/cotizaciones', c.id]);
      this.api.avisar(`Se creó ${c.numero}. Ya puede modificarla`);
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async duplicar() {
    if (!(await this.sinPendientes())) return;
    try {
      const c = await this.api.enviar<Cotizacion>('POST', `cotizaciones/${this.id()}/duplicar`);
      await this.router.navigate(['/cotizaciones', c.id]);
      this.api.avisar(`Se creó ${c.numero}`);
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async eliminar() {
    const c = this.borrador()!;
    if (!confirm(`¿Eliminar ${c.numero}, ${c.proyecto.nombre}? No se puede deshacer.`)) return;
    this.ocupado.set(true);
    try {
      await this.api.enviar('DELETE', `cotizaciones/${c.id}?version=${c.version}`);
      this.sucio.set(false);
      await this.router.navigate(['/cotizaciones']);
      this.api.avisar(`${c.numero} eliminada`);
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.ocupado.set(false);
    }
  }

  protected async cambiarEstado() {
    const c = this.borrador()!;
    const anular = c.estado === 'BORRADOR';
    if (anular && !confirm(`¿Anular ${c.numero}? Podrá reactivarla después.`)) return;
    if (!(await this.sinPendientes())) return;
    await this.aplicar(
      () =>
        this.api.enviar('PUT', `cotizaciones/${c.id}/estado`, {
          estado: anular ? 'ANULADA' : 'BORRADOR',
          version: this.borrador()!.version,
        }),
      anular ? 'Cotización anulada' : 'Cotización reactivada',
    );
  }
}
