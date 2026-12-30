import {
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  input,
  type OnDestroy,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { MatSelectModule } from '@angular/material/select';
import {
  type Cantidad,
  CLASES_CANTIDAD,
  type Escala,
  type Medida,
  medir,
  type Punto,
  resumirCantidades,
  resumirPlano,
  type TipoMedida,
} from '@construct-cost/motor-calculo';
import { Api, Sesion } from '../nucleo/api';
import { importe, normalizarDecimal } from '../nucleo/catalogo';
import type { Cotizacion } from '../nucleo/cotizacion';
import type { Iman } from '../nucleo/iman';
import type { LecturaPlano } from '../nucleo/lectura-plano';
import { esMuro, NOMBRE_CLASE, pideAlto, pideAncho, type Plano } from '../nucleo/plano';
import type { PDFDocumentProxy } from '../nucleo/visor-pdf';

type Herramienta = 'MOVER' | 'ESCALA' | TipoMedida;
const AYUDA: Record<Herramienta, string> = {
  MOVER: 'Arrastre para desplazarse. Pulse un contorno para corregir sus puntos.',
  ESCALA: 'Pulse los dos extremos de una cota que conozca. Cuanto más larga, más exacta.',
  AREA: 'Pulse cada esquina del área techada. Para cerrar, pulse otra vez el primer punto.',
  VACIO: 'Marque lo que se resta: patio, ducto o vacío de escalera. Para cerrar, pulse el primer punto.',
  LONGITUD: 'Pulse los puntos del recorrido y termine con doble clic.',
};
const COLOR: Record<TipoMedida, string> = { AREA: '#0b7a83', VACIO: '#b3261e', LONGITUD: '#9a5b00' };
/** Límite de píxeles al dibujar una página: evita agotar la memoria con láminas A0. */
const PIXELES = 32e6;
/** Píxeles de pantalla a los que una esquina atrae el punto. */
const RADIO_IMAN = 14;
const redondo = ([x, y]: Punto): Punto => [Math.round(x * 100) / 100, Math.round(y * 100) / 100];

@Component({
  selector: 'cc-plano',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    RouterLink,
  ],
  host: { '(window:keydown)': 'tecla($event)', '(window:beforeunload)': 'sucio() && $event.preventDefault()' },
  template: `
    <a routerLink="/planos" class="inline-flex items-center gap-1 text-tenue hover:underline">
      <mat-icon aria-hidden="true">chevron_left</mat-icon>Planos
    </a>
    @if (plano(); as p) {
      <div class="mt-2 flex flex-wrap items-start gap-3">
        <div class="min-w-0 flex-1">
          <h1 class="text-2xl font-semibold tracking-tight break-words">{{ p.nombre }}</h1>
          <p class="mt-1 text-tenue">{{ p.proyecto.nombre }}, {{ p.proyecto.cliente.nombre }}</p>
        </div>
        @if (editable && esPdf()) {
          <button mat-button [disabled]="!!leyendo()" (click)="leerDeNuevo()">
            <mat-icon>auto_fix_high</mat-icon>Leer otra vez
          </button>
        }
        @if (editable) {
          <button mat-stroked-button [disabled]="!sucio() || ocupado()" (click)="guardar()">Guardar</button>
        }
      </div>

      <div class="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section class="panel overflow-hidden" aria-label="Plano">
          <div class="flex flex-wrap items-center gap-2 border-b border-linea p-2">
            @if (editable && !manual()) {
              <button mat-button [disabled]="!!leyendo()" (click)="manual.set(true)">
                <mat-icon>edit</mat-icon>Corregir a mano
              </button>
            }
            @if (editable && manual()) {
              <mat-button-toggle-group
                aria-label="Herramienta"
                hideSingleSelectionIndicator
                [value]="herramienta()"
                (change)="usar($event.value)"
              >
                <mat-button-toggle value="MOVER">Mover</mat-button-toggle>
                <mat-button-toggle value="ESCALA">Escala</mat-button-toggle>
                <mat-button-toggle value="AREA">Área</mat-button-toggle>
                <mat-button-toggle value="VACIO">Vacío</mat-button-toggle>
                <mat-button-toggle value="LONGITUD">Longitud</mat-button-toggle>
              </mat-button-toggle-group>
              @if (iman()?.vacio === false) {
                <mat-checkbox [ngModel]="conIman()" (ngModelChange)="conIman.set($event); esquina.set(null)">
                  Pegar a esquinas
                </mat-checkbox>
              }
            }
            <span class="ml-auto flex items-center">
              @if (paginas() > 1) {
                <button mat-icon-button aria-label="Página anterior" [disabled]="pagina() === 1" (click)="irA(pagina() - 1)">
                  <mat-icon>chevron_left</mat-icon>
                </button>
                <span class="tabular-nums whitespace-nowrap">Página {{ pagina() }} de {{ paginas() }}</span>
                <button
                  mat-icon-button
                  aria-label="Página siguiente"
                  [disabled]="pagina() === paginas()"
                  (click)="irA(pagina() + 1)"
                >
                  <mat-icon>chevron_right</mat-icon>
                </button>
              }
              <button mat-icon-button aria-label="Alejar" (click)="ampliar(1 / 1.3)"><mat-icon>zoom_out</mat-icon></button>
              <button mat-icon-button aria-label="Acercar" (click)="ampliar(1.3)"><mat-icon>zoom_in</mat-icon></button>
              <button mat-icon-button aria-label="Ver la página completa" (click)="ajustar()">
                <mat-icon>fit_screen</mat-icon>
              </button>
            </span>
          </div>
          @if (editable && manual()) {
            <!-- Alto fijo: si creciera al marcar un punto, el plano se movería bajo el cursor. -->
            <div class="flex h-24 items-center gap-x-1 overflow-hidden px-4 text-tenue sm:h-16">
              <span class="min-w-0 flex-1">{{ ayuda[herramienta()] }}</span>
              <button mat-button class="shrink-0" [class.invisible]="!trazo().length" (click)="deshacerPunto()">
                Quitar punto
              </button>
              <button mat-button class="shrink-0" [class.invisible]="!puedeTerminar()" (click)="terminar()">
                Terminar
              </button>
            </div>
          }
          <div
            #visor
            class="relative h-[70vh] overflow-auto bg-[#dfe5ea]"
            tabindex="0"
            aria-label="Área de dibujo"
            (wheel)="rueda($event)"
          >
            @if (problema()) {
              <p role="alert" class="p-6 text-[#8c1d18]">{{ problema() }}</p>
            } @else if (!hoja()) {
              <p class="p-6 text-[#33454f]">Abriendo el plano…</p>
            }
            <div
              class="relative mx-auto bg-white"
              [class.hidden]="!hoja()"
              [style.width.px]="(hoja()?.w ?? 0) * zoom()"
              [style.height.px]="(hoja()?.h ?? 0) * zoom()"
            >
              <div #lienzo class="lienzo absolute inset-0"></div>
              @if (hoja(); as h) {
                <svg
                  #dibujo
                  class="absolute inset-0 h-full w-full touch-none select-none"
                  [class.cursor-crosshair]="herramienta() !== 'MOVER'"
                  [class.cursor-grab]="herramienta() === 'MOVER'"
                  [attr.viewBox]="'0 0 ' + h.w + ' ' + h.h"
                  (pointerdown)="pulsar($event)"
                  (pointermove)="mover($event)"
                  (pointerup)="soltar()"
                  (pointercancel)="soltar()"
                  (pointerleave)="esquina.set(null)"
                  (dblclick)="terminar()"
                >
                  @for (m of deLaPagina(); track m.id) {
                    <g [attr.data-medida]="m.id">
                      @if (m.tipo === 'LONGITUD') {
                        <polyline
                          [attr.points]="m.puntos.join(' ')"
                          fill="none"
                          [attr.stroke]="color[m.tipo]"
                          [attr.stroke-width]="m.id === elegida() ? 5 : 3"
                          vector-effect="non-scaling-stroke"
                        />
                      } @else {
                        <polygon
                          [attr.points]="m.puntos.join(' ')"
                          [attr.fill]="color[m.tipo]"
                          [attr.fill-opacity]="m.id === elegida() ? 0.35 : 0.2"
                          [attr.stroke]="color[m.tipo]"
                          stroke-width="2"
                          vector-effect="non-scaling-stroke"
                        />
                      }
                      <text
                        [attr.x]="m.centro[0]"
                        [attr.y]="m.centro[1]"
                        text-anchor="middle"
                        class="etiqueta"
                        [attr.font-size]="13 / zoom()"
                        [attr.stroke-width]="4 / zoom()"
                      >
                        {{ m.nombre }}{{ m.valor === null ? '' : ', ' + importe(m.valor) + ' ' + m.unidad }}
                      </text>
                      @if (editable && m.id === elegida() && herramienta() === 'MOVER') {
                        @for (q of m.puntos; track $index) {
                          <circle
                            class="cursor-move"
                            [attr.data-punto]="$index"
                            [attr.cx]="q[0]"
                            [attr.cy]="q[1]"
                            [attr.r]="6 / zoom()"
                            fill="#fff"
                            [attr.stroke]="color[m.tipo]"
                            stroke-width="2"
                            vector-effect="non-scaling-stroke"
                          />
                        }
                      }
                    </g>
                  }
                  @for (g of marcas(); track $index) {
                    <g class="pointer-events-none" [attr.opacity]="g.activa ? 1 : 0.75">
                      <circle
                        [attr.cx]="g.punto[0]"
                        [attr.cy]="g.punto[1]"
                        [attr.r]="(g.activa ? 9 : 5) / zoom()"
                        [attr.fill]="g.confirmada ? '#1b6e3c' : '#b25e00'"
                        stroke="#fff"
                        stroke-width="1.5"
                        vector-effect="non-scaling-stroke"
                      />
                    </g>
                  }
                  @if (escala() ?? sugerida(); as e) {
                    <line
                      [attr.x1]="e.a[0]"
                      [attr.y1]="e.a[1]"
                      [attr.x2]="e.b[0]"
                      [attr.y2]="e.b[1]"
                      stroke="#5b2a86"
                      stroke-width="3"
                      stroke-dasharray="8 5"
                      vector-effect="non-scaling-stroke"
                    />
                  }
                  @if (esquina(); as q) {
                    <rect
                      data-esquina
                      [attr.x]="q[0] - 7 / zoom()"
                      [attr.y]="q[1] - 7 / zoom()"
                      [attr.width]="14 / zoom()"
                      [attr.height]="14 / zoom()"
                      fill="none"
                      stroke="#d1007a"
                      stroke-width="2.5"
                      vector-effect="non-scaling-stroke"
                    />
                  }
                  @if (trazo().length) {
                    <polyline
                      [attr.points]="guia().join(' ')"
                      fill="none"
                      stroke="#5b2a86"
                      stroke-width="2"
                      vector-effect="non-scaling-stroke"
                    />
                    @for (q of trazo(); track $index) {
                      <circle [attr.cx]="q[0]" [attr.cy]="q[1]" [attr.r]="($index ? 3.5 : 6) / zoom()" fill="#5b2a86" />
                    }
                  }
                </svg>
              }
            </div>
          </div>
        </section>

        <aside class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          @if (leyendo()) {
            <section class="panel p-4" role="status">
              <h2 class="font-semibold">Leyendo el plano…</h2>
              <p class="mt-1 text-tenue">Página {{ leyendo() }} de {{ paginas() }}</p>
            </section>
          } @else if (lectura(); as l) {
            <section class="panel p-4" role="status">
              @if (l.medidas.length) {
                <h2 class="font-semibold">Leído del plano</h2>
                <p class="mt-1 text-tenue">
                  Antes de cotizar, confirme que el contorno sigue la planta y que la línea morada mide lo que dice su
                  cota.
                </p>
              } @else {
                <h2 class="font-semibold">No se pudo leer solo</h2>
              }
              @for (a of l.avisos; track a) {
                <p class="mt-2 text-aviso">{{ a }}</p>
              }
            </section>
          }
          <section class="panel p-4">
            <h2 class="font-semibold">1. Escala{{ paginas() > 1 ? ' de la página ' + pagina() : '' }}</h2>
            @if (nuevaEscala()) {
              <form class="mt-3" (ngSubmit)="fijarEscala()">
                <mat-form-field subscriptSizing="dynamic">
                  <mat-label>Medida real entre los dos puntos</mat-label>
                  <input
                    #metrosEntrada
                    matInput
                    name="metros"
                    inputmode="decimal"
                    autocomplete="off"
                    class="text-right"
                    [ngModel]="metros()"
                    (ngModelChange)="metros.set($event)"
                  />
                  <span matTextSuffix>&nbsp;m</span>
                </mat-form-field>
                <div class="mt-2 flex justify-end gap-2">
                  <button mat-button type="button" (click)="usar('ESCALA')">Marcar otra vez</button>
                  <button mat-flat-button [disabled]="!metrosValidos()">Fijar escala</button>
                </div>
              </form>
            } @else if (escala()) {
              <p class="mt-1 text-tenue">La línea morada mide {{ escala()!.metros }} m.</p>
              <p class="mt-1 text-tenue">Compruébela midiendo otra cota con <em>Longitud</em>.</p>
            } @else if (sugerida(); as e) {
              <p class="mt-1 text-tenue">Según el rótulo, la línea morada mide {{ e.metros }} m. ¿Coincide con su cota?</p>
              <div class="mt-2 flex flex-wrap gap-2">
                <button mat-flat-button (click)="aceptarEscala(e)">Sí, coincide</button>
                <button mat-button (click)="marcarAMano()">No, marcar una cota</button>
              </div>
            } @else if (editable) {
              <p class="mt-1 text-tenue">Marque en el plano una cota conocida, por ejemplo el frente del lote.</p>
              @if (escalas().length) {
                <button mat-button class="mt-1" (click)="copiarEscala()">
                  Usar la escala de la página {{ escalas()[0]!.pagina }}
                </button>
              }
            } @else {
              <p class="mt-1 text-tenue">Sin escala.</p>
            }
          </section>

          <section class="panel p-4">
            <h2 class="font-semibold">2. Contornos y medidas</h2>
            @for (m of lista(); track m.id) {
              <div class="mt-3 rounded-lg border p-3" [class]="m.id === elegida() ? 'border-acento' : 'border-linea'">
                <div class="flex items-center gap-2">
                  <span class="size-3 shrink-0 rounded-sm" [style.background]="color[m.tipo]" aria-hidden="true"></span>
                  <input
                    class="celda min-w-0 flex-1"
                    maxlength="80"
                    aria-label="Nombre de la medida"
                    [disabled]="!editable"
                    [ngModel]="m.nombre"
                    (focus)="elegir(m)"
                    (ngModelChange)="cambiarMedida(m.id, { nombre: $event })"
                  />
                  <span class="whitespace-nowrap font-medium tabular-nums">
                    @if (m.valor === null) {
                      <span class="text-aviso">sin medida</span>
                    } @else {
                      {{ m.tipo === 'VACIO' ? '−' : '' }}{{ importe(m.valor) }} {{ m.unidad }}
                    }
                  </span>
                </div>
                <div class="mt-2 flex items-center gap-2">
                  @if (m.tipo === 'LONGITUD') {
                    <span class="flex-1 text-tenue">Longitud, no cuenta como área</span>
                  } @else {
                    <mat-form-field class="flex-1" subscriptSizing="dynamic">
                      <mat-label>{{ m.tipo === 'VACIO' ? 'Se resta en' : 'Pisos' }}</mat-label>
                      <mat-select
                        multiple
                        [disabled]="!editable"
                        [ngModel]="m.pisos"
                        (ngModelChange)="cambiarMedida(m.id, { pisos: $event })"
                      >
                        @for (n of opcionesPiso(); track n) {
                          <mat-option [value]="n">Piso {{ n }}</mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                  }
                  @if (editable) {
                    <button mat-icon-button [attr.aria-label]="'Quitar ' + m.nombre" (click)="quitar(m.id)">
                      <mat-icon>delete</mat-icon>
                    </button>
                  }
                </div>
              </div>
            } @empty {
              <p class="mt-1 text-tenue">
                Marque con <em>Área</em> el contorno techado de cada piso. Si varios pisos son iguales, dibuje uno y
                asígnele todos.
              </p>
            }
          </section>

          <section class="panel p-4">
            <h2 class="font-semibold">3. Cantidades</h2>
            @if (cantidades().length) {
              <p class="mt-1 text-tenue">
                {{ confirmadas() }} de {{ cantidades().length }} confirmadas. Los puntos del dibujo muestran dónde está
                cada una.
              </p>
              @for (x of resumenCantidades().pendientes; track x) {
                <p class="mt-2 text-aviso">{{ x }}</p>
              }
              <button mat-button class="mt-1" (click)="verCantidades()">Revisar cantidades</button>
            } @else {
              <p class="mt-1 text-tenue">Sin cantidades: el presupuesto se estima solo por área.</p>
            }
          </section>

          <section class="panel p-4">
            <h2 class="font-semibold">4. Áreas por piso</h2>
            @if (resumen().areas.length) {
              <dl class="mt-2">
                @for (a of resumen().areas; track $index) {
                  <div class="flex justify-between py-1">
                    <dt>Piso {{ $index + 1 }}</dt>
                    <dd class="tabular-nums">{{ importe(a) }} m²</dd>
                  </div>
                }
                <div class="flex justify-between border-t border-linea pt-2 font-semibold">
                  <dt>Total</dt>
                  <dd class="tabular-nums">{{ importe(total()) }} m²</dd>
                </div>
              </dl>
            }
            @for (x of resumen().pendientes; track x) {
              <p class="mt-2 text-aviso">{{ x }}</p>
            }
            @if (editable) {
              <button
                mat-flat-button
                class="mt-4 w-full"
                [disabled]="!!resumen().pendientes.length || ocupado()"
                (click)="cotizar(true)"
              >
                Cotizar por actividades
              </button>
              <button
                mat-stroked-button
                class="mt-2 w-full"
                [disabled]="!!resumen().pendientes.length || ocupado()"
                (click)="cotizar(false)"
              >
                Cotizar vivienda completa
              </button>
            }
            @if (p.cotizaciones.length) {
              <p class="mt-3 text-tenue">
                Ya usado en
                @for (c of p.cotizaciones; track c.id) {
                  <a class="mr-2 text-acento hover:underline" [routerLink]="['/cotizaciones', c.id]">{{ c.numero }}</a>
                }
              </p>
            }
          </section>
        </aside>
      </div>

      @if (contornos().length) {
        <section #tablaCantidades class="panel mt-4 scroll-mt-4" aria-label="Cantidades">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <div class="min-w-60 flex-1">
              <h2 class="font-semibold">Cantidades por piso</h2>
              <p class="text-tenue">
                Marque las que estén bien y corrija las demás. Lo que no aparezca aquí se estima por área.
              </p>
            </div>
            <label class="flex items-center gap-2">
              Altura de piso a techo
              <input
                class="celda w-20 text-right"
                inputmode="decimal"
                placeholder="m"
                [disabled]="!editable"
                [ngModel]="altura()"
                (ngModelChange)="cambiarAltura($event)"
              />
              m
            </label>
            @if (editable && esPdf()) {
              <button mat-button [disabled]="ocupado() || !!leyendo()" (click)="releerCantidades()">
                <mat-icon>auto_fix_high</mat-icon>Leer del plano
              </button>
            }
            @if (editable) {
              <button mat-button (click)="agregarCantidad()"><mat-icon>add</mat-icon>Agregar</button>
            }
          </div>
          <div class="overflow-x-auto">
            <table class="tabla">
              <thead>
                <tr>
                  <th>Confirmada</th>
                  <th>Elemento</th>
                  <th>Código</th>
                  <th class="text-right">Por piso</th>
                  <th class="text-right">Ancho (m)</th>
                  <th class="text-right">Alto (m)</th>
                  <th>Planta</th>
                  <th class="text-right">Total</th>
                  <th><span class="sr-only">Quitar</span></th>
                </tr>
              </thead>
              <tbody>
                @for (c of filas(); track c.id) {
                  <tr [class.fila-activa]="c.id === resaltada()" (focusin)="resaltar(c)" (click)="resaltar(c)">
                    <td>
                      <mat-checkbox
                        [aria-label]="'Confirmar ' + c.titulo"
                        [disabled]="!editable"
                        [ngModel]="c.confirmada"
                        (ngModelChange)="cambiarCantidad(c.id, { confirmada: $event })"
                      />
                    </td>
                    <td>
                      <select
                        class="celda w-full min-w-44"
                        [attr.aria-label]="'Elemento ' + c.titulo"
                        [disabled]="!editable"
                        [ngModel]="c.clase"
                        (ngModelChange)="cambiarCantidad(c.id, { clase: $event })"
                      >
                        @for (k of clases; track k) {
                          <option [value]="k">{{ nombreClase[k] }}</option>
                        }
                      </select>
                    </td>
                    <td>
                      <input
                        class="celda w-20"
                        maxlength="20"
                        [attr.aria-label]="'Código de ' + c.titulo"
                        [disabled]="!editable"
                        [ngModel]="c.codigo"
                        (ngModelChange)="cambiarCantidad(c.id, { codigo: $event })"
                      />
                    </td>
                    <td class="text-right whitespace-nowrap">
                      <input
                        class="celda w-20 text-right"
                        inputmode="decimal"
                        [attr.aria-label]="'Cantidad por piso de ' + c.titulo"
                        [disabled]="!editable"
                        [ngModel]="c.cantidad"
                        (ngModelChange)="cambiarCantidad(c.id, { cantidad: decimal($event) })"
                      />
                      <span class="inline-block w-7 text-left text-tenue">{{ c.unidad }}</span>
                    </td>
                    @for (k of lados; track k) {
                      <td class="text-right">
                        @if (k === 'ancho' ? pideAncho(c.clase) : pideAlto(c.clase)) {
                          <input
                            class="celda w-20 text-right"
                            inputmode="decimal"
                            [class.border-aviso!]="c.confirmada && !c[k] && c.clase !== 'PUERTA'"
                            [attr.aria-label]="(k === 'ancho' ? 'Ancho de ' : 'Alto de ') + c.titulo"
                            [title]="c.clase === 'COLUMNA' ? 'Lado de la columna' : ''"
                            [disabled]="!editable"
                            [ngModel]="c[k]"
                            (ngModelChange)="cambiarLado(c.id, k, $event)"
                          />
                        }
                      </td>
                    }
                    <td>
                      @if (contornos().length > 1) {
                        <select
                          class="celda"
                          [attr.aria-label]="'Planta de ' + c.titulo"
                          [disabled]="!editable"
                          [ngModel]="c.medidaId"
                          (ngModelChange)="cambiarCantidad(c.id, { medidaId: $event })"
                        >
                          @for (m of contornos(); track m.id) {
                            <option [value]="m.id">{{ m.nombre }}</option>
                          }
                        </select>
                      } @else {
                        {{ c.planta }}
                      }
                    </td>
                    <td class="text-right whitespace-nowrap tabular-nums">{{ c.unidad === 'm' ? importe(c.total.toFixed(2)) : +c.total.toFixed(2) }} {{ c.unidad }}</td>
                    <td>
                      @if (editable) {
                        <button mat-icon-button [attr.aria-label]="'Quitar ' + c.titulo" (click)="quitarCantidad(c.id)">
                          <mat-icon>delete</mat-icon>
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="9" class="text-tenue">
                      No hay cantidades. {{ esPdf() ? 'Léalas del plano o agréguelas a mano.' : 'Agréguelas a mano.' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="p-4 text-tenue">
            «Por piso» es lo que hay en una planta; «Total» lo multiplica por los pisos de su contorno. En los muros es
            el largo sin puertas ni mamparas. En las columnas, ancho y alto son los dos lados.
          </p>
        </section>
      }
    }
  `,
  styles: `
    .fila-activa {
      background: color-mix(in srgb, currentColor 7%, transparent);
    }
    .lienzo ::ng-deep > * {
      display: block;
      width: 100%;
      height: 100%;
      max-width: none;
    }
    .etiqueta {
      fill: #12232e;
      stroke: #fff;
      paint-order: stroke;
      font-weight: 600;
      pointer-events: none;
    }
  `,
})
export class PlanoPagina implements OnDestroy {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  protected readonly editable = inject(Sesion).puede('cotizaciones.editar');
  protected readonly ayuda = AYUDA;
  protected readonly color = COLOR;
  protected readonly importe = importe;
  protected readonly clases = CLASES_CANTIDAD;
  protected readonly nombreClase = NOMBRE_CLASE;
  protected readonly pideAncho = pideAncho;
  protected readonly pideAlto = pideAlto;
  protected readonly decimal = normalizarDecimal;
  protected readonly lados = ['ancho', 'alto'] as const;

  protected readonly plano = signal<Plano | null>(null);
  protected readonly escalas = signal<readonly Escala[]>([]);
  protected readonly medidas = signal<readonly Medida[]>([]);
  protected readonly cantidades = signal<readonly Cantidad[]>([]);
  protected readonly altura = signal('');
  protected readonly resaltada = signal('');
  protected readonly sucio = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly problema = signal('');

  protected readonly paginas = signal(1);
  protected readonly pagina = signal(1);
  /** Tamaño de la página en sus propias unidades. */
  protected readonly hoja = signal<{ w: number; h: number } | null>(null);
  protected readonly zoom = signal(1);
  protected readonly herramienta = signal<Herramienta>('MOVER');
  protected readonly trazo = signal<readonly Punto[]>([]);
  private readonly cursor = signal<Punto | null>(null);
  protected readonly iman = signal<Iman | null>(null);
  protected readonly conIman = signal(true);
  /** Esquina del dibujo a la que irá el punto. */
  protected readonly esquina = signal<Punto | null>(null);
  protected readonly nuevaEscala = signal<{ a: Punto; b: Punto } | null>(null);
  protected readonly metros = signal('');
  protected readonly elegida = signal('');
  /** Página que se está leyendo; 0 si ninguna. */
  protected readonly leyendo = signal(0);
  protected readonly lectura = signal<LecturaPlano | null>(null);
  protected readonly manual = signal(false);
  protected readonly esPdf = signal(false);

  private readonly visor = viewChild<ElementRef<HTMLElement>>('visor');
  private readonly tablaCantidades = viewChild<ElementRef<HTMLElement>>('tablaCantidades');
  private readonly lienzo = viewChild<ElementRef<HTMLElement>>('lienzo');
  private readonly dibujo = viewChild<ElementRef<SVGSVGElement>>('dibujo');
  private readonly metrosEntrada = viewChild<ElementRef<HTMLInputElement>>('metrosEntrada');

  private pdf?: PDFDocumentProxy;
  private imagen?: HTMLImageElement;
  private turno = 0;
  private espera?: ReturnType<typeof setTimeout>;
  private arrastre?: { x: number; y: number; punto?: { id: string; i: number } };

  protected readonly escala = computed(
    () => this.nuevaEscala() ?? this.escalaDe(this.pagina()) ?? null,
  ) as () => Escala | null;
  protected readonly sugerida = computed(() =>
    this.escala() ? null : (this.lectura()?.sugeridas.find((e) => e.pagina === this.pagina()) ?? null),
  );
  protected readonly lista = computed(() =>
    this.medidas().map((m) => {
      const n = m.puntos.length;
      const centro = m.puntos.reduce<Punto>(([x, y], p) => [x + p[0] / n, y + p[1] / n], [0, 0]);
      return {
        ...m,
        centro,
        valor: medir(m, this.escalaDe(m.pagina))?.toFixed(2) ?? null,
        unidad: m.tipo === 'LONGITUD' ? 'm' : 'm²',
      };
    }),
  );
  protected readonly deLaPagina = computed(() => this.lista().filter((m) => m.pagina === this.pagina()));
  protected readonly resumen = computed(() => resumirPlano(this.medidas(), this.escalas()));
  protected readonly total = computed(() =>
    this.resumen().areas.reduce((t, a) => t + Number(a), 0).toFixed(2),
  );
  protected readonly contornos = computed(() => this.medidas().filter((m) => m.tipo === 'AREA'));
  protected readonly filas = computed(() =>
    this.cantidades().map((c) => {
      const m = this.contornos().find((x) => x.id === c.medidaId);
      return {
        ...c,
        titulo: `${NOMBRE_CLASE[c.clase].toLowerCase()} ${c.codigo}`.trim(),
        unidad: esMuro(c.clase) ? 'm' : 'und',
        planta: m?.nombre ?? '',
        total: (Number(c.cantidad) || 0) * (m?.pisos.length ?? 0),
      };
    }),
  );
  protected readonly confirmadas = computed(() => this.cantidades().filter((c) => c.confirmada).length);
  protected readonly resumenCantidades = computed(() =>
    // Mientras se escribe, un número a medias no debe detener el cálculo.
    this.resumen().pendientes.length || this.problemaCantidades()
      ? { metrados: {}, pendientes: [] }
      : resumirCantidades(this.cantidades(), this.medidas(), this.resumen().areas, this.altura() || null),
  );
  protected readonly marcas = computed(() => {
    const visibles = new Set(this.contornos().filter((m) => m.pagina === this.pagina()).map((m) => m.id));
    return this.herramienta() !== 'MOVER'
      ? []
      : this.cantidades()
          .filter((c) => visibles.has(c.medidaId))
          .flatMap((c) =>
            c.lugares.map((punto) => ({ punto, confirmada: c.confirmada, activa: c.id === this.resaltada() })),
          );
  });
  protected readonly opcionesPiso = computed(() =>
    Array.from({ length: Math.min(60, Math.max(8, this.ultimoPiso() + 3)) }, (_, i) => i + 1),
  );
  protected readonly guia = computed(() => [...this.trazo(), ...(this.cursor() ? [this.cursor()!] : [])]);
  protected readonly puedeTerminar = computed(
    () => this.trazo().length >= (this.herramienta() === 'LONGITUD' ? 2 : 3),
  );
  protected readonly metrosValidos = computed(() => {
    const m = normalizarDecimal(this.metros());
    return /^\d{1,5}(\.\d{1,3})?$/.test(m) && Number(m) > 0;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.cargar(id));
    });
    // Al cambiar de página o de acercamiento se vuelve a dibujar nítido.
    effect(() => {
      this.pagina();
      this.zoom();
      if (!this.hoja()) return;
      clearTimeout(this.espera);
      this.espera = setTimeout(() => void this.pintar(), 120);
    });
    effect(() => {
      if (this.nuevaEscala()) this.metrosEntrada()?.nativeElement.focus();
    });
  }

  ngOnDestroy() {
    clearTimeout(this.espera);
    this.turno++;
    void this.pdf?.loadingTask.destroy();
    if (this.imagen) URL.revokeObjectURL(this.imagen.src);
  }

  hayCambios = () => this.sucio();

  private escalaDe(pagina: number) {
    return this.escalas().find((e) => e.pagina === pagina);
  }
  private ultimoPiso() {
    return Math.max(0, ...this.medidas().flatMap((m) => (m.tipo === 'AREA' ? m.pisos : [])));
  }

  private mostrar(p: Plano) {
    this.plano.set(p);
    this.escalas.set(p.escalas);
    this.medidas.set(p.medidas);
    this.cantidades.set(p.cantidades);
    this.altura.set(p.alturaMuros ?? '');
    this.sucio.set(false);
  }

  private async cargar(id: string) {
    try {
      const p = await this.api.leer<Plano>(`planos/${id}`);
      this.mostrar(p);
      const archivo = await this.api.leerArchivo(`planos/${id}/archivo`);
      if (p.tipo === 'application/pdf') {
        const { abrirPdf } = await import('../nucleo/visor-pdf');
        this.pdf = await abrirPdf(await archivo.arrayBuffer());
        this.paginas.set(this.pdf.numPages);
        this.esPdf.set(true);
      } else {
        const imagen = new Image();
        imagen.alt = '';
        imagen.draggable = false;
        imagen.src = URL.createObjectURL(archivo);
        await imagen.decode();
        this.imagen = imagen;
      }
      await this.irA(p.medidas[0]?.pagina ?? 1);
      if (!this.editable || p.medidas.length || p.escalas.length) return;
      if (this.pdf) await this.leer();
      else this.marcarAMano();
    } catch (e) {
      if ((e as Error).name === 'PasswordException')
        return this.problema.set('El PDF tiene clave. Guárdelo sin clave y vuelva a cargarlo.');
      if (this.plano() && !(e as { status?: number }).status)
        return this.problema.set('No se pudo abrir el archivo. Puede estar dañado: expórtelo otra vez y vuelva a cargarlo.');
      this.api.avisarError(e);
    }
  }

  protected aceptarEscala(e: Escala) {
    this.guardarEscala(e);
  }
  protected marcarAMano() {
    this.manual.set(true);
    this.usar('ESCALA');
  }
  protected leerDeNuevo() {
    if (this.medidas().length && !confirm('Se reemplazarán la escala, los contornos y las cantidades. ¿Continuar?')) return;
    void this.leer();
  }
  /** Propone escala y contornos. Nada se guarda hasta que la persona lo confirma. */
  private async leer() {
    this.usar('MOVER');
    this.lectura.set(null);
    this.leyendo.set(1);
    const pdf = this.pdf!;
    let l: LecturaPlano;
    try {
      l = await (await import('../nucleo/visor-pdf')).leerPlano(pdf, (n) => this.leyendo.set(n));
    } catch {
      l = { escalas: [], sugeridas: [], medidas: [], avisos: ['No se pudo leer este plano. Márquelo a mano.'] };
    }
    this.leyendo.set(0);
    this.lectura.set(l);
    if (!l.medidas.length) return this.marcarAMano();
    this.manual.set(false);
    this.escalas.set(l.escalas);
    this.cambiarMedidas(l.medidas);
    await this.leerCantidades([...l.escalas, ...l.sugeridas]);
    if (l.medidas[0]!.pagina !== this.pagina()) await this.irA(l.medidas[0]!.pagina);
  }

  private async leerCantidades(escalas: readonly Escala[]) {
    try {
      const { leerCantidadesDe } = await import('../nucleo/visor-pdf');
      const { cantidades, avisos } = await leerCantidadesDe(this.pdf!, this.medidas(), escalas);
      this.cantidades.set(cantidades);
      this.sucio.set(true);
      if (avisos.length) this.lectura.update((l) => l && { ...l, avisos: [...l.avisos, ...avisos] });
      return avisos[0] ?? (cantidades.length ? '' : 'No se reconocieron elementos en este plano. Agréguelos a mano');
    } catch {
      return 'No se pudieron leer las cantidades. Agréguelas a mano';
    }
  }
  protected async releerCantidades() {
    if (this.cantidades().length && !confirm('Se reemplazarán las cantidades actuales por las que se lean del plano. ¿Continuar?'))
      return;
    if (!this.escalas().length) return this.api.avisar('Fije primero la escala');
    this.ocupado.set(true);
    const aviso = await this.leerCantidades(this.escalas());
    this.ocupado.set(false);
    if (aviso) this.api.avisar(aviso);
  }

  protected verCantidades() {
    this.tablaCantidades()?.nativeElement.scrollIntoView({ behavior: 'smooth' });
  }
  protected resaltar(c: Cantidad) {
    this.resaltada.set(c.id);
  }
  protected agregarCantidad() {
    const nueva: Cantidad = {
      id: crypto.randomUUID(),
      medidaId: this.contornos()[0]!.id,
      clase: 'PUERTA',
      codigo: '',
      cantidad: '1',
      ancho: null,
      alto: null,
      confirmada: true,
      lugares: [],
    };
    this.cantidades.update((l) => [...l, nueva]);
    this.resaltada.set(nueva.id);
    this.sucio.set(true);
  }
  protected cambiarCantidad(id: string, cambio: Partial<Cantidad>) {
    this.cantidades.update((l) => l.map((c) => (c.id === id ? { ...c, ...cambio } : c)));
    this.sucio.set(true);
  }
  protected cambiarLado(id: string, lado: 'ancho' | 'alto', valor: string) {
    this.cambiarCantidad(id, { [lado]: normalizarDecimal(valor) || null });
  }
  protected quitarCantidad(id: string) {
    this.cantidades.update((l) => l.filter((c) => c.id !== id));
    this.sucio.set(true);
  }
  protected cambiarAltura(valor: string) {
    this.altura.set(normalizarDecimal(valor));
    this.sucio.set(true);
  }
  private problemaCantidades(): string {
    const bien = (v: string | null, enteros: number) =>
      !v || new RegExp(`^\\d{1,${enteros}}(\\.\\d{1,2})?$`).test(v);
    if (!bien(this.altura(), 2) || Number(this.altura() || 1) === 0) return 'Revise la altura de piso a techo';
    const c = this.cantidades().find((x) => !x.cantidad || !bien(x.cantidad, 5) || !bien(x.ancho, 3) || !bien(x.alto, 3));
    return c ? `Revise los números de ${NOMBRE_CLASE[c.clase].toLowerCase()} ${c.codigo}`.trim() : '';
  }

  protected async irA(pagina: number) {
    this.cancelar();
    if (this.pdf) {
      const { width: w, height: h } = (await this.pdf.getPage(pagina)).getViewport({ scale: 1 });
      this.hoja.set({ w, h });
    } else this.hoja.set({ w: this.imagen!.naturalWidth, h: this.imagen!.naturalHeight });
    this.pagina.set(pagina);
    this.ajustar();
    void this.buscarLineas(pagina);
  }

  private async buscarLineas(pagina: number) {
    this.iman.set(null);
    if (!this.pdf || !this.editable) return;
    try {
      const iman = await (await import('../nucleo/visor-pdf')).imanDe(this.pdf, pagina);
      if (pagina === this.pagina()) this.iman.set(iman);
    } catch {
      // Sin imán se puede marcar igual, a pulso.
    }
  }

  private async pintar() {
    const lienzo = this.lienzo()!.nativeElement;
    if (this.imagen) {
      if (!lienzo.firstChild) lienzo.append(this.imagen);
      return;
    }
    const turno = ++this.turno;
    const { w, h } = this.hoja()!;
    const hoja = await this.pdf!.getPage(this.pagina());
    const scale = Math.min(this.zoom() * devicePixelRatio, Math.sqrt(PIXELES / (w * h)));
    const viewport = hoja.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    try {
      await hoja.render({ canvas, viewport }).promise;
      if (turno === this.turno) lienzo.replaceChildren(canvas);
    } catch {
      if (turno === this.turno) this.problema.set('No se pudo dibujar esta página del plano.');
    }
  }

  protected ajustar() {
    const v = this.visor()?.nativeElement;
    const h = this.hoja();
    if (v && h) this.zoom.set(Math.min((v.clientWidth - 16) / h.w, (v.clientHeight - 16) / h.h));
  }

  /** Acerca manteniendo quieto el punto indicado, o el centro de la vista. */
  protected ampliar(veces: number, x?: number, y?: number) {
    const v = this.visor()!.nativeElement;
    const h = this.hoja();
    if (!h) return;
    const minimo = Math.min(v.clientWidth / h.w, v.clientHeight / h.h) / 2;
    const nuevo = Math.min(Math.max(this.zoom() * veces, minimo), minimo * 60);
    const razon = nuevo / this.zoom();
    const [px, py] = [x ?? v.clientWidth / 2, y ?? v.clientHeight / 2];
    const [izq, arr] = [(v.scrollLeft + px) * razon - px, (v.scrollTop + py) * razon - py];
    this.zoom.set(nuevo);
    requestAnimationFrame(() => v.scrollTo(izq, arr));
  }
  protected rueda(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const caja = this.visor()!.nativeElement.getBoundingClientRect();
    this.ampliar(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - caja.left, e.clientY - caja.top);
  }

  protected usar(h: Herramienta) {
    this.cancelar();
    this.herramienta.set(h);
  }
  private cancelar() {
    this.esquina.set(null);
    this.trazo.set([]);
    this.cursor.set(null);
    this.nuevaEscala.set(null);
    this.metros.set('');
  }

  private punto(e: PointerEvent): Punto {
    const caja = this.dibujo()!.nativeElement.getBoundingClientRect();
    const { w, h } = this.hoja()!;
    const x = Math.min(Math.max((e.clientX - caja.left) / this.zoom(), 0), w);
    const y = Math.min(Math.max((e.clientY - caja.top) / this.zoom(), 0), h);
    // Con Mayús la línea sale horizontal o vertical.
    const previo = this.trazo().at(-1);
    if (!e.shiftKey || !previo) {
      const esquina = (this.conIman() && this.iman()?.buscar([x, y], RADIO_IMAN / this.zoom())) || null;
      this.esquina.set(esquina);
      return redondo(esquina ?? [x, y]);
    }
    this.esquina.set(null);
    return redondo(Math.abs(x - previo[0]) > Math.abs(y - previo[1]) ? [x, previo[1]] : [previo[0], y]);
  }
  private cerca(a: Punto, b: Punto, pixeles: number) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]) * this.zoom() <= pixeles;
  }

  protected pulsar(e: PointerEvent) {
    if (e.button) return;
    const h = this.herramienta();
    if (h === 'MOVER') {
      const blanco = e.target as Element;
      const id = blanco.closest('[data-medida]')?.getAttribute('data-medida') ?? '';
      const i = blanco.getAttribute('data-punto');
      this.arrastre = { x: e.clientX, y: e.clientY, ...(i ? { punto: { id, i: Number(i) } } : {}) };
      this.dibujo()!.nativeElement.setPointerCapture(e.pointerId);
      if (id) this.elegida.set(id);
      return;
    }
    if (h === 'ESCALA' && this.nuevaEscala()) this.cancelar();
    const p = this.punto(e);
    const trazo = this.trazo();
    if (h !== 'ESCALA' && h !== 'LONGITUD' && trazo.length >= 3 && this.cerca(p, trazo[0]!, 10)) return this.terminar();
    if (trazo.length && this.cerca(p, trazo.at(-1)!, 3)) return;
    this.trazo.set([...trazo, p]);
    if (h === 'ESCALA' && trazo.length === 1) {
      this.nuevaEscala.set({ a: trazo[0]!, b: p });
      this.trazo.set([]);
    }
  }
  protected mover(e: PointerEvent) {
    const a = this.arrastre;
    if (a?.punto) {
      const { id, i } = a.punto;
      const p = this.punto(e);
      const m = this.medidas().find((x) => x.id === id)!;
      return this.cambiarMedida(id, { puntos: m.puntos.map((q, k) => (k === i ? p : q)) });
    }
    if (a) {
      this.visor()!.nativeElement.scrollBy(a.x - e.clientX, a.y - e.clientY);
      this.arrastre = { x: e.clientX, y: e.clientY };
    } else if (this.herramienta() !== 'MOVER') {
      const p = this.punto(e);
      if (this.trazo().length) this.cursor.set(p);
    }
  }
  protected soltar() {
    if (this.arrastre?.punto) this.esquina.set(null);
    this.arrastre = undefined;
  }

  protected deshacerPunto() {
    this.trazo.update((t) => t.slice(0, -1));
    this.cursor.set(null);
  }
  protected tecla(e: KeyboardEvent) {
    if (!this.trazo().length || (e.target as Element).closest?.('input, textarea, [role=listbox]')) return;
    if (e.key === 'Escape') this.cancelar();
    else if (e.key === 'Backspace') this.deshacerPunto();
    else if (e.key === 'Enter' && !(e.target as Element).closest?.('button')) this.terminar();
    else return;
    e.preventDefault();
  }

  protected terminar() {
    const tipo = this.herramienta();
    if (tipo === 'MOVER' || tipo === 'ESCALA' || !this.puedeTerminar()) return;
    const n = this.medidas().filter((m) => m.tipo === tipo).length + 1;
    const piso = this.ultimoPiso();
    const nueva: Medida = {
      id: crypto.randomUUID(),
      pagina: this.pagina(),
      tipo,
      nombre: tipo === 'AREA' ? `Piso ${piso + 1}` : tipo === 'VACIO' ? `Vacío ${n}` : `Longitud ${n}`,
      pisos: tipo === 'AREA' ? [Math.min(piso + 1, 60)] : tipo === 'VACIO' && piso ? [piso] : [],
      puntos: this.trazo(),
    };
    this.cancelar();
    this.elegida.set(nueva.id);
    this.cambiarMedidas([...this.medidas(), nueva]);
  }

  protected fijarEscala() {
    const e = this.nuevaEscala();
    if (!e || !this.metrosValidos()) return;
    const metros = normalizarDecimal(this.metros());
    this.guardarEscala({ pagina: this.pagina(), ...e, metros });
    this.usar(this.medidas().length ? 'MOVER' : 'AREA');
  }
  protected copiarEscala() {
    this.guardarEscala({ ...this.escalas()[0]!, pagina: this.pagina() });
    this.usar('AREA');
  }
  private guardarEscala(e: Escala) {
    this.escalas.update((l) => [...l.filter((x) => x.pagina !== e.pagina), e]);
    this.sucio.set(true);
  }

  private cambiarMedidas(m: readonly Medida[]) {
    this.medidas.set(m);
    // Al quitar un contorno se van sus cantidades.
    const quedan = new Set(m.filter((x) => x.tipo === 'AREA').map((x) => x.id));
    this.cantidades.update((l) => l.filter((c) => quedan.has(c.medidaId)));
    this.sucio.set(true);
  }
  protected cambiarMedida(id: string, cambio: Partial<Medida>) {
    this.cambiarMedidas(this.medidas().map((m) => (m.id === id ? { ...m, ...cambio } : m)));
  }
  protected quitar(id: string) {
    this.cambiarMedidas(this.medidas().filter((m) => m.id !== id));
  }
  protected elegir(m: Medida) {
    this.elegida.set(m.id);
    if (m.pagina !== this.pagina()) void this.irA(m.pagina);
  }

  protected async guardar(): Promise<boolean> {
    const p = this.plano()!;
    if (this.medidas().some((m) => !m.nombre.trim())) {
      this.api.avisar('Escriba el nombre de cada medida');
      return false;
    }
    const problema = this.problemaCantidades();
    if (problema) {
      this.api.avisar(problema);
      return false;
    }
    this.ocupado.set(true);
    try {
      this.mostrar(
        await this.api.enviar<Plano>('PUT', `planos/${p.id}`, {
          version: p.version,
          nombre: p.nombre,
          escalas: this.escalas(),
          medidas: this.medidas(),
          cantidades: this.cantidades(),
          alturaMuros: this.altura() || null,
        }),
      );
      this.api.avisar('Medidas guardadas');
      return true;
    } catch (e) {
      this.api.avisarError(e);
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Por actividades empieza vacía; la vivienda completa trae todas las partidas estimadas. */
  protected async cotizar(porActividades: boolean) {
    if (this.sucio() && !(await this.guardar())) return;
    const { id, proyecto, areas } = this.plano()!;
    this.ocupado.set(true);
    try {
      const c = await this.api.enviar<Cotizacion>('POST', 'cotizaciones', {
        proyectoId: proyecto.id,
        planoId: id,
        porActividades,
        areas,
      });
      await this.router.navigate(['/cotizaciones', c.id]);
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.ocupado.set(false);
    }
  }
}
