import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { Api, Sesion } from '../nucleo/api';
import { coincide } from '../nucleo/catalogo';
import { NOMBRE_OBRA, type Proyecto } from '../nucleo/cotizacion';
import { abrirDialogo, DialogoProyecto } from './dialogos-comercial';

@Component({
  selector: 'cc-proyectos',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, RouterLink],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Proyectos</h1>
      @if (editable) {
        <button mat-flat-button (click)="abrir()"><mat-icon>add</mat-icon>Nuevo proyecto</button>
      }
    </div>
    <mat-form-field class="mt-6 max-w-md" subscriptSizing="dynamic">
      <mat-label>Buscar por proyecto, cliente o ubicación</mat-label>
      <input matInput type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
    </mat-form-field>
    <div class="panel mt-4 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th>Proyecto</th>
            <th>Cliente</th>
            <th>Tipo de obra</th>
            <th class="text-right!">Cotizaciones</th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (p of visibles(); track p.id) {
            <tr [class.opacity-60]="!p.activo">
              <td>
                <span class="font-medium">{{ p.nombre }}</span>
                @if (!p.activo) {
                  <span class="ml-2 text-inactivo">Desactivado</span>
                }
                <div class="text-tenue">{{ p.ubicacion }}</div>
              </td>
              <td>{{ p.cliente.nombre }}</td>
              <td>{{ obra[p.tipoObra] }}</td>
              <td class="text-right tabular-nums">
                @if (p.cotizaciones && verCotizaciones) {
                  <a
                    class="font-medium text-acento hover:underline"
                    routerLink="/cotizaciones"
                    [queryParams]="{ buscar: p.nombre }"
                    >{{ p.cotizaciones }}</a
                  >
                } @else {
                  {{ p.cotizaciones }}
                }
              </td>
              <td class="w-12 py-0!">
                @if (editable) {
                  <button mat-icon-button (click)="abrir(p)" [attr.aria-label]="'Editar ' + p.nombre">
                    <mat-icon>edit</mat-icon>
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="5" class="text-tenue">
                {{ cargando() ? 'Cargando…' : busqueda() ? 'No hay proyectos que coincidan.' : 'Aún no hay proyectos.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class Proyectos {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly sesion = inject(Sesion);
  protected readonly editable = this.sesion.puede('comercial.editar');
  protected readonly verCotizaciones = this.sesion.puede('cotizaciones.ver');
  protected readonly obra = NOMBRE_OBRA;
  private readonly proyectos = signal<Proyecto[]>([]);
  protected readonly cargando = signal(true);
  protected readonly busqueda = signal('');
  protected readonly visibles = computed(() =>
    this.proyectos().filter((p) =>
      coincide([p.nombre, p.cliente.nombre, p.ubicacion].filter(Boolean).join(' '), this.busqueda()),
    ),
  );

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.proyectos.set(await this.api.leer('proyectos'));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }

  protected async abrir(p: Proyecto | null = null) {
    if (await abrirDialogo(this.dialogo, DialogoProyecto, p, '520px')) await this.cargar();
  }
}
