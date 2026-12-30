/**
 * Prepara la primera instalación: empresa, roles y administrador.
 * Se ejecuta en cada arranque y no hace nada si ya existe una empresa.
 * Usa el propietario de la base de datos; la API no puede crear empresas.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { KeycloakAdmin } from '../auth/keycloak-admin.js';
import { fijarContexto } from '../comun/bd.js';
import { ajustarDireccion } from './direccion.js';
import { ROL_ADMINISTRADOR, ROLES_INICIALES } from '../comun/permisos.js';
import { PrismaClient } from '../generado/prisma/client.js';
import { cargarCatalogo, cargarMetrados, sumarPermisos } from './catalogo.js';
import { cargarMaestro, maestroPrimero } from './maestro.js';
import { enlazarPlano } from './lectura-plano.js';
import { ochoEspecialidades } from './ocho.js';
import { reemplazarExcel } from './reemplazos.js';

function env(nombre: string): string {
  const v = process.env[nombre]?.trim();
  if (!v) throw new Error(`Falta la variable de entorno ${nombre}`);
  return v;
}

const EMPRESA_INICIAL = '00000000-0000-4000-8000-000000000001';
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env('DATABASE_URL_PROPIETARIO') }),
});

try {
  await ajustarDireccion(env('KEYCLOAK_URL_INTERNA'), env('KC_ADMIN_CLAVE'), env('URL_PUBLICA'));

  // La primera empresa tiene un id fijo: es la señal de que ya se instaló.
  const existe = await prisma.$transaction(async (tx) => {
    await fijarContexto(tx, { empresaId: EMPRESA_INICIAL });
    return tx.empresa.count();
  });
  if (existe) {
    console.log('Instalación existente: no se modificaron datos.');
  } else {
    const persona = {
      correo: env('ADMIN_CORREO').toLowerCase(),
      nombres: env('ADMIN_NOMBRES'),
      apellidos: env('ADMIN_APELLIDOS'),
    };
    const keycloak = new KeycloakAdmin({
      keycloak: {
        urlInterna: env('KEYCLOAK_URL_INTERNA'),
        realm: 'construct-cost',
        webSecreto: '',
        adminSecreto: env('KC_CLIENTE_ADMIN_SECRETO'),
      },
    });
    // Si un intento anterior quedó a medias, la cuenta se vuelve a crear.
    const previa = await keycloak.buscar(persona.correo);
    if (previa) await keycloak.eliminar(previa);
    const keycloakId = await keycloak.crear(persona, env('ADMIN_CLAVE_TEMPORAL'), false);

    await prisma.$transaction(async (tx) => {
      await fijarContexto(tx, { empresaId: EMPRESA_INICIAL });
      await tx.empresa.create({
        data: { id: EMPRESA_INICIAL, razonSocial: env('EMPRESA_RAZON_SOCIAL') },
      });
      let rolId = '';
      for (const r of ROLES_INICIALES) {
        const id = randomUUID();
        if (r.codigo === ROL_ADMINISTRADOR) rolId = id;
        await tx.rol.create({
          data: { ...r, id, empresaId: EMPRESA_INICIAL, permisos: [...r.permisos] },
        });
      }
      const usuarioId = randomUUID();
      await tx.usuario.createMany({ data: [{ id: usuarioId, keycloakId, ...persona }] });
      await tx.membresia.create({
        data: { id: randomUUID(), empresaId: EMPRESA_INICIAL, usuarioId, rolId },
      });
    });
    console.log(`Empresa y administrador creados: ${persona.correo}`);
  }

  // Datos que agrega cada versión del sistema. Cada paso se aplica una sola
  // vez y en la misma transacción que deja constancia de él.
  await prisma.$transaction(
    async (tx) => {
      await fijarContexto(tx, { empresaId: EMPRESA_INICIAL });
      const { versionDatos } = await tx.empresa.findUniqueOrThrow({
        where: { id: EMPRESA_INICIAL },
        select: { versionDatos: true },
      });
      if (versionDatos < 2) {
        await sumarPermisos(tx, ['catalogo', 'precios']);
        await cargarCatalogo(tx, EMPRESA_INICIAL);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 2 } });
        console.log('Catálogo inicial cargado.');
      }
      if (versionDatos < 3) {
        await sumarPermisos(tx, ['comercial', 'cotizaciones']);
        await cargarMetrados(tx);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 3 } });
        console.log('Estimación por área cargada.');
      }
      if (versionDatos < 4) {
        await cargarMaestro(tx, EMPRESA_INICIAL);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 4 } });
        console.log('Catálogo maestro cargado.');
      }
      if (versionDatos < 5) {
        await reemplazarExcel(tx);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 5 } });
        console.log('Estimación por área con el catálogo maestro.');
      }
      if (versionDatos < 6) {
        await maestroPrimero(tx);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 6 } });
        console.log('Especialidades ordenadas.');
      }
      if (versionDatos < 7) {
        await sumarPermisos(tx, ['cotizaciones.aprobar']);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 7 } });
        console.log('Permiso para aprobar cotizaciones agregado.');
      }
      if (versionDatos < 8) {
        await ochoEspecialidades(tx, EMPRESA_INICIAL);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 8 } });
        console.log('Catálogo ordenado en ocho especialidades.');
      }
      if (versionDatos < 9) {
        await enlazarPlano(tx);
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 9 } });
        console.log('Partidas enlazadas con las cantidades del plano.');
      }
      if (versionDatos < 10) {
        // Las que alguien ya creó o cambió pasan a la lista de la empresa.
        const n = await tx.$executeRaw`
          UPDATE partida SET en_lista = true
          WHERE id::text IN (SELECT entidad_id FROM auditoria WHERE accion IN ('partida.crear', 'partida.editar'))`;
        await tx.empresa.update({ where: { id: EMPRESA_INICIAL }, data: { versionDatos: 10 } });
        console.log(`Partidas propias en la lista: ${n}.`);
      }
    },
    { timeout: 60_000 },
  );
} finally {
  await prisma.$disconnect();
}
