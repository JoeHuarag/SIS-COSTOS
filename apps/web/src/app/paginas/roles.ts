import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Api, type Permiso, type Rol, Sesion } from '../nucleo/api';
import type { ConCambios } from '../nucleo/guardias';

interface Borrador {
  id?: string;
  version: number;
  nombre: string;
  descripcion: string;
  permisos: ReadonlySet<string>;
}

@Component({
  selector: 'cc-roles',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex-1">
        <h1 class="text-2xl font-semibold tracking-tight">Roles</h1>
        <p class="mt-1 text-tenue">Cada módulo nuevo añadirá aquí sus permisos.</p>
      </div>
      @if (editable) {
        <button mat-flat-button (click)="elegir()"><mat-icon>add</mat-icon>Nuevo rol</button>
      }
    </div>
    <div class="mt-6 grid items-start gap-5 md:grid-cols-[260px_1fr]">
      <ul class="panel divide-y divide-linea overflow-hidden">
        @for (r of roles(); track r.id) {
          <li>
            <button
              class="w-full cursor-pointer px-4 py-3 text-left hover:bg-acento/5"
              [class.bg-acento/10]="r.id === borrador()?.id"
              [attr.aria-current]="r.id === borrador()?.id"
              (click)="elegir(r)"
            >
              <span class="block font-medium">{{ r.nombre }}</span>
              <span class="text-tenue">{{ r.usuarios }} {{ r.usuarios === 1 ? 'usuario' : 'usuarios' }}</span>
            </button>
          </li>
        }
      </ul>

      @if (borrador(); as b) {
        <form class="panel p-5 md:p-7" (ngSubmit)="guardar()">
          @if (original()?.protegido) {
            <p class="mb-4 text-tenue">Este rol tiene acceso completo y no se modifica.</p>
          }
          <div class="grid gap-1">
            <mat-form-field>
              <mat-label>Nombre</mat-label>
              <input
                matInput
                name="nombre"
                maxlength="80"
                [disabled]="bloqueado()"
                [ngModel]="b.nombre"
                (ngModelChange)="cambiar({ nombre: $event })"
              />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Descripción</mat-label>
              <input
                matInput
                name="descripcion"
                maxlength="300"
                [disabled]="bloqueado()"
                [ngModel]="b.descripcion"
                (ngModelChange)="cambiar({ descripcion: $event })"
              />
            </mat-form-field>
          </div>
          <div class="grid gap-5 sm:grid-cols-2">
            @for (g of grupos(); track g.nombre) {
              <fieldset>
                <legend class="mb-1 font-semibold">{{ g.nombre }}</legend>
                @for (p of g.permisos; track p.codigo) {
                  <mat-checkbox
                    class="block"
                    [checked]="b.permisos.has(p.codigo)"
                    [disabled]="bloqueado() || !sesion.puede(p.codigo)"
                    (change)="marcar(p.codigo, $event.checked)"
                    >{{ p.nombre }}</mat-checkbox
                  >
                }
              </fieldset>
            }
          </div>
          @if (!bloqueado()) {
            <div class="mt-6 flex items-center justify-end gap-3">
              @if (b.id && !original()?.codigo) {
                <button mat-button type="button" class="mr-auto" (click)="eliminar()">
                  Eliminar rol
                </button>
              }
              @if (sucio()) {
                <span class="text-tenue">Cambios sin guardar</span>
              }
              <button
                mat-flat-button
                [disabled]="!sucio() || guardando() || b.nombre.trim().length < 2"
              >
                Guardar
              </button>
            </div>
          }
        </form>
      }
    </div>
  `,
})
export class Roles implements ConCambios {
  private readonly api = inject(Api);
  protected readonly sesion = inject(Sesion);
  protected readonly editable = this.sesion.puede('roles.editar');
  protected readonly roles = signal<Rol[]>([]);
  private readonly permisos = signal<Permiso[]>([]);
  protected readonly borrador = signal<Borrador | null>(null);
  protected readonly sucio = signal(false);
  protected readonly guardando = signal(false);
  protected readonly original = computed(() =>
    this.roles().find((r) => r.id === this.borrador()?.id),
  );
  protected readonly bloqueado = computed(() => !this.editable || !!this.original()?.protegido);
  protected readonly grupos = computed(() =>
    [...Map.groupBy(this.permisos(), (p) => p.grupo)].map(([nombre, permisos]) => ({
      nombre,
      permisos,
    })),
  );

  constructor() {
    void this.cargar();
  }

  hayCambios = () => this.sucio();

  private async cargar(elegido?: string) {
    try {
      const [roles, permisos] = await Promise.all([
        this.api.leer<Rol[]>('roles'),
        this.api.leer<Permiso[]>('roles/permisos'),
      ]);
      this.roles.set(roles);
      this.permisos.set(permisos);
      this.mostrar(roles.find((r) => r.id === elegido) ?? roles[0]);
    } catch (e) {
      this.api.avisarError(e);
    }
  }

  private mostrar(r?: Rol) {
    this.sucio.set(false);
    this.borrador.set({
      id: r?.id,
      version: r?.version ?? 0,
      nombre: r?.nombre ?? '',
      descripcion: r?.descripcion ?? '',
      permisos: new Set(r?.permisos),
    });
  }

  protected elegir(r?: Rol) {
    if (this.sucio() && !confirm('Hay cambios sin guardar. ¿Descartarlos?')) return;
    this.mostrar(r);
  }

  protected cambiar(c: Partial<Borrador>) {
    this.borrador.update((b) => b && { ...b, ...c });
    this.sucio.set(true);
  }

  protected marcar(codigo: string, si: boolean) {
    const permisos = new Set(this.borrador()?.permisos);
    if (si) permisos.add(codigo);
    else permisos.delete(codigo);
    this.cambiar({ permisos });
  }

  protected async guardar() {
    const b = this.borrador();
    if (!b || !this.sucio()) return;
    this.guardando.set(true);
    const cuerpo = {
      nombre: b.nombre,
      descripcion: b.descripcion || null,
      permisos: [...b.permisos],
    };
    try {
      const r = b.id
        ? await this.api.enviar<Rol>('PUT', `roles/${b.id}`, { ...cuerpo, version: b.version })
        : await this.api.enviar<Rol>('POST', 'roles', cuerpo);
      await this.cargar(r.id);
      this.api.avisar('Rol guardado');
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.guardando.set(false);
    }
  }

  protected async eliminar() {
    const b = this.borrador();
    if (!b?.id || !confirm(`¿Eliminar el rol ${b.nombre}?`)) return;
    try {
      await this.api.enviar('DELETE', `roles/${b.id}`);
      await this.cargar();
    } catch (e) {
      this.api.avisarError(e);
    }
  }
}
