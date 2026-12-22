import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Tema } from '../nucleo/tema';

const MENSAJES: Record<string, string> = {
  vencido: 'Su sesión terminó. Ingrese otra vez.',
  rechazado: 'No se pudo completar el ingreso. Intente otra vez.',
  'sin-acceso': 'Su cuenta no tiene acceso activo. Consulte con el administrador.',
  servicio: 'El sistema no responde. Espere un minuto y vuelva a intentar.',
};

@Component({
  selector: 'cc-ingresar',
  imports: [MatButtonModule],
  template: `
    <main class="grid min-h-dvh place-items-center bg-petroleo p-6">
      <div class="panel w-full max-w-sm p-8">
        <img src="icono.svg" alt="" width="44" height="44" />
        <h1 class="mt-5 text-2xl font-semibold tracking-tight">CONSTRUCT COST</h1>
        <p class="mt-1 text-tenue">Cotizaciones y presupuestos de obra</p>
        @if (mensaje(); as m) {
          <p role="alert" class="mt-5 rounded-md border border-inactivo/40 px-3 py-2 text-inactivo">
            {{ m }}
          </p>
        }
        <a mat-flat-button class="mt-6 w-full" [href]="enlace()">Ingresar</a>
      </div>
    </main>
  `,
})
export class Ingresar {
  readonly error = input<string>();
  readonly volver = input<string>();
  protected readonly mensaje = computed(() => MENSAJES[this.error() ?? '']);
  protected readonly enlace = computed(
    () => `/api/v1/auth/iniciar?volver=${encodeURIComponent(this.volver() ?? '/')}`,
  );

  constructor() {
    inject(Tema); // aplica el tema guardado
  }
}
