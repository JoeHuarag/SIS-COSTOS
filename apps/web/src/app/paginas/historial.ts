import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Api, type RegistroHistorial } from '../nucleo/api';
import { describirCambios } from '../nucleo/cambios';

const ACCIONES: Record<string, string> = {
  'empresa.editar': 'Editó la empresa',
  'usuario.crear': 'Creó un usuario',
  'usuario.editar': 'Editó un usuario',
  'usuario.restablecer-clave': 'Restableció una clave',
  'rol.crear': 'Creó un rol',
  'rol.editar': 'Editó un rol',
  'rol.eliminar': 'Eliminó un rol',
  'unidad.crear': 'Creó una unidad',
  'unidad.editar': 'Editó una unidad',
  'unidad.eliminar': 'Eliminó una unidad',
  'especialidad.crear': 'Creó una especialidad',
  'especialidad.editar': 'Editó una especialidad',
  'especialidad.duplicar': 'Duplicó una especialidad',
  'especialidad.ordenar': 'Reordenó las especialidades',
  'recurso.crear': 'Creó un insumo',
  'recurso.editar': 'Editó un insumo',
  'partida.crear': 'Creó una partida',
  'partida.editar': 'Editó una partida',
  'partida.quitar': 'Quitó una partida de la lista',
  'cliente.crear': 'Creó un cliente',
  'cliente.editar': 'Editó un cliente',
  'proyecto.crear': 'Creó un proyecto',
  'proyecto.editar': 'Editó un proyecto',
  'plano.subir': 'Cargó un plano',
  'plano.medir': 'Midió un plano',
  'plano.eliminar': 'Eliminó un plano',
  'registros.limpiar': 'Eliminó cotizaciones y planos para empezar de nuevo',
  'cotizacion.crear': 'Creó una cotización',
  'cotizacion.editar': 'Editó una cotización',
  'cotizacion.duplicar': 'Duplicó una cotización',
  'cotizacion.estado': 'Cambió el estado de una cotización',
  'cotizacion.eliminar': 'Eliminó una cotización',
  'cotizacion.aprobar': 'Aprobó una cotización',
  'cotizacion.version': 'Creó una versión nueva de una cotización',
  'cotizacion.actualizar': 'Actualizó precios de una cotización',
  'cotizacion.plano': 'Trajo las cantidades del plano a una cotización',
};

/** En una edición, de qué registro se trata. */
const sujetoDe = (r: Record<string, unknown> | null) =>
  [r?.['codigo'], r?.['nombre'] ?? r?.['nombres']].filter(Boolean).join(' ');

@Component({
  selector: 'cc-historial',
  imports: [DatePipe, MatButtonModule],
  template: `
    <h1 class="text-2xl font-semibold tracking-tight">Historial de cambios</h1>
    <div class="panel mt-6 overflow-x-auto overflow-y-hidden">
      <table class="tabla">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Usuario</th>
            <th>Acción</th>
            <th>Cambios</th>
          </tr>
        </thead>
        <tbody>
          @for (r of filas(); track r.id) {
            <tr class="align-top">
              <td class="whitespace-nowrap">{{ r.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
              <td>{{ r.usuario }}</td>
              <td>
                {{ r.accion }}
                @if (r.sujeto) {
                  <div class="text-tenue">{{ r.sujeto }}</div>
                }
              </td>
              <td>
                @for (c of r.cambios; track c.campo) {
                  <div>
                    <span class="text-tenue">{{ c.campo }}:</span>
                    @if (c.antes !== null) {
                      <del class="mx-1 text-tenue">{{ c.antes }}</del>
                    }
                    @if (c.despues !== null) {
                      <ins class="ml-1 no-underline">{{ c.despues }}</ins>
                    }
                  </div>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="4" class="text-tenue">{{ cargando() ? 'Cargando…' : 'Aún no hay cambios.' }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (hayMas()) {
      <button mat-stroked-button class="mt-4" [disabled]="cargando()" (click)="cargar()">
        Ver anteriores
      </button>
    }
  `,
})
export class Historial {
  private readonly api = inject(Api);
  protected readonly cargando = signal(false);
  protected readonly hayMas = signal(false);
  protected readonly filas = signal<
    (Omit<RegistroHistorial, 'anterior' | 'nuevo'> & {
      cambios: ReturnType<typeof describirCambios>;
      sujeto: string;
    })[]
  >([]);

  constructor() {
    void this.cargar();
  }

  protected async cargar() {
    this.cargando.set(true);
    try {
      const ultimo = this.filas().at(-1)?.id;
      const r = await this.api.leer<{ registros: RegistroHistorial[]; hayMas: boolean }>(
        `auditoria${ultimo ? `?antesDe=${ultimo}` : ''}`,
      );
      this.hayMas.set(r.hayMas);
      this.filas.update((f) => [
        ...f,
        ...r.registros.map(({ anterior, nuevo, ...x }) => ({
          ...x,
          accion: ACCIONES[x.accion] ?? x.accion,
          cambios: describirCambios(anterior, nuevo),
          sujeto: sujetoDe(anterior),
        })),
      ]);
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.cargando.set(false);
    }
  }
}
