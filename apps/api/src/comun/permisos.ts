/**
 * Catálogo de permisos. Cada módulo nuevo agrega los suyos aquí
 * y un paso del instalador los suma a los roles existentes.
 */
export const PERMISOS = [
  { codigo: 'empresa.ver', grupo: 'Empresa', nombre: 'Ver datos de la empresa' },
  { codigo: 'empresa.editar', grupo: 'Empresa', nombre: 'Editar datos y tasas' },
  { codigo: 'usuarios.ver', grupo: 'Usuarios', nombre: 'Ver usuarios' },
  { codigo: 'usuarios.crear', grupo: 'Usuarios', nombre: 'Crear usuarios' },
  { codigo: 'usuarios.editar', grupo: 'Usuarios', nombre: 'Editar, desactivar y restablecer clave' },
  { codigo: 'roles.ver', grupo: 'Roles', nombre: 'Ver roles y permisos' },
  { codigo: 'roles.editar', grupo: 'Roles', nombre: 'Crear y editar roles' },
  { codigo: 'catalogo.ver', grupo: 'Catálogo', nombre: 'Ver partidas, sin precios' },
  { codigo: 'precios.ver', grupo: 'Catálogo', nombre: 'Ver precios, insumos y APU' },
  { codigo: 'precios.editar', grupo: 'Catálogo', nombre: 'Crear insumos y cambiar precios' },
  { codigo: 'catalogo.editar', grupo: 'Catálogo', nombre: 'Editar partidas, APU y especialidades' },
  { codigo: 'auditoria.ver', grupo: 'Auditoría', nombre: 'Ver historial de cambios' },
] as const;

export type Permiso = (typeof PERMISOS)[number]['codigo'];
export const CODIGOS_PERMISO: readonly Permiso[] = PERMISOS.map((p) => p.codigo);

export const ROL_ADMINISTRADOR = 'administrador';

/** Roles con los que nace cada empresa. */
export const ROLES_INICIALES: readonly {
  codigo: string;
  nombre: string;
  descripcion: string;
  permisos: readonly Permiso[];
}[] = [
  {
    codigo: ROL_ADMINISTRADOR,
    nombre: 'Administrador',
    descripcion: 'Acceso completo a la empresa.',
    permisos: CODIGOS_PERMISO,
  },
  {
    codigo: 'ingeniero_costos',
    nombre: 'Ingeniero de costos',
    descripcion: 'Catálogo, APU y cotizaciones, con márgenes.',
    permisos: ['empresa.ver', 'catalogo.ver', 'precios.ver', 'precios.editar', 'catalogo.editar'],
  },
  {
    codigo: 'presupuestista',
    nombre: 'Presupuestista',
    descripcion: 'Elabora cotizaciones y valida visitas.',
    permisos: ['empresa.ver', 'catalogo.ver', 'precios.ver', 'precios.editar'],
  },
  {
    codigo: 'arquitecto',
    nombre: 'Arquitecto',
    descripcion: 'Consulta y metrados.',
    permisos: ['empresa.ver', 'catalogo.ver', 'precios.ver'],
  },
  {
    codigo: 'supervisor',
    nombre: 'Supervisor',
    descripcion: 'Seguimiento de visitas y cotizaciones.',
    permisos: ['empresa.ver', 'catalogo.ver', 'precios.ver'],
  },
  {
    codigo: 'inspector',
    nombre: 'Inspector',
    descripcion: 'Visitas y metrado de campo. No ve precios ni márgenes.',
    permisos: ['catalogo.ver'],
  },
  {
    codigo: 'consulta',
    nombre: 'Usuario de consulta',
    descripcion: 'Solo lectura.',
    permisos: ['catalogo.ver', 'precios.ver'],
  },
];

/** Nadie puede otorgar permisos que no tiene. */
export function puedeOtorgar(propios: readonly string[], otorgados: readonly string[]): boolean {
  return otorgados.every((p) => propios.includes(p));
}
