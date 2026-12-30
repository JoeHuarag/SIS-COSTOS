import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { Api, mensajeDe, Sesion } from '../nucleo/api';
import type { Cotizacion, CotizacionResumen, Proyecto } from '../nucleo/cotizacion';
import type { PlanoResumen } from '../nucleo/plano';
import { abrirDialogo, DialogoProyecto } from './dialogos-comercial';

/** Lleva partidas de la lista de APU a una cotización. Devuelve la cotización. */
@Component({
  selector: 'cc-dialogo-llevar',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Llevar {{ ids.length }} {{ ids.length === 1 ? 'partida' : 'partidas' }} a cotización</h2>
    <form (ngSubmit)="guardar()">
      <mat-dialog-content class="grid! gap-y-2 pt-2!">
        <mat-radio-group name="destino" aria-label="Destino" class="flex flex-wrap gap-x-6" [(ngModel)]="nueva" (ngModelChange)="error.set('')">
          <mat-radio-button [value]="true">Cotización nueva</mat-radio-button>
          <mat-radio-button [value]="false" [disabled]="!borradores().length">Un borrador que ya tengo</mat-radio-button>
        </mat-radio-group>
        @if (nueva()) {
          <div class="flex items-start gap-2">
            <mat-form-field class="flex-1">
              <mat-label>Proyecto</mat-label>
              <mat-select name="proyecto" [ngModel]="proyectoId()" (ngModelChange)="elegirProyecto($event)">
                @for (p of proyectos(); track p.id) {
                  <mat-option [value]="p.id">{{ p.nombre }}, {{ p.cliente.nombre }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            @if (puedeCrear) {
              <button mat-button type="button" class="mt-1.5 shrink-0" (click)="nuevoProyecto()">Nuevo proyecto</button>
            }
          </div>
          @if (susPlanos().length) {
            <mat-form-field>
              <mat-label>Plano</mat-label>
              <mat-select name="plano" [(ngModel)]="planoId">
                <mat-option value="">Sin plano</mat-option>
                @for (p of susPlanos(); track p.id) {
                  <mat-option [value]="p.id">{{ p.nombre }}</mat-option>
                }
              </mat-select>
              <mat-hint>Llena los metrados que mide</mat-hint>
            </mat-form-field>
          }
          <mat-form-field>
            <mat-label>Título (opcional)</mat-label>
            <input matInput name="titulo" maxlength="120" autocomplete="off" [(ngModel)]="titulo" />
          </mat-form-field>
        } @else {
          <mat-form-field>
            <mat-label>Cotización</mat-label>
            <mat-select name="cotizacion" [(ngModel)]="cotizacionId" (ngModelChange)="error.set('')">
              @for (c of borradores(); track c.id) {
                <mat-option [value]="c.id"
                  >{{ c.numero }}, {{ c.proyecto.nombre }}{{ c.titulo ? ', ' + c.titulo : '' }}</mat-option
                >
              }
            </mat-select>
          </mat-form-field>
        }
        @if (puedeQuitar) {
          <mat-checkbox name="quitar" [(ngModel)]="quitar">Quitar de la lista al llevarlas</mat-checkbox>
          <p class="text-tenue">Siguen en el catálogo, con los cambios que hizo en su APU.</p>
        }
        @if (error()) {
          <p role="alert" class="text-inactivo">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button [disabled]="guardando()">Llevar</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class DialogoLlevar {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  private readonly sesion = inject(Sesion);
  private readonly ref = inject<MatDialogRef<DialogoLlevar, Cotizacion>>(MatDialogRef);
  protected readonly ids = inject<string[]>(MAT_DIALOG_DATA);
  protected readonly puedeCrear = this.sesion.puede('comercial.editar');
  protected readonly puedeQuitar = this.sesion.puede('catalogo.editar');
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly borradores = signal<CotizacionResumen[]>([]);
  private readonly planos = signal<PlanoResumen[]>([]);
  protected readonly nueva = signal(true);
  protected readonly proyectoId = signal('');
  protected readonly planoId = signal('');
  protected readonly cotizacionId = signal('');
  protected readonly titulo = signal('');
  protected readonly quitar = signal(this.puedeQuitar);
  protected readonly error = signal('');
  protected readonly guardando = signal(false);
  /** Solo los ya medidos: los demás no dan áreas ni cantidades. */
  protected readonly susPlanos = computed(() =>
    this.planos().filter((p) => p.proyecto.id === this.proyectoId() && p.areas.length && !p.pendientes.length),
  );

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      const [proyectos, cotizaciones, planos] = await Promise.all([
        this.api.leer<Proyecto[]>('proyectos'),
        this.api.leer<CotizacionResumen[]>('cotizaciones'),
        this.api.leer<PlanoResumen[]>('planos'),
      ]);
      this.proyectos.set(proyectos.filter((p) => p.activo));
      this.borradores.set(cotizaciones.filter((c) => c.estado === 'BORRADOR'));
      this.planos.set(planos);
    } catch (e) {
      this.error.set(mensajeDe(e));
    }
  }

  protected elegirProyecto(id: string) {
    this.error.set('');
    this.proyectoId.set(id);
    this.planoId.set('');
  }

  protected async nuevoProyecto() {
    const p = await abrirDialogo<Proyecto>(this.dialogo, DialogoProyecto, null, '520px');
    if (!p) return;
    await this.cargar();
    this.elegirProyecto(p.id);
  }

  protected async guardar() {
    if (this.guardando()) return;
    const partidas = { catalogoIds: this.ids, quitarDeLista: this.quitar() };
    const plano = this.susPlanos().find((p) => p.id === this.planoId());
    const borrador = this.borradores().find((c) => c.id === this.cotizacionId());
    if (this.nueva() ? !this.proyectoId() : !borrador)
      return this.error.set(this.nueva() ? 'Elija un proyecto' : 'Elija una cotización');
    this.guardando.set(true);
    this.error.set('');
    try {
      this.ref.close(
        this.nueva()
          ? await this.api.enviar<Cotizacion>('POST', 'cotizaciones', {
              proyectoId: this.proyectoId(),
              planoId: plano?.id ?? null,
              titulo: this.titulo(),
              porActividades: true,
              areas: plano?.areas ?? [],
              ...partidas,
            })
          : await this.api.enviar<Cotizacion>('POST', `cotizaciones/${borrador!.id}/partidas`, {
              version: borrador!.version,
              ...partidas,
            }),
      );
    } catch (e) {
      this.error.set(mensajeDe(e));
      // Otra persona pudo cambiar el borrador: se vuelve a leer su versión para reintentar.
      const mensaje = this.error();
      await this.cargar();
      this.error.set(mensaje);
    } finally {
      this.guardando.set(false);
    }
  }
}
