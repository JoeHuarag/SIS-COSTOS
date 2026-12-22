import { effect, Injectable, signal } from '@angular/core';

/** Preferencia visual: es lo único que se guarda en el navegador. */
@Injectable({ providedIn: 'root' })
export class Tema {
  readonly oscuro = signal(
    (localStorage.getItem('tema') ??
      (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro')) === 'oscuro',
  );

  constructor() {
    effect(() => document.documentElement.classList.toggle('oscuro', this.oscuro()));
  }

  alternar(): void {
    this.oscuro.update((v) => !v);
    localStorage.setItem('tema', this.oscuro() ? 'oscuro' : 'claro');
  }
}
