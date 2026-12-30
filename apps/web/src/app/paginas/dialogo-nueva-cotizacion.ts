import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import type { Router } from '@angular/router';
import { Api, mensajeDe, Sesion } from '../nucleo/api';
import { normalizarDecimal } from '../nucleo/catalogo';
import type { Cotizacion, Proyecto } from '../nucleo/cotizacion';
import { cuerpoSubida, type Plano, PLANOS_ADMITIDOS, problemaDe, rutaSubida } from '../nucleo/plano';
import { abrirDialogo, DialogoProyecto } from './dialogos-comercial';

@Component({
  selector: 'cc-dialogo-cotizacion',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>Nueva cotización</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-y-1 pt-2!">
        <mat-button-toggle-group
          class="mb-4 justify-self-start"
          aria-label="Cómo se obtienen las áreas"
          hideSingleSelectionIndicator
          [value]="conPlano()"
          (change)="conPlano.set($event.value); error.set('')"
        >
          <mat-button-toggle [value]="false">Escribir pisos y metros</mat-button-toggle>
          <mat-button-toggle [value]="true">Cargar plano</mat-button-toggle>
        </mat-button-toggle-group>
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
        @if (conPlano()) {
          <div class="rounded-lg border border-dashed border-tenue p-5 text-center" (dragover)="$event.preventDefault()" (drop)="soltar($event)">
            <input #entrada type="file" class="sr-only" tabindex="-1" aria-label="Archivo del plano" [accept]="admitidos" (change)="elegir(entrada.files)" />
            @if (archivo(); as a) {
              <p class="font-medium break-words">{{ a.name }}</p>
              <p class="text-tenue">{{ (a.size / 1048576).toFixed(1) }} MB</p>
            } @else {
              <p>Arrastre el plano aquí o elíjalo de su PC.</p>
              <p class="text-tenue">PDF, JPG o PNG, hasta 25 MB. De AutoCAD, expórtelo a PDF.</p>
            }
            <button mat-stroked-button type="button" class="mt-3" (click)="entrada.click()">
              {{ archivo() ? 'Cambiar archivo' : 'Elegir archivo' }}
            </button>
          </div>
          <p class="mt-3 text-tenue">
            Después marcará una medida conocida y el contorno de cada piso. El sistema calcula los m² y ahí elige si cotiza por
            actividades o la vivienda completa.
          </p>
        } @else {
        <fieldset class="mb-4">
          <legend class="mb-2 font-medium">Qué va a cotizar</legend>
          <mat-radio-group class="grid gap-1" [value]="porActividades()" (change)="elegirTipo($event.value)">
            <mat-radio-button [value]="true">
              Por actividades
              <span class="block text-tenue">Empieza vacía y agrega solo lo que va a hacer.</span>
            </mat-radio-button>
            <mat-radio-button [value]="false">
              Vivienda completa
              <span class="block text-tenue">Estima todas las partidas de una casa según su área.</span>
            </mat-radio-button>
          </mat-radio-group>
        </fieldset>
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
            @if (porActividades()) {
              <mat-hint>Opcional, para estimar metrados</mat-hint>
            }
            <mat-error>Mayor que cero, hasta 2 decimales</mat-error>
          </mat-form-field>
        </div>
        <mat-form-field>
          <mat-label>Título (opcional)</mat-label>
          <input matInput formControlName="titulo" maxlength="120" autocomplete="off" />
          <mat-hint>Para distinguir varias opciones del mismo proyecto</mat-hint>
        </mat-form-field>
        }
        @if (error()) {
          <p role="alert" class="text-inactivo">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">
          {{ conPlano() ? (guardando() ? 'Cargando…' : 'Cargar y medir') : 'Crear' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
class DialogoCotizacion {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly ref = inject<MatDialogRef<DialogoCotizacion, string[]>>(MatDialogRef);
  protected readonly puedeCrear = inject(Sesion).puede('comercial.editar');
  protected readonly admitidos = PLANOS_ADMITIDOS;
  protected readonly conPlano = signal(inject<{ conPlano: boolean }>(MAT_DIALOG_DATA).conPlano);
  protected readonly archivo = signal<File | null>(null);
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    proyectoId: ['', Validators.required],
    pisos: [1, [Validators.required, Validators.min(1), Validators.max(60), Validators.pattern(/^\d+$/)]],
    area: ['', [Validators.pattern(/^\s*(?!0+([.,]0+)?\s*$)\d{1,6}([.,]\d{1,2})?\s*$/)]],
    titulo: [''],
  });

  protected readonly porActividades = signal(true);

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

  protected elegirTipo(porActividades: boolean) {
    this.porActividades.set(porActividades);
    const { area } = this.form.controls;
    if (porActividades) area.removeValidators(Validators.required);
    else area.addValidators(Validators.required);
    area.updateValueAndValidity();
  }

  protected elegir(archivos: FileList | null) {
    const archivo = archivos?.[0];
    if (!archivo) return;
    const problema = problemaDe(archivo);
    this.error.set(problema);
    this.archivo.set(problema ? null : archivo);
  }
  protected soltar(e: DragEvent) {
    e.preventDefault();
    this.elegir(e.dataTransfer?.files ?? null);
  }

  private async subir() {
    const { proyectoId } = this.form.controls;
    proyectoId.markAsTouched();
    const archivo = this.archivo();
    if (!archivo) return this.error.set(this.error() || 'Elija el archivo del plano');
    if (proyectoId.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    try {
      const p = await this.api.enviar<Plano>('POST', rutaSubida(proyectoId.value, archivo), cuerpoSubida(archivo));
      this.ref.close(['/planos', p.id]);
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async guardar() {
    if (this.guardando()) return;
    if (this.conPlano()) return this.subir();
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    const { proyectoId, pisos, area, titulo } = this.form.getRawValue();
    try {
      const c = await this.api.enviar<Cotizacion>('POST', 'cotizaciones', {
        proyectoId,
        titulo,
        porActividades: this.porActividades(),
        areas: area.trim() ? Array.from({ length: pisos }, () => normalizarDecimal(area)) : [],
      });
      this.ref.close(['/cotizaciones', c.id]);
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

/** Escribiendo las áreas se va a la cotización; con plano, primero a medirlo. */
export async function nuevaCotizacion(dialogo: MatDialog, router: Router, conPlano = false) {
  const ruta = await abrirDialogo<string[]>(dialogo, DialogoCotizacion, { conPlano }, '560px');
  if (ruta) await router.navigate(ruta);
}
