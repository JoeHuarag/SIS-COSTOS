import { DatePipe } from '@angular/common';
import { Component, inject, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Api } from '../nucleo/api';
import { importe } from '../nucleo/catalogo';

interface ResultadoCapeco {
  /** Falso si la última tabla publicada ya venció: no se cambia nada. */
  vigente: boolean;
  desde: string;
  hasta: string;
  url: string;
  categorias: { nombre: string; antes: string; ahora: string; cambia: boolean; partidas: number }[];
}

@Component({
  selector: 'cc-dialogo-capeco',
  imports: [DatePipe, MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ titulo }}</h2>
    <mat-dialog-content>
      <p>
        @if (datos.vigente) {
          Costo de hora-hombre de la tabla oficial CAPECO-FTCCP, vigente del
          {{ datos.desde | date: 'dd/MM/yyyy' }} al {{ datos.hasta | date: 'dd/MM/yyyy' }}.
        } @else {
          La última tabla que CAPECO tiene en su web venció el {{ datos.hasta | date: 'dd/MM/yyyy' }}. No se
          cambió ningún precio. Vuelva a intentarlo en unos días.
        }
      </p>
      <table class="tabla mt-3">
        <thead>
          <tr>
            <th>Mano de obra</th>
            <th class="text-right!">Antes S/</th>
            <th class="text-right!">Ahora S/</th>
            <th class="text-right!">Partidas</th>
          </tr>
        </thead>
        <tbody>
          @for (c of datos.categorias; track c.nombre) {
            <tr>
              <td>{{ c.nombre }}</td>
              <td class="text-right tabular-nums">{{ importe(c.antes) }}</td>
              <td class="text-right tabular-nums" [class.font-semibold]="c.cambia">{{ importe(c.ahora) }}</td>
              <td class="text-right tabular-nums">{{ c.partidas }}</td>
            </tr>
          }
        </tbody>
      </table>
      <p class="mt-3 text-tenue">
        CAPECO no publica en su web precios de materiales ni de partidas: esos se conservan. Las cotizaciones ya
        creadas no cambian hasta usar <em>Actualizar precios del catálogo</em>.
      </p>
      <p class="mt-2">
        <a class="text-acento hover:underline" [href]="datos.url" target="_blank" rel="noopener noreferrer"
          >Ver la tabla de CAPECO</a
        >
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>
  `,
})
class DialogoCapeco {
  protected readonly datos = inject<ResultadoCapeco>(MAT_DIALOG_DATA);
  protected readonly importe = importe;
  protected readonly titulo = !this.datos.vigente
    ? 'CAPECO aún no publica la tabla nueva'
    : this.datos.categorias.some((c) => c.cambia)
      ? 'Mano de obra actualizada'
      : 'La mano de obra ya está al día';
}

/** Trae la mano de obra oficial y avisa para que la página vuelva a leer sus precios. */
@Component({
  selector: 'cc-boton-capeco',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button mat-stroked-button [disabled]="consultando()" (click)="actualizar()">
      <mat-icon>sync</mat-icon>{{ consultando() ? 'Consultando CAPECO…' : 'Actualizar con CAPECO' }}
    </button>
  `,
})
export class BotonCapeco {
  private readonly api = inject(Api);
  private readonly dialogo = inject(MatDialog);
  readonly actualizado = output();
  protected readonly consultando = signal(false);

  protected async actualizar() {
    this.consultando.set(true);
    try {
      const datos = await this.api.enviar<ResultadoCapeco>('POST', 'recursos/capeco');
      this.actualizado.emit();
      this.dialogo.open(DialogoCapeco, { data: datos, width: '560px' });
    } catch (e) {
      this.api.avisarError(e);
    } finally {
      this.consultando.set(false);
    }
  }
}
