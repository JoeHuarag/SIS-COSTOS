import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuditoriaController } from './auditoria/auditoria.controller.js';
import { AuthController } from './auth/auth.controller.js';
import { GuardiaAcceso } from './auth/guardia.js';
import { KeycloakAdmin } from './auth/keycloak-admin.js';
import { Oidc } from './auth/oidc.js';
import { AlmacenSesiones } from './auth/sesion.js';
import { EspecialidadesController, EspecialidadesServicio } from './catalogo/especialidades.controller.js';
import { PartidasController, PartidasServicio } from './catalogo/partidas.controller.js';
import { RecursosController, RecursosServicio } from './catalogo/recursos.controller.js';
import { UnidadesController, UnidadesServicio } from './catalogo/unidades.controller.js';
import { ClientesController, ClientesServicio } from './comercial/clientes.controller.js';
import { ProyectosController, ProyectosServicio } from './comercial/proyectos.controller.js';
import { Bd } from './comun/bd.js';
import { FiltroPrisma } from './comun/errores.js';
import { CONFIG, leerConfig } from './config.js';
import { CotizacionesController, CotizacionesServicio } from './cotizaciones/cotizaciones.controller.js';
import { EmpresaController, EmpresaServicio } from './empresa/empresa.controller.js';
import { PlanosController, PlanosServicio } from './planos/planos.controller.js';
import { RolesController, RolesServicio } from './roles/roles.controller.js';
import { SaludController } from './salud/salud.controller.js';
import { UsuariosController, UsuariosServicio } from './usuarios/usuarios.controller.js';

@Module({
  controllers: [
    AuthController,
    EmpresaController,
    UsuariosController,
    RolesController,
    AuditoriaController,
    SaludController,
    UnidadesController,
    EspecialidadesController,
    RecursosController,
    PartidasController,
    ClientesController,
    ProyectosController,
    CotizacionesController,
    PlanosController,
  ],
  providers: [
    { provide: CONFIG, useFactory: leerConfig },
    { provide: APP_GUARD, useClass: GuardiaAcceso },
    { provide: APP_FILTER, useClass: FiltroPrisma },
    Bd,
    Oidc,
    KeycloakAdmin,
    AlmacenSesiones,
    EmpresaServicio,
    RolesServicio,
    UsuariosServicio,
    UnidadesServicio,
    EspecialidadesServicio,
    RecursosServicio,
    PartidasServicio,
    ClientesServicio,
    ProyectosServicio,
    CotizacionesServicio,
    PlanosServicio,
  ],
})
export class AppModule {}
