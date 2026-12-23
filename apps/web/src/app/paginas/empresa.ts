import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Api, type Empresa, Sesion } from '../nucleo/api';
import type { ConCambios } from '../nucleo/guardias';

const PORCENTAJE = Validators.pattern(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/);

@Component({
  selector: 'cc-empresa',
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <h1 class="text-2xl font-semibold tracking-tight">Empresa</h1>
    <p class="mt-1 text-tenue">
      Estos datos salen en sus documentos. Las tasas son el valor inicial de cada cotización nueva.
    </p>
    <form [formGroup]="form" (ngSubmit)="guardar()" class="panel mt-6 p-5 md:p-7">
      <h2 class="mb-3 font-semibold">Datos generales</h2>
      <div class="grid gap-x-5 gap-y-1 md:grid-cols-2">
        <mat-form-field>
          <mat-label>Razón social</mat-label>
          <input matInput formControlName="razonSocial" maxlength="200" />
          <mat-error>Escriba la razón social</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>RUC</mat-label>
          <input matInput formControlName="ruc" inputmode="numeric" maxlength="11" />
          <mat-error>El RUC tiene 11 dígitos</mat-error>
        </mat-form-field>
        <mat-form-field class="md:col-span-2">
          <mat-label>Dirección</mat-label>
          <input matInput formControlName="direccion" maxlength="300" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Representante legal</mat-label>
          <input matInput formControlName="representanteLegal" maxlength="200" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Teléfono</mat-label>
          <input matInput formControlName="telefono" type="tel" maxlength="30" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Correo electrónico</mat-label>
          <input matInput formControlName="correo" type="email" maxlength="200" />
          <mat-error>Revise el correo</mat-error>
        </mat-form-field>
      </div>

      <h2 class="mt-4 mb-3 font-semibold">Valores iniciales de cotización</h2>
      <div class="grid gap-x-5 gap-y-1 sm:grid-cols-2 lg:grid-cols-5">
        <mat-form-field>
          <mat-label>Moneda</mat-label>
          <mat-select formControlName="moneda">
            <mat-option value="PEN">Soles (PEN)</mat-option>
            <mat-option value="USD">Dólares (USD)</mat-option>
          </mat-select>
        </mat-form-field>
        @for (t of tasas; track t.campo) {
          <mat-form-field>
            <mat-label>{{ t.nombre }}</mat-label>
            <input matInput [formControlName]="t.campo" inputmode="decimal" class="text-right" />
            <span matTextSuffix>&nbsp;%</span>
            <mat-error>De 0 a 100, con punto decimal</mat-error>
          </mat-form-field>
        }
        <mat-form-field>
          <mat-label>Horas por jornada</mat-label>
          <input matInput formControlName="horasJornada" inputmode="decimal" class="text-right" />
          <span matTextSuffix>&nbsp;h</span>
          <mat-error>Más de 0 y hasta 24</mat-error>
        </mat-form-field>
      </div>

      @if (editable) {
        <div class="mt-4 flex items-center justify-end gap-4">
          @if (form.dirty) {
            <span class="text-tenue">Cambios sin guardar</span>
          }
          <button mat-flat-button [disabled]="guardando() || !form.dirty">Guardar</button>
        </div>
      }
    </form>
  `,
})
export class EmpresaPagina implements ConCambios {
  private readonly api = inject(Api);
  private readonly sesion = inject(Sesion);
  private version = 0;
  protected readonly editable = this.sesion.puede('empresa.editar');
  protected readonly guardando = signal(false);
  protected readonly tasas = [
    { campo: 'gastosGenerales', nombre: 'Gastos generales' },
    { campo: 'utilidad', nombre: 'Utilidad' },
    { campo: 'igv', nombre: 'IGV' },
  ];
  protected readonly form = inject(NonNullableFormBuilder).group({
    razonSocial: ['', [Validators.required, Validators.minLength(2)]],
    ruc: ['', Validators.pattern(/^\d{11}$/)],
    direccion: [''],
    representanteLegal: [''],
    telefono: [''],
    correo: ['', Validators.email],
    moneda: ['PEN'],
    gastosGenerales: ['', [Validators.required, PORCENTAJE]],
    utilidad: ['', [Validators.required, PORCENTAJE]],
    igv: ['', [Validators.required, PORCENTAJE]],
    horasJornada: [
      '',
      [Validators.required, Validators.min(0.01), Validators.max(24), Validators.pattern(/^\d{1,2}(\.\d{1,2})?$/)],
    ],
  });

  constructor() {
    this.form.disable();
    void this.cargar();
  }

  hayCambios = () => this.form.dirty;

  private mostrar(e: Empresa) {
    this.version = e.version;
    this.form.reset({
      ...e,
      ruc: e.ruc ?? '',
      direccion: e.direccion ?? '',
      representanteLegal: e.representanteLegal ?? '',
      telefono: e.telefono ?? '',
      correo: e.correo ?? '',
    });
  }

  private async cargar() {
    try {
      this.mostrar(await this.api.leer('empresa'));
      if (this.editable) this.form.enable();
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    try {
      const cuerpo = { ...this.form.getRawValue(), version: this.version };
      const e = await this.api.enviar<Empresa>('PUT', 'empresa', cuerpo);
      this.mostrar(e);
      this.sesion.datos.update(
        (d) => d && { ...d, empresa: { id: e.id, razonSocial: e.razonSocial } },
      );
      this.api.avisar('Datos guardados');
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.guardando.set(false);
    }
  }
}
