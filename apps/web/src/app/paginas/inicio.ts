import { Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Api, type Empresa, Sesion, type Usuario } from '../nucleo/api';
import { type Recurso, sinPrecio } from '../nucleo/catalogo';

@Component({
  selector: 'cc-inicio',
  imports: [MatIconModule, RouterLink],
  template: `
    <h1 class="text-2xl font-semibold tracking-tight">Hola, {{ nombre() }}</h1>
    @if (pasos().length) {
      <p class="mt-1 text-tenue">Complete estos pasos para dejar lista su empresa.</p>
      <ul class="panel mt-6 divide-y divide-linea">
        @for (p of pasos(); track p.ruta) {
          <li>
            <a [routerLink]="p.ruta" class="flex items-center gap-4 p-5 hover:bg-acento/5">
              <mat-icon [class]="p.listo ? 'text-activo!' : 'text-tenue!'" aria-hidden="true">{{
                p.listo ? 'check_circle' : 'radio_button_unchecked'
              }}</mat-icon>
              <span class="flex-1">
                <span class="block font-medium">{{ p.nombre }}</span>
                <span class="text-tenue">{{ p.detalle }}</span>
              </span>
              <span [class]="p.listo ? 'text-activo' : 'text-tenue'">{{
                p.listo ? 'Listo' : 'Pendiente'
              }}</span>
            </a>
          </li>
        }
      </ul>
    } @else {
      <p class="mt-1 text-tenue">Su cuenta está activa.</p>
    }
  `,
})
export class Inicio {
  private readonly api = inject(Api);
  private readonly sesion = inject(Sesion);
  private readonly empresa = signal<Empresa | null>(null);
  private readonly usuarios = signal<Usuario[] | null>(null);
  private readonly recursos = signal<Recurso[] | null>(null);
  protected readonly nombre = computed(() => this.sesion.datos()?.usuario.nombre.split(' ')[0]);

  protected readonly pasos = computed(() => {
    const e = this.empresa();
    const u = this.usuarios();
    const r = this.recursos();
    const simulados = r?.filter((x) => x.simulado && x.activo).length ?? 0;
    const porCotizar = r?.filter((x) => x.activo && sinPrecio(x)).length ?? 0;
    return [
      ...(e
        ? [
            {
              ruta: '/empresa',
              nombre: 'Datos de la empresa',
              detalle: 'RUC, dirección y tasas que usarán sus cotizaciones.',
              listo: !!(e.ruc && e.direccion),
            },
          ]
        : []),
      ...(u
        ? [
            {
              ruta: '/usuarios',
              nombre: 'Usuarios del equipo',
              detalle: 'Inspectores, presupuestistas e ingenieros.',
              listo: u.filter((x) => x.activo).length > 1,
            },
          ]
        : []),
      ...(r
        ? [
            {
              ruta: '/insumos',
              nombre: 'Precios de los insumos',
              detalle:
                simulados || porCotizar
                  ? `De ${r.length} insumos, ${simulados} tienen precio simulado y ${porCotizar} están por cotizar. Complételos con los de sus proveedores.`
                  : 'Todos los insumos tienen precio.',
              listo: !simulados && !porCotizar,
            },
          ]
        : []),
    ];
  });

  constructor() {
    void this.cargar();
  }

  private async cargar() {
    try {
      if (this.sesion.puede('empresa.editar')) this.empresa.set(await this.api.leer('empresa'));
      if (this.sesion.puede('usuarios.crear')) this.usuarios.set(await this.api.leer('usuarios'));
      if (this.sesion.puede('precios.editar')) this.recursos.set(await this.api.leer('recursos'));
    } catch (e) {
      this.api.avisarError(e);
    }
  }
}
