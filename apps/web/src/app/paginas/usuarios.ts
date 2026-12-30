import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { Api, mensajeDe, type Rol, Sesion, type Usuario } from '../nucleo/api';

interface Clave {
  correo: string;
  clave: string;
}

@Component({
  selector: 'cc-dialogo-usuario',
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
    <h2 mat-dialog-title>{{ usuario ? 'Editar usuario' : 'Nuevo usuario' }}</h2>
    <form [formGroup]="form" (ngSubmit)="guardar()">
      <mat-dialog-content class="grid gap-1 pt-2!">
        <mat-form-field>
          <mat-label>Correo electrónico</mat-label>
          <input matInput type="email" formControlName="correo" autocomplete="off" />
          <mat-error>Escriba un correo válido</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Nombres</mat-label>
          <input matInput formControlName="nombres" maxlength="100" autocomplete="off" />
          <mat-error>Escriba los nombres</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Apellidos</mat-label>
          <input matInput formControlName="apellidos" maxlength="100" autocomplete="off" />
          <mat-error>Escriba los apellidos</mat-error>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Rol</mat-label>
          <mat-select formControlName="rolId">
            @for (r of datos.roles; track r.id) {
              <mat-option [value]="r.id">{{ r.nombre }}</mat-option>
            }
          </mat-select>
          <mat-error>Elija un rol</mat-error>
        </mat-form-field>
        @if (!usuario) {
          <mat-checkbox formControlName="dobleFactor">
            Exigir doble factor (código en el celular)
          </mat-checkbox>
        }
        @if (error()) {
          <p role="alert" class="text-inactivo">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">
          {{ usuario ? 'Guardar' : 'Crear usuario' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
class DialogoUsuario {
  private readonly api = inject(Api);
  private readonly ref = inject<MatDialogRef<DialogoUsuario, Clave | true>>(MatDialogRef);
  protected readonly datos = inject<{ usuario?: Usuario; roles: Rol[] }>(MAT_DIALOG_DATA);
  protected readonly usuario = this.datos.usuario;
  private readonly esPropio = this.usuario?.id === inject(Sesion).datos()?.usuario.id;
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    correo: [
      { value: this.usuario?.correo ?? '', disabled: !!this.usuario },
      [Validators.required, Validators.email],
    ],
    nombres: [this.usuario?.nombres ?? '', Validators.required],
    apellidos: [this.usuario?.apellidos ?? '', Validators.required],
    rolId: [{ value: this.usuario?.rol.id ?? '', disabled: this.esPropio }, Validators.required],
    dobleFactor: [false],
  });

  protected async guardar() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.guardando.set(true);
    this.error.set('');
    try {
      const v = this.form.getRawValue();
      if (this.usuario) {
        const { nombres, apellidos, rolId } = v;
        await this.api.enviar('PATCH', `usuarios/${this.usuario.id}`, {
          nombres,
          apellidos,
          ...(this.esPropio ? {} : { rolId }),
        });
        this.ref.close(true);
      } else {
        const r = await this.api.enviar<{ claveTemporal: string }>('POST', 'usuarios', v);
        this.ref.close({ correo: v.correo, clave: r.claveTemporal });
      }
    } catch (e) {
      this.error.set(mensajeDe(e));
    } finally {
      this.guardando.set(false);
    }
  }
}

@Component({
  selector: 'cc-dialogo-clave',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>Clave temporal</h2>
    <mat-dialog-content>
      <p>
        Entréguela a <strong>{{ datos.correo }}</strong
        >. Deberá cambiarla al ingresar. No se volverá a mostrar.
      </p>
      <p class="mt-4 rounded-md border border-linea bg-fondo p-3 text-center font-mono text-lg select-all">
        {{ datos.clave }}
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button mat-dialog-close>Ya la copié</button>
    </mat-dialog-actions>
  `,
})
class DialogoClave {
  protected readonly datos = inject<Clave>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'cc-usuarios',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Usuarios</h1>
      @if (sesion.puede('usuarios.crear')) {
        <button mat-flat-button (click)="abrir()"><mat-icon>add</mat-icon>Nuevo usuario</button>
      }
    </div>
    <div class="panel mt-6 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Correo</th>
            <th>Rol</th>
            <th>Estado</th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (u of usuarios(); track u.id) {
            <tr>
              <td class="font-medium">{{ u.nombres }} {{ u.apellidos }}</td>
              <td>{{ u.correo }}</td>
              <td>{{ u.rol.nombre }}</td>
              <td [class]="u.activo ? 'text-activo' : 'text-inactivo'">
                {{ u.activo ? 'Activo' : 'Desactivado' }}
              </td>
              <td class="w-12 py-0! text-right">
                @if (sesion.puede('usuarios.editar')) {
                  <button
                    mat-icon-button
                    [matMenuTriggerFor]="acciones"
                    [attr.aria-label]="'Acciones de ' + u.nombres"
                  >
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #acciones="matMenu" xPosition="before">
                    <button mat-menu-item (click)="abrir(u)">Editar</button>
                    @if (u.id !== sesion.datos()?.usuario?.id) {
                      <button mat-menu-item (click)="restablecer(u)">Restablecer clave</button>
                      <button mat-menu-item (click)="cambiarEstado(u)">
                        {{ u.activo ? 'Desactivar' : 'Activar' }}
                      </button>
                    }
                  </mat-menu>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class Usuarios {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  protected readonly sesion = inject(Sesion);
  protected readonly usuarios = signal<Usuario[]>([]);

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.usuarios.set(await this.api.leer('usuarios'));
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async abrir(usuario?: Usuario) {
    try {
      const roles = await this.api.leer<Rol[]>('roles');
      const ref = this.dialogo.open<DialogoUsuario, unknown, Clave | true>(DialogoUsuario, {
        data: { usuario, roles },
        width: '440px',
      });
      const r = await firstValueFrom(ref.afterClosed());
      if (!r) return;
      if (r !== true) this.mostrarClave(r);
      await this.cargar();
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  private mostrarClave(data: Clave) {
    this.dialogo.open(DialogoClave, { data, width: '440px', disableClose: true });
  }

  protected async restablecer(u: Usuario) {
    if (!confirm(`¿Restablecer la clave de ${u.nombres}? Se cerrarán sus sesiones.`)) return;
    try {
      const r = await this.api.enviar<{ claveTemporal: string }>(
        'POST',
        `usuarios/${u.id}/restablecer-clave`,
      );
      this.mostrarClave({ correo: u.correo, clave: r.claveTemporal });
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  protected async cambiarEstado(u: Usuario) {
    if (u.activo && !confirm(`¿Desactivar a ${u.nombres}? Perderá el acceso de inmediato.`)) return;
    try {
      await this.api.enviar('PATCH', `usuarios/${u.id}`, { activo: !u.activo });
      await this.cargar();
    } catch (e) {
      this.api.avisarError(e);
    }
  }
}
