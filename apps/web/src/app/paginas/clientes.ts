import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Api, Sesion } from '../nucleo/api';
import { coincide } from '../nucleo/catalogo';
import type { Cliente } from '../nucleo/cotizacion';
import { abrirDialogo, DialogoCliente } from './dialogos-comercial';

@Component({
  selector: 'cc-clientes',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Clientes</h1>
      @if (editable) {
        <button mat-flat-button (click)="abrir()"><mat-icon>add</mat-icon>Nuevo cliente</button>
      }
    </div>
    <mat-form-field class="mt-6 max-w-md" subscriptSizing="dynamic">
      <mat-label>Buscar por nombre, documento o contacto</mat-label>
      <input matInput type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
    </mat-form-field>
    <div class="panel mt-4 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Documento</th>
            <th>Contacto</th>
            <th>Teléfono</th>
            <th class="text-right!">Proyectos</th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (c of visibles(); track c.id) {
            <tr [class.opacity-60]="!c.activo">
              <td>
                <span class="font-medium">{{ c.nombre }}</span>
                @if (!c.activo) {
                  <span class="ml-2 text-inactivo">Desactivado</span>
                }
              </td>
              <td class="whitespace-nowrap">{{ c.tipoDocumento }} {{ c.documento }}</td>
              <td>
                {{ c.contacto }}
                <div class="text-tenue">{{ c.correo }}</div>
              </td>
              <td class="whitespace-nowrap">{{ c.telefono }}</td>
              <td class="text-right tabular-nums">{{ c.proyectos }}</td>
              <td class="w-12 py-0!">
                @if (editable) {
                  <button mat-icon-button (click)="abrir(c)" [attr.aria-label]="'Editar ' + c.nombre">
                    <mat-icon>edit</mat-icon>
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="6" class="text-tenue">
                {{ cargando() ? 'Cargando…' : busqueda() ? 'No hay clientes que coincidan.' : 'Aún no hay clientes.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class Clientes {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  protected readonly editable = inject(Sesion).puede('comercial.editar');
  private readonly clientes = signal<Cliente[]>([]);
  protected readonly cargando = signal(true);
  protected readonly busqueda = signal('');
  protected readonly visibles = computed(() =>
    this.clientes().filter((c) =>
      coincide([c.nombre, c.documento, c.contacto].filter(Boolean).join(' '), this.busqueda()),
    ),
  );

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.clientes.set(await this.api.leer('clientes'));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }

  protected async abrir(c: Cliente | null = null) {
    if (await abrirDialogo(this.dialogo, DialogoCliente, c)) await this.cargar();
  }
}
