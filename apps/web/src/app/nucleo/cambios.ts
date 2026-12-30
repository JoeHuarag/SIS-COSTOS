const NOMBRES: Record<string, string> = {
  codigo: 'Código',
  razonSocial: 'Razón social',
  ruc: 'RUC',
  direccion: 'Dirección',
  representanteLegal: 'Representante legal',
  telefono: 'Teléfono',
  correo: 'Correo',
  moneda: 'Moneda',
  igv: 'IGV',
  gastosGenerales: 'Gastos generales',
  utilidad: 'Utilidad',
  nombre: 'Nombre',
  nombres: 'Nombres',
  apellidos: 'Apellidos',
  descripcion: 'Descripción',
  permisos: 'Permisos',
  rol: 'Rol',
  activo: 'Activo',
  dobleFactor: 'Doble factor',
  horasJornada: 'Horas por jornada',
  cuadrillas: 'Cuadrillas',
  tipo: 'Tipo',
  especialidad: 'Especialidad',
  especificacion: 'Especificación',
  unidad: 'Unidad',
  precio: 'Precio',
  proveedor: 'Proveedor',
  fuente: 'Fuente',
  ubicacion: 'Ubicación',
  simulado: 'Precio simulado',
  rendimiento: 'Rendimiento',
  lineas: 'APU',
  precioUnitario: 'Precio unitario',
  metodo: 'Estimación',
  metradoPlano: 'Cantidad del plano',
  metradosDelPlano: 'Metrados del plano',
  cantidadBase: 'Cantidad base',
  sugerida: 'Entra en cotizaciones nuevas',
  tipoDocumento: 'Tipo de documento',
  documento: 'Documento',
  contacto: 'Contacto',
  notas: 'Notas',
  cliente: 'Cliente',
  tipoObra: 'Tipo de obra',
  titulo: 'Título',
  condiciones: 'Condiciones',
  validezDias: 'Validez (días)',
  estado: 'Estado',
  areas: 'Área por piso (m²)',
  contingencia: 'Contingencia',
  imprevistos: 'Imprevistos',
  transporte: 'Transporte',
  descuento: 'Descuento',
  excluidas: 'Especialidades excluidas',
  costoDirecto: 'Costo directo',
  total: 'Total',
  origen: 'Copiada de',
  partidas: 'Partidas',
  preciosSimulados: 'Aprobada con precios simulados (partidas)',
};

const texto = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return 'vacío';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (Array.isArray(v)) return v.length ? v.join(', ') : 'ninguno';
  return String(v);
};

/** Campos que cambiaron, listos para mostrar. Omite los datos técnicos. */
export function describirCambios(
  anterior: Record<string, unknown> | null,
  nuevo: Record<string, unknown> | null,
): { campo: string; antes: string | null; despues: string | null }[] {
  return Object.entries(NOMBRES).flatMap(([clave, campo]) => {
    const enAntes = !!anterior && clave in anterior;
    const enNuevo = !!nuevo && clave in nuevo;
    if (!enAntes && !enNuevo) return [];
    const antes = enAntes ? texto(anterior[clave]) : null;
    const despues = enNuevo ? texto(nuevo[clave]) : null;
    return antes === despues ? [] : [{ campo, antes, despues }];
  });
}
