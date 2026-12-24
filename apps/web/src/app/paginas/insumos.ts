import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TIPOS_RECURSO, type TipoRecurso } from '@construct-cost/motor-calculo';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { Api, mensajeDe, Sesion } from '../nucleo/api';
import {
  coincide,
  importe,
  NOMBRE_TIPO,
  normalizarDecimal,
  type Recurso,
  type Unidad,
  sinPrecio,
} from '../nucleo/catalogo';

const PRECIO = /^\d{1,10}(\.\d{1,4})?$/;

/** Lo que la API espera al guardar un insumo existente. */
const cuerpoDe = (r: Recurso) => ({
  tipo: r.tipo,
  nombre: r.nombre,
  unidadId: r.unidadId,
  precio: r.precio,
  proveedor: r.proveedor,
  fuente: r.fuente,
  ubicacion: r.ubicacion,
  simulado: r.simulado,
  activo: r.activo,
  version: r.version,
});

@Component({
  selector: 'cc-dialogo-insumo',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ recurso ? 'Editar insumo' : 'Nuevo insumo' }}</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-x-4 gap-y-1 pt-2! sm:grid-cols-2">
        <mat-form-field class="sm:col-span-2">
          <mat-label>Nombre</mat-label>
          <input matInput formControlName="nombre" maxlength="200" autocomplete="off" />
          <mat-error>Escriba el nombre</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Tipo</mat-label>
          <mat-select formControlName="tipo">
            @for (t of tipos; track t) {
              <mat-option [value]="t">{{ nombreTipo[t] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Unidad</mat-label>
          <mat-select formControlName="unidadId">
            @for (u of datos.unidades; track u.id) {
              <mat-option [value]="u.id">{{ u.codigo }} ({{ u.nombre }})</mat-option>
            }
          </mat-select>
          <mat-error>Elija una unidad</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Precio sin IGV</mat-label>
          <span matTextPrefix>S/&nbsp;</span>
          <input matInput formControlName="precio" inputmode="decimal" class="text-right" />
          <mat-error>Número positivo, hasta 4 decimales</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Proveedor</mat-label>
          <input matInput formControlName="proveedor" maxlength="200" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Fuente del precio</mat-label>
          <input matInput formControlName="fuente" maxlength="200" />
          <mat-hint>Cotización, factura, revista</mat-hint>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Ubicación</mat-label>
          <input matInput formControlName="ubicacion" maxlength="120" />
        </mat-form-field>
        <mat-checkbox formControlName="simulado" class="sm:col-span-2">
          Precio simulado, no es de un proveedor real
        </mat-checkbox>
        @if (recurso) {
          <mat-checkbox formControlName="activo" class="sm:col-span-2">
            Activo, se puede agregar a nuevas partidas
          </mat-checkbox>
        }
        @if (error()) {
          <p role="alert" class="text-inactivo sm:col-span-2">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">Guardar</button>
      </mat-dialog-actions>
    </form>
  `,
})
class DialogoInsumo {
  private readonly api = inject(Api);
  private readonly ref = inject<MatDialogRef<DialogoInsumo, Recurso>>(MatDialogRef);
  protected readonly datos = inject<{ recurso?: Recurso; unidades: Unidad[] }>(MAT_DIALOG_DATA);
  protected readonly recurso = this.datos.recurso;
  protected readonly tipos = TIPOS_RECURSO;
  protected readonly nombreTipo = NOMBRE_TIPO;
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    nombre: [this.recurso?.nombre ?? '', [Validators.required, Validators.minLength(2)]],
    tipo: [this.recurso?.tipo ?? ('MATERIAL' as TipoRecurso)],
    unidadId: [this.recurso?.unidadId ?? '', Validators.required],
    precio: [this.recurso?.precio ?? '', [Validators.required, Validators.pattern(/^\s*\d{1,10}([.,]\d{1,4})?\s*$/)]],
    proveedor: [this.recurso?.proveedor ?? ''],
    fuente: [this.recurso?.fuente ?? ''],
    ubicacion: [this.recurso?.ubicacion ?? ''],
    simulado: [this.recurso?.simulado ?? false],
    activo: [this.recurso?.activo ?? true],
  });

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    const { activo, ...v } = this.form.getRawValue();
    const cuerpo = { ...v, precio: normalizarDecimal(v.precio) };
    try {
      this.ref.close(
        this.recurso
          ? await this.api.enviar<Recurso>('PUT', `recursos/${this.recurso.id}`, {
              ...cuerpo,
              activo,
              version: this.recurso.version,
            })
          : await this.api.enviar<Recurso>('POST', 'recursos', cuerpo),
      );
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

interface PrecioHistorico {
  id: string;
  precio: string;
  simulado: boolean;
  proveedor: string | null;
  fuente: string | null;
  usuario: string;
  creadoEn: string;
}

@Component({
  selector: 'cc-dialogo-precios',
  imports: [DatePipe, MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>Precios de {{ datos.nombre }}</h2>
    <mat-dialog-content>
      <table class="tabla">
        <thead>
          <tr>
            <th>Fecha</th>
            <th class="text-right!">Precio S/</th>
            <th>Fuente</th>
            <th>Registrado por</th>
          </tr>
        </thead>
        <tbody>
          @for (p of datos.precios; track p.id) {
            <tr>
              <td class="whitespace-nowrap">{{ p.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
              <td class="text-right tabular-nums">{{ importe(p.precio) }}</td>
              <td>
                {{ p.proveedor }} {{ p.fuente }}
                @if (p.simulado) {
                  <span class="text-tenue">simulado</span>
                }
              </td>
              <td>{{ p.usuario }}</td>
            </tr>
          }
        </tbody>
      </table>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>
  `,
})
class DialogoPrecios {
  protected readonly datos = inject<{ nombre: string; precios: PrecioHistorico[] }>(MAT_DIALOG_DATA);
  protected readonly importe = importe;
}

interface ResultadoCapeco {
  /** Falso si la última tabla publicada ya venció: no se cambia nada. */
  vigente: boolean;
  desde: string;
  hasta: string;
  url: string;
  categorias: { nombre: string; antes: string; ahora: string; cambia: boolean; partidas: number }[];
}

@Component({
  selector: 'cc-dialogo-capeco',
  imports: [DatePipe, MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ titulo }}</h2>
    <mat-dialog-content>
      <p>
        @if (datos.vigente) {
          Costo de hora-hombre de la tabla oficial CAPECO-FTCCP, vigente del
          {{ datos.desde | date: 'dd/MM/yyyy' }} al {{ datos.hasta | date: 'dd/MM/yyyy' }}.
        } @else {
          La última tabla que CAPECO tiene en su web venció el {{ datos.hasta | date: 'dd/MM/yyyy' }}. No se
          cambió ningún precio. Vuelva a intentarlo en unos días.
        }
      </p>
      <table class="tabla mt-3">
        <thead>
          <tr>
            <th>Mano de obra</th>
            <th class="text-right!">Antes S/</th>
            <th class="text-right!">Ahora S/</th>
            <th class="text-right!">Partidas</th>
          </tr>
        </thead>
        <tbody>
          @for (c of datos.categorias; track c.nombre) {
            <tr>
              <td>{{ c.nombre }}</td>
              <td class="text-right tabular-nums">{{ importe(c.antes) }}</td>
              <td class="text-right tabular-nums" [class.font-semibold]="c.cambia">{{ importe(c.ahora) }}</td>
              <td class="text-right tabular-nums">{{ c.partidas }}</td>
            </tr>
          }
        </tbody>
      </table>
      <p class="mt-3 text-tenue">
        CAPECO no publica en su web precios de materiales ni de partidas: esos se conservan. Las cotizaciones ya
        creadas no cambian hasta usar <em>Actualizar precios del catálogo</em>.
      </p>
      <p class="mt-2">
        <a class="text-acento hover:underline" [href]="datos.url" target="_blank" rel="noopener noreferrer"
          >Ver la tabla de CAPECO</a
        >
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>
  `,
})
class DialogoCapeco {
  protected readonly datos = inject<ResultadoCapeco>(MAT_DIALOG_DATA);
  protected readonly importe = importe;
  protected readonly titulo = !this.datos.vigente
    ? 'CAPECO aún no publica la tabla nueva'
    : this.datos.categorias.some((c) => c.cambia)
      ? 'Mano de obra actualizada'
      : 'La mano de obra ya está al día';
}

@Component({
  selector: 'cc-insumos',
  imports: [
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
  ],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex-1">
        <h1 class="text-2xl font-semibold tracking-tight">Insumos</h1>
        <p class="mt-1 text-tenue">
          Precios sin IGV.
          @if (editable) {
            Escriba el nuevo precio en la tabla y pulse Enter. Las partidas que lo usan se recalculan.
          }
        </p>
      </div>
      @if (editable) {
        <button mat-stroked-button [disabled]="consultando()" (click)="actualizarCapeco()">
          <mat-icon>sync</mat-icon>{{ consultando() ? 'Consultando CAPECO…' : 'Actualizar con CAPECO' }}
        </button>
        <button mat-flat-button (click)="abrir()"><mat-icon>add</mat-icon>Nuevo insumo</button>
      }
    </div>

    <div class="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
      <mat-form-field class="max-w-sm" subscriptSizing="dynamic">
        <mat-label>Buscar por nombre o proveedor</mat-label>
        <input matInput type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
      </mat-form-field>
      <mat-form-field class="max-w-52" subscriptSizing="dynamic">
        <mat-label>Tipo</mat-label>
        <mat-select [ngModel]="tipo()" (ngModelChange)="tipo.set($event)">
          <mat-option [value]="null">Todos</mat-option>
          @for (t of tipos; track t) {
            <mat-option [value]="t">{{ nombreTipo[t] }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <mat-checkbox [ngModel]="soloSimulados()" (ngModelChange)="soloSimulados.set($event)">
        Solo simulados ({{ simulados() }})
      </mat-checkbox>
      <mat-checkbox [ngModel]="soloPorCotizar()" (ngModelChange)="soloPorCotizar.set($event)">
        Solo por cotizar ({{ porCotizar() }})
      </mat-checkbox>
      <mat-checkbox [ngModel]="inactivos()" (ngModelChange)="inactivos.set($event)">
        Mostrar desactivados
      </mat-checkbox>
    </div>

    <div class="panel mt-4 overflow-x-auto">
      <table class="tabla">
        <thead>
          <tr>
            <th>Código</th>
            <th>Insumo</th>
            <th>Tipo</th>
            <th>Unidad</th>
            <th class="text-right!">Precio S/</th>
            <th>Fuente</th>
            <th>Actualizado</th>
            <th class="text-right!">Partidas</th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (r of visibles(); track r.id) {
            <tr [class.opacity-60]="!r.activo">
              <td class="text-tenue tabular-nums">{{ r.codigo }}</td>
              <td class="font-medium">{{ r.nombre }}</td>
              <td>{{ nombreTipo[r.tipo] }}</td>
              <td>{{ r.unidad.codigo }}</td>
              <td class="py-1! text-right tabular-nums">
                @if (editable) {
                  <input
                    #precio
                    class="celda w-28 text-right"
                    inputmode="decimal"
                    [attr.aria-label]="'Precio de ' + r.nombre"
                    [value]="importeEditable(r.precio)"
                    (focus)="precio.select()"
                    (keydown.enter)="bajar(precio)"
                    (keydown.escape)="precio.value = importeEditable(r.precio)"
                    (blur)="cambiarPrecio(r, precio)"
                  />
                } @else {
                  {{ importe(r.precio) }}
                }
              </td>
              <td>
                @if (sinPrecio(r)) {
                  <span class="text-aviso">Por cotizar</span>
                } @else if (r.simulado) {
                  <span class="text-tenue">Simulado</span>
                } @else {
                  {{ r.proveedor }} {{ r.fuente }}
                }
              </td>
              <td class="whitespace-nowrap">{{ r.precioEn | date: 'dd/MM/yyyy' }}</td>
              <td class="text-right tabular-nums">{{ r.usos }}</td>
              <td class="w-12 py-0!">
                <button mat-icon-button [matMenuTriggerFor]="acciones" [attr.aria-label]="'Acciones de ' + r.nombre">
                  <mat-icon>more_vert</mat-icon>
                </button>
                <mat-menu #acciones="matMenu" xPosition="before">
                  @if (editable) {
                    <button mat-menu-item (click)="abrir(r)">Editar</button>
                  }
                  <button mat-menu-item (click)="verPrecios(r)">Historial de precios</button>
                </mat-menu>
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="9" class="text-tenue">
                {{ cargando() ? 'Cargando…' : 'No hay insumos que coincidan.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class Insumos {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  protected readonly editable = inject(Sesion).puede('precios.editar');
  protected readonly tipos = TIPOS_RECURSO;
  protected readonly nombreTipo = NOMBRE_TIPO;
  protected readonly importe = importe;
  protected readonly importeEditable = (v: string) => importe(v).replaceAll(',', '');
  private readonly recursos = signal<Recurso[]>([]);
  protected readonly cargando = signal(true);
  protected readonly consultando = signal(false);
  protected readonly busqueda = signal('');
  protected readonly tipo = signal<TipoRecurso | null>(null);
  protected readonly soloSimulados = signal(false);
  protected readonly soloPorCotizar = signal(false);
  protected readonly sinPrecio = sinPrecio;
  protected readonly inactivos = signal(false);
  protected readonly simulados = computed(() => this.recursos().filter((r) => r.simulado).length);
  protected readonly porCotizar = computed(() => this.recursos().filter(sinPrecio).length);
  protected readonly visibles = computed(() =>
    this.recursos().filter(
      (r) =>
        (this.inactivos() || r.activo) &&
        (!this.tipo() || r.tipo === this.tipo()) &&
        (!this.soloSimulados() || r.simulado) &&
        (!this.soloPorCotizar() || sinPrecio(r)) &&
        coincide(`${r.nombre} ${r.proveedor ?? ''}`, this.busqueda()),
    ),
  );

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.recursos.set(await this.api.leer('recursos'));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }

  protected async actualizarCapeco() {
    this.consultando.set(true);
    try {
      const datos = await this.api.enviar<ResultadoCapeco>('POST', 'recursos/capeco');
      await this.cargar();
      this.dialogo.open(DialogoCapeco, { data: datos, width: '560px' });
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.consultando.set(false);
    }
  }

  private reemplazar(r: Recurso) {
    this.recursos.update((l) => l.map((x) => (x.id === r.id ? r : x)));
  }

  /** Pasa al precio de la fila siguiente; al salir de la celda se guarda. */
  protected bajar(actual: HTMLInputElement) {
    const celdas = [...document.querySelectorAll<HTMLInputElement>('.tabla input.celda')];
    const otra = celdas[celdas.indexOf(actual) + 1];
    if (otra) otra.focus();
    else actual.blur();
  }

  protected async cambiarPrecio(r: Recurso, campo: HTMLInputElement) {
    const precio = normalizarDecimal(campo.value);
    const anterior = this.importeEditable(r.precio);
    if (precio === anterior) return;
    if (!PRECIO.test(precio)) {
      campo.value = anterior;
      return this.api.avisar('Escriba un número positivo, con hasta 4 decimales');
    }
    try {
      // La fuente anterior ya no respalda este precio.
      const nuevo = await this.api.enviar<Recurso>('PUT', `recursos/${r.id}`, {
        ...cuerpoDe(r),
        precio,
        simulado: false,
        fuente: null,
      });
      this.reemplazar(nuevo);
      this.api.avisar(
        `${r.nombre}: precio guardado. ${nuevo.usos === 1 ? '1 partida recalculada' : `${nuevo.usos} partidas recalculadas`}`,
      );
    } catch (e) {
      campo.value = anterior;
      this.api.avisarError(e);
    }
  }

  protected async abrir(recurso?: Recurso) {
    try {
      const unidades = await this.api.leer<Unidad[]>('unidades');
      const ref = this.dialogo.open<DialogoInsumo, unknown, Recurso>(DialogoInsumo, {
        data: { recurso, unidades },
        width: '620px',
        maxWidth: '95vw',
      });
      if (await firstValueFrom(ref.afterClosed())) await this.cargar();
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async verPrecios(r: Recurso) {
    try {
      const precios = await this.api.leer<PrecioHistorico[]>(`recursos/${r.id}/precios`);
      this.dialogo.open(DialogoPrecios, { data: { nombre: r.nombre, precios }, width: '680px', maxWidth: '95vw' });
    } catch (e) {
      this.api.avisarError(e);
    }
  }
}
