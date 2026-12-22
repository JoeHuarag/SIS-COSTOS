import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Solo el instalador usa esta conexión (propietario de las tablas).
  // La API se conecta con DATABASE_URL y un usuario sin privilegios.
  datasource: { url: process.env.DATABASE_URL_PROPIETARIO ?? '' },
});
