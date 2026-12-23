import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { Api, mensajeDe } from '../nucleo/api';
import { type Cliente, NOMBRE_OBRA, type Proyecto, type TipoObra } from '../nucleo/cotizacion';

const COMUNES = [
  MatButtonModule,
  MatCheckboxModule,
  MatDialogModule,
  MatFormFieldModule,
  MatInputModule,
  MatSelectModule,
  ReactiveFormsModule,
];

@Component({
  selector: 'cc-dialogo-cliente',
  imports: COMUNES,
  template: `
    <h2 mat-dialog-title>{{ cliente ? 'Editar cliente' : 'Nuevo cliente' }}</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-x-4 gap-y-1 pt-2! sm:grid-cols-2">
        <mat-form-field class="sm:col-span-2">
          <mat-label>Nombre o razón social</mat-label>
          <input matInput formControlName="nombre" maxlength="200" autocomplete="off" />
          <mat-error>Escriba el nombre</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Tipo de documento</mat-label>
          <mat-select formControlName="tipoDocumento">
            <mat-option [value]="null">Sin documento</mat-option>
            <mat-option value="RUC">RUC</mat-option>
            <mat-option value="DNI">DNI</mat-option>
            <mat-option value="CE">Carné de extranjería</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Número</mat-label>
          <input matInput formControlName="documento" maxlength="20" autocomplete="off" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Contacto</mat-label>
          <input matInput formControlName="contacto" maxlength="120" autocomplete="off" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Teléfono</mat-label>
          <input matInput formControlName="telefono" maxlength="30" autocomplete="off" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Correo</mat-label>
          <input matInput type="email" formControlName="correo" maxlength="254" autocomplete="off" />
          <mat-error>Revise el correo</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Dirección</mat-label>
          <input matInput formControlName="direccion" maxlength="300" autocomplete="off" />
        </mat-form-field>
        <mat-form-field class="sm:col-span-2">
          <mat-label>Notas</mat-label>
          <textarea matInput formControlName="notas" rows="2" maxlength="1000"></textarea>
        </mat-form-field>
        @if (cliente) {
          <mat-checkbox formControlName="activo" class="sm:col-span-2">Cliente activo</mat-checkbox>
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
export class DialogoCliente {
  private readonly api = inject(Api);
  private readonly ref = inject<MatDialogRef<DialogoCliente, Cliente>>(MatDialogRef);
  protected readonly cliente = inject<Cliente | null>(MAT_DIALOG_DATA);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    nombre: [this.cliente?.nombre ?? '', [Validators.required, Validators.minLength(2)]],
    tipoDocumento: [this.cliente?.tipoDocumento ?? null],
    documento: [this.cliente?.documento ?? ''],
    contacto: [this.cliente?.contacto ?? ''],
    telefono: [this.cliente?.telefono ?? ''],
    correo: [this.cliente?.correo ?? '', Validators.email],
    direccion: [this.cliente?.direccion ?? ''],
    notas: [this.cliente?.notas ?? ''],
    activo: [this.cliente?.activo ?? true],
  });

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    const { activo, ...datos } = this.form.getRawValue();
    try {
      this.ref.close(
        this.cliente
          ? await this.api.enviar<Cliente>('PUT', `clientes/${this.cliente.id}`, {
              ...datos,
              activo,
              version: this.cliente.version,
            })
          : await this.api.enviar<Cliente>('POST', 'clientes', datos),
      );
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

@Component({
  selector: 'cc-dialogo-proyecto',
  imports: COMUNES,
  template: `
    <h2 mat-dialog-title>{{ proyecto ? 'Editar proyecto' : 'Nuevo proyecto' }}</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-y-1 pt-2!">
        <mat-form-field>
          <mat-label>Nombre del proyecto</mat-label>
          <input matInput formControlName="nombre" maxlength="200" autocomplete="off" />
          <mat-error>Escriba el nombre</mat-error>
        </mat-form-field>
        <div class="flex items-start gap-2">
          <mat-form-field class="flex-1">
            <mat-label>Cliente</mat-label>
            <mat-select formControlName="clienteId">
              @for (c of clientes(); track c.id) {
                <mat-option [value]="c.id">{{ c.nombre }}</mat-option>
              }
            </mat-select>
            <mat-error>Elija un cliente</mat-error>
          </mat-form-field>
          <button mat-button type="button" class="mt-1.5 shrink-0" (click)="nuevoCliente()">Nuevo cliente</button>
        </div>
        <mat-form-field>
          <mat-label>Tipo de obra</mat-label>
          <mat-select formControlName="tipoObra">
            @for (t of tipos; track t[0]) {
              <mat-option [value]="t[0]">{{ t[1] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Ubicación de la obra</mat-label>
          <input matInput formControlName="ubicacion" maxlength="300" autocomplete="off" />
        </mat-form-field>
        @if (proyecto) {
          <mat-checkbox formControlName="activo">Proyecto activo</mat-checkbox>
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
export class DialogoProyecto {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly ref = inject<MatDialogRef<DialogoProyecto, Proyecto>>(MatDialogRef);
  protected readonly proyecto = inject<Proyecto | null>(MAT_DIALOG_DATA);
  protected readonly tipos = Object.entries(NOMBRE_OBRA);
  protected readonly clientes = signal<Cliente[]>([]);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    nombre: [this.proyecto?.nombre ?? '', [Validators.required, Validators.minLength(2)]],
    clienteId: [this.proyecto?.clienteId ?? '', Validators.required],
    tipoObra: [this.proyecto?.tipoObra ?? ('OBRA_NUEVA' as TipoObra)],
    ubicacion: [this.proyecto?.ubicacion ?? ''],
    activo: [this.proyecto?.activo ?? true],
  });

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      const todos = await this.api.leer<Cliente[]>('clientes');
      this.clientes.set(todos.filter((c) => c.activo || c.id === this.proyecto?.clienteId));
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }

  protected async nuevoCliente() {
    const c = await abrirDialogo<Cliente>(this.dialogo, DialogoCliente);
    if (!c) return;
    await this.cargar();
    this.form.controls.clienteId.setValue(c.id);
  }

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    const { activo, ...datos } = this.form.getRawValue();
    try {
      this.ref.close(
        this.proyecto
          ? await this.api.enviar<Proyecto>('PUT', `proyectos/${this.proyecto.id}`, {
              ...datos,
              activo,
              version: this.proyecto.version,
            })
          : await this.api.enviar<Proyecto>('POST', 'proyectos', datos),
      );
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

/** Abre un diálogo y devuelve lo que guardó, o nada si se canceló. */
export function abrirDialogo<T>(
  dialogo: MatDialog,
  componente: Parameters<MatDialog['open']>[0],
  data: unknown = null,
  width = '600px',
): Promise<T | undefined> {
  return firstValueFrom(
    dialogo.open(componente, { data, width, maxWidth: '95vw' }).afterClosed(),
  ) as Promise<T | undefined>;
}
