/**
 * Prepara la primera instalación: empresa, roles y administrador.
 * Se ejecuta en cada arranque y no hace nada si ya existe una empresa.
 * Usa el propietario de la base de datos; la API no puede crear empresas.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { KeycloakAdmin } from '../auth/keycloak-admin.js';
import { fijarContexto } from '../comun/bd.js';
import { ROL_ADMINISTRADOR, ROLES_INICIALES } from '../comun/permisos.js';
import { PrismaClient } from '../generado/prisma/client.js';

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
} finally {
  await prisma.$disconnect();
}
