import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, mensajeDe, Sesion } from '../nucleo/api';
import { enArbol, type Especialidad, type Unidad } from '../nucleo/catalogo';

interface DatosDialogo {
  titulo: string;
  codigo: string;
  nombre: string;
  /** Solo para especialidades: a cuál puede pertenecer. */
  padres?: Especialidad[];
  padreId?: string | null;
  guardar: (v: { codigo: string; nombre: string; padreId: string | null }) => Promise<unknown>;
}

@Component({
  selector: 'cc-dialogo-catalogo',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ datos.titulo }}</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-1 pt-2!">
        <mat-form-field>
          <mat-label>Código</mat-label>
          <input matInput formControlName="codigo" maxlength="12" autocomplete="off" />
          <mat-error>Escriba el código</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Nombre</mat-label>
          <input matInput formControlName="nombre" maxlength="120" autocomplete="off" />
          <mat-error>Escriba el nombre</mat-error>
        </mat-form-field>
        @if (datos.padres) {
          <mat-form-field>
            <mat-label>Dentro de</mat-label>
            <mat-select formControlName="padreId">
              <mat-option [value]="null">Ninguna, es principal</mat-option>
              @for (p of datos.padres; track p.id) {
                <mat-option [value]="p.id">{{ p.codigo }} {{ p.nombre }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        @if (error()) {
          <p role="alert" class="text-inactivo">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">Guardar</button>
      </mat-dialog-actions>
    </form>
  `,
})
class DialogoCatalogo {
  private readonly ref = inject<MatDialogRef<DialogoCatalogo, true>>(MatDialogRef);
  protected readonly datos = inject<DatosDialogo>(MAT_DIALOG_DATA);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    codigo: [this.datos.codigo, Validators.required],
    nombre: [this.datos.nombre, [Validators.required, Validators.minLength(2)]],
    padreId: [this.datos.padreId ?? null],
  });

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.datos.guardar(this.form.getRawValue());
      this.ref.close(true);
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

@Component({
  selector: 'cc-especialidades',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, RouterLink],
  template: `
    <a routerLink="/partidas" class="inline-flex items-center gap-1 text-tenue hover:underline">
      <mat-icon aria-hidden="true">chevron_left</mat-icon>Análisis de precios unitarios (APU)
    </a>
    <div class="mt-2 flex flex-wrap items-center gap-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Especialidades</h1>
      @if (editable) {
        <button mat-flat-button (click)="abrir()"><mat-icon>add</mat-icon>Nueva especialidad</button>
      }
    </div>
    <div class="mt-4 flex justify-end">
      <button mat-button (click)="alternarTodas()">{{ cerradas().length ? 'Expandir' : 'Contraer' }}</button>
    </div>
    <div class="panel mt-1 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th class="w-24">Código</th>
            <th>Especialidad y clasificación</th>
            <th class="text-right!">Partidas</th>
            <th>Estado</th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (e of visibles(); track e.id) {
            <tr [class]="e.nivel ? '' : 'bg-acento/8 font-semibold'">
              <td class="tabular-nums" [class.pl-8!]="e.nivel">{{ e.codigo }}</td>
              <td [class.pl-14!]="e.nivel">
                @if (e.hijas) {
                  <button
                    class="flex w-full cursor-pointer items-center gap-2 text-left"
                    [attr.aria-expanded]="!cerradas().includes(e.id)"
                    (click)="alternar(e.id)"
                  >
                    <mat-icon aria-hidden="true">{{
                      cerradas().includes(e.id) ? 'chevron_right' : 'expand_more'
                    }}</mat-icon>
                    {{ e.nombre }}
                    <span class="font-normal text-tenue">{{ e.hijas }} clasificaciones</span>
                  </button>
                } @else {
                  <span [class.pl-8]="!e.nivel">{{ e.nombre }}</span>
                }
              </td>
              <td class="text-right tabular-nums">{{ e.total }}</td>
              <td [class]="e.activo ? 'text-activo' : 'text-inactivo'">
                {{ e.activo ? 'Activa' : 'Desactivada' }}
              </td>
              <td class="py-0! text-right whitespace-nowrap">
                @if (editable) {
                  <button
                    mat-icon-button
                    [disabled]="ocupado() || !vecino(e, -1)"
                    (click)="mover(e, -1)"
                    [attr.aria-label]="'Subir ' + e.nombre"
                  >
                    <mat-icon>arrow_upward</mat-icon>
                  </button>
                  <button
                    mat-icon-button
                    [disabled]="ocupado() || !vecino(e, 1)"
                    (click)="mover(e, 1)"
                    [attr.aria-label]="'Bajar ' + e.nombre"
                  >
                    <mat-icon>arrow_downward</mat-icon>
                  </button>
                  <button mat-icon-button [matMenuTriggerFor]="acciones" [attr.aria-label]="'Acciones de ' + e.nombre">
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #acciones="matMenu" xPosition="before">
                    @if (!e.nivel) {
                      <button mat-menu-item (click)="abrir(undefined, e.id)">Agregar clasificación</button>
                    }
                    <button mat-menu-item (click)="abrir(e)">Editar</button>
                    <button mat-menu-item (click)="duplicar(e)">Duplicar con sus partidas</button>
                    <button mat-menu-item (click)="cambiarEstado(e)">
                      {{ e.activo ? 'Desactivar' : 'Activar' }}
                    </button>
                  </mat-menu>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <div class="mt-10 flex flex-wrap items-center gap-3">
      <h2 class="flex-1 text-lg font-semibold">Unidades de medida</h2>
      @if (editable) {
        <button mat-stroked-button (click)="abrirUnidad()"><mat-icon>add</mat-icon>Nueva unidad</button>
      }
    </div>
    <ul class="mt-4 flex flex-wrap gap-2">
      @for (u of unidades(); track u.id) {
        <li class="panel flex items-center gap-2 px-3 py-1.5">
          <span class="font-medium">{{ u.codigo }}</span>
          <span class="text-tenue">{{ u.nombre }}</span>
          @if (editable) {
            <button
              class="flex cursor-pointer"
              [attr.aria-label]="'Editar la unidad ' + u.codigo"
              (click)="abrirUnidad(u)"
            >
              <mat-icon class="text-base! leading-6!">edit</mat-icon>
            </button>
            <button
              class="flex cursor-pointer"
              [attr.aria-label]="'Eliminar la unidad ' + u.codigo"
              (click)="eliminarUnidad(u)"
            >
              <mat-icon class="text-base! leading-6!">close</mat-icon>
            </button>
          }
        </li>
      }
    </ul>
  `,
})
export class Especialidades {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  protected readonly editable = inject(Sesion).puede('catalogo.editar');
  private readonly especialidades = signal<Especialidad[]>([]);
  protected readonly unidades = signal<Unidad[]>([]);
  protected readonly ocupado = signal(false);
  protected readonly cerradas = signal<string[]>([]);
  protected readonly visibles = computed(() => {
    const lista = this.especialidades();
    return enArbol(lista)
      .filter((e) => !e.padreId || !this.cerradas().includes(e.padreId))
      .map((e) => {
        const hijas = lista.filter((h) => h.padreId === e.id);
        return { ...e, hijas: hijas.length, total: hijas.reduce((t, h) => t + h.partidas, e.partidas) };
      });
  });

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      const [e, u] = await Promise.all([
        this.api.leer<Especialidad[]>('especialidades'),
        this.api.leer<Unidad[]>('unidades'),
      ]);
      this.especialidades.set(e);
      this.unidades.set(u);
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  private async preguntar(data: DatosDialogo) {
    const ref = this.dialogo.open(DialogoCatalogo, { data, width: '440px' });
    if (await firstValueFrom(ref.afterClosed())) await this.cargar();
  }

  protected alternar(id: string) {
    this.cerradas.update((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }
  protected alternarTodas() {
    this.cerradas.update((c) => (c.length ? [] : this.especialidades().map((e) => e.id)));
  }

  protected abrir(e?: Especialidad, padreId?: string) {
    return this.preguntar({
      titulo: e ? 'Editar especialidad' : padreId ? 'Nueva clasificación' : 'Nueva especialidad',
      codigo: e?.codigo ?? '',
      nombre: e?.nombre ?? '',
      padreId: e?.padreId ?? padreId,
      padres: this.especialidades().filter((p) => !p.padreId && p.id !== e?.id),
      guardar: (v) =>
        e
          ? this.api.enviar('PUT', `especialidades/${e.id}`, { ...v, activo: e.activo, version: e.version })
          : this.api.enviar('POST', 'especialidades', v),
    });
  }

  protected duplicar(e: Especialidad) {
    return this.preguntar({
      titulo: `Duplicar ${e.nombre}`,
      codigo: '',
      nombre: `${e.nombre} (copia)`,
      guardar: ({ codigo, nombre }) =>
        this.api.enviar('POST', `especialidades/${e.id}/duplicar`, { codigo, nombre }),
    });
  }

  protected async cambiarEstado({ id, codigo, nombre, padreId, activo, version }: Especialidad) {
    try {
      await this.api.enviar('PUT', `especialidades/${id}`, {
        codigo,
        nombre,
        padreId,
        version,
        activo: !activo,
      });
      await this.cargar();
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected vecino(e: Especialidad, paso: 1 | -1): Especialidad | undefined {
    const hermanas = this.especialidades().filter((x) => x.padreId === e.padreId);
    return hermanas[hermanas.findIndex((x) => x.id === e.id) + paso];
  }

  protected async mover(e: Especialidad, paso: 1 | -1) {
    const otra = this.vecino(e, paso);
    if (!otra) return;
    const previo = this.especialidades();
    const nuevo = previo.map((x) => (x.id === e.id ? otra : x.id === otra.id ? e : x));
    this.ocupado.set(true);
    this.especialidades.set(nuevo);
    try {
      await this.api.enviar('PUT', 'especialidades/orden', { ids: nuevo.map((x) => x.id) });
    } catch (err) {
      this.especialidades.set(previo);
      this.api.avisarError(err);
    } finally {
      this.ocupado.set(false);
    }
  }

  protected abrirUnidad(u?: Unidad) {
    return this.preguntar({
      titulo: u ? 'Editar unidad' : 'Nueva unidad',
      codigo: u?.codigo ?? '',
      nombre: u?.nombre ?? '',
      guardar: ({ codigo, nombre }) =>
        u
          ? this.api.enviar('PUT', `unidades/${u.id}`, { codigo, nombre })
          : this.api.enviar('POST', 'unidades', { codigo, nombre }),
    });
  }

  protected async eliminarUnidad(u: Unidad) {
    if (!confirm(`¿Eliminar la unidad ${u.codigo}?`)) return;
    try {
      await this.api.enviar('DELETE', `unidades/${u.id}`);
      await this.cargar();
    } catch (e) {
      this.api.avisarError(e);
    }
  }
}
