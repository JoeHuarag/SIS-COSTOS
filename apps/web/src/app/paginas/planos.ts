import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { Api, Sesion } from '../nucleo/api';
import { coincide, importe } from '../nucleo/catalogo';
import type { PlanoResumen } from '../nucleo/plano';
import { nuevaCotizacion } from './dialogo-nueva-cotizacion';

@Component({
  selector: 'cc-planos',
  imports: [DatePipe, FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, RouterLink],
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Planos</h1>
      @if (editable) {
        <button mat-flat-button (click)="cargarPlano()"><mat-icon>upload_file</mat-icon>Cargar plano</button>
      }
    </div>
    <mat-form-field class="mt-6 max-w-md" subscriptSizing="dynamic">
      <mat-label>Buscar por plano, proyecto o cliente</mat-label>
      <input matInput type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
    </mat-form-field>
    <div class="panel mt-4 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th>Plano</th>
            <th>Áreas medidas</th>
            <th>Cotizaciones</th>
            <th>Cargado</th>
            <th><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (p of visibles(); track p.id) {
            <tr>
              <td>
                <a class="font-medium break-words text-acento hover:underline" [routerLink]="['/planos', p.id]">{{
                  p.nombre
                }}</a>
                <div class="text-tenue">{{ p.proyecto.nombre }}, {{ p.proyecto.cliente.nombre }}</div>
              </td>
              <td>
                @if (p.pendientes.length) {
                  <span class="text-aviso">{{ p.areas.length ? 'Por completar' : 'Sin medir' }}</span>
                } @else {
                  <span class="tabular-nums">{{ importe(total(p)) }} m²</span>
                  <div class="text-tenue">{{ p.areas.length }} {{ p.areas.length === 1 ? 'piso' : 'pisos' }}</div>
                }
              </td>
              <td>
                @for (c of p.cotizaciones; track c.id) {
                  <a class="mr-3 whitespace-nowrap text-acento hover:underline" [routerLink]="['/cotizaciones', c.id]">{{
                    c.numero
                  }}</a>
                } @empty {
                  <span class="text-tenue">Ninguna</span>
                }
              </td>
              <td class="whitespace-nowrap">{{ p.creadoEn | date: 'dd/MM/yyyy' }}</td>
              <td class="py-0! text-right">
                @if (editable) {
                  <button mat-icon-button [attr.aria-label]="'Eliminar ' + p.nombre" (click)="eliminar(p)">
                    <mat-icon>delete</mat-icon>
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="5" class="text-tenue">
                {{
                  cargando()
                    ? 'Cargando…'
                    : busqueda()
                      ? 'No hay planos que coincidan.'
                      : 'Aún no hay planos. Cargue uno en PDF, JPG o PNG para medir sus áreas y cotizar.'
                }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class Planos {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly editable = inject(Sesion).puede('cotizaciones.editar');
  protected readonly importe = importe;
  private readonly planos = signal<PlanoResumen[]>([]);
  protected readonly cargando = signal(true);
  protected readonly busqueda = signal('');
  protected readonly visibles = computed(() =>
    this.planos().filter((p) =>
      coincide(`${p.nombre} ${p.proyecto.nombre} ${p.proyecto.cliente.nombre}`, this.busqueda()),
    ),
  );
  protected readonly total = (p: PlanoResumen) =>
    p.areas.reduce((t, a) => t + Number(a), 0).toFixed(2);

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.planos.set(await this.api.leer('planos'));
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }

  protected cargarPlano() {
    return nuevaCotizacion(this.dialogo, this.router, true);
  }

  protected async eliminar(p: PlanoResumen) {
    const numeros = (l: PlanoResumen['cotizaciones']) => l.map((c) => c.numero).join(', ');
    const aprobadas = p.cotizaciones.filter((c) => c.estado === 'APROBADA');
    if (aprobadas.length)
      return this.api.avisar(`No se puede eliminar: lo usa ${numeros(aprobadas)}, ya aprobada`);
    const aviso = p.cotizaciones.length
      ? `\n\n${numeros(p.cotizaciones)} conserva sus áreas y metrados, pero ya no podrá traerlos otra vez del plano.`
      : '';
    if (!confirm(`¿Eliminar el plano ${p.nombre} y sus medidas? No se puede deshacer.${aviso}`)) return;
    try {
      await this.api.enviar('DELETE', `planos/${p.id}`);
      this.api.avisar('Plano eliminado');
    } catch (e) {
      this.api.avisarError(e);
    }
    await this.cargar();
  }
}
