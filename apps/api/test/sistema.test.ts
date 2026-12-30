import { randomUUID } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, env, Navegador, sql } from './cliente.js';

const CLAVE = 'Clave-de-prueba-2026';
const OTRA_EMPRESA = randomUUID();
const OTRO_ROL = randomUUID();
const OTRO_USUARIO = randomUUID();
const sufijo = Date.now();

type Rol = { id: string; codigo: string | null; version: number; permisos: string[] };
type Usuario = { id: string; correo: string };

const admin = new Navegador();
let roles: Rol[];
let empresaId: string;
const rol = (codigo: string) => roles.find((r) => r.codigo === codigo)!;

async function crearUsuario(rolId: string, nombre: string) {
  const correo = `${nombre}-${sufijo}@prueba.pe`;
  const r = await admin.api('POST', 'usuarios', {
    correo,
    nombres: nombre,
    apellidos: 'Prueba',
    rolId,
    dobleFactor: false,
  });
  expect(r.status).toBe(201);
  const { id, claveTemporal } = (await r.json()) as { id: string; claveTemporal: string };
  const navegador = new Navegador();
  await navegador.ingresar(correo, claveTemporal, CLAVE);
  return { id, correo, claveTemporal, navegador };
}

beforeAll(async () => {
  // Primera ejecución: clave temporal. Siguientes: la ya cambiada.
  await admin.ingresar(env.ADMIN_CORREO!, env.ADMIN_CLAVE_TEMPORAL!, CLAVE);
  if (!admin.csrf) await admin.ingresar(env.ADMIN_CORREO!, CLAVE);
  expect(admin.csrf).not.toBe('');
  roles = await admin.json('roles');
  empresaId = (await admin.json<{ id: string }>('empresa')).id;
  sql(
    'construct_propietario',
    `BEGIN;
     SELECT set_config('app.empresa_id', '${OTRA_EMPRESA}', true);
     INSERT INTO empresa (id, razon_social, actualizado_en) VALUES ('${OTRA_EMPRESA}', 'Ajena', now());
     INSERT INTO rol (id, empresa_id, nombre, actualizado_en) VALUES ('${OTRO_ROL}', '${OTRA_EMPRESA}', 'Ajeno', now());
     INSERT INTO usuario (id, keycloak_id, correo, nombres, apellidos, actualizado_en)
       VALUES ('${OTRO_USUARIO}', '${randomUUID()}', 'ajeno-${sufijo}@prueba.pe', 'A', 'B', now());
     INSERT INTO membresia (id, empresa_id, usuario_id, rol_id, actualizado_en)
       VALUES ('${randomUUID()}', '${OTRA_EMPRESA}', '${OTRO_USUARIO}', '${OTRO_ROL}', now());
     INSERT INTO auditoria (empresa_id, usuario, accion, entidad) VALUES ('${OTRA_EMPRESA}', 'ajeno', 'x', 'x');
     COMMIT;`,
  );
});

describe('sesión', () => {
  it('rechaza sin sesión y con una cookie inventada', async () => {
    expect((await fetch(`${BASE}/api/v1/usuarios`)).status).toBe(401);
    const r = await fetch(`${BASE}/api/v1/usuarios`, {
      headers: { cookie: '__Host-cc_sesion=inventada' },
    });
    expect(r.status).toBe(401);
  });

  it('entrega la cookie con HttpOnly, Secure y SameSite', async () => {
    const r = await fetch(`${BASE}/api/v1/auth/iniciar`, { redirect: 'manual' });
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  });

  it('exige token CSRF y origen propio para escribir', async () => {
    const sin = await admin.api('POST', 'roles', {}, { 'x-csrf-token': '' });
    expect(sin.status).toBe(403);
    const ajeno = await admin.api('POST', 'roles', {}, { origin: 'https://malo.example' });
    expect(ajeno.status).toBe(403);
  });

  it('rechaza un retorno con state alterado', async () => {
    const n = new Navegador();
    await n.pedir('/api/v1/auth/iniciar');
    const r = await n.pedir('/api/v1/auth/retorno?code=x&state=falso');
    expect(r.headers.get('location')).toBe('/ingresar?error=rechazado');
  });

  it('no ingresa con clave incorrecta', async () => {
    const n = new Navegador();
    await n.ingresar(`nadie-${sufijo}@prueba.pe`, 'incorrecta-123');
    expect(n.csrf).toBe('');
  });
});

describe('permisos', () => {
  it('el inspector no accede a nada administrativo', async () => {
    const { navegador } = await crearUsuario(rol('inspector').id, 'inspector');
    expect(navegador.csrf).not.toBe('');
    for (const ruta of ['empresa', 'usuarios', 'roles', 'auditoria'])
      expect((await navegador.api('GET', ruta)).status, ruta).toBe(403);
  });

  it('nadie otorga permisos que no tiene ni toca a quien tiene más', async () => {
    const r = await admin.api('POST', 'roles', {
      nombre: `Gestor ${sufijo}`,
      permisos: ['usuarios.ver', 'usuarios.crear', 'usuarios.editar', 'roles.ver', 'roles.editar'],
    });
    expect(r.status).toBe(201);
    const gestorRol = (await r.json()) as Rol;
    const { navegador: gestor } = await crearUsuario(gestorRol.id, 'gestor');

    const subir = await gestor.api('PUT', `roles/${gestorRol.id}`, {
      nombre: `Gestor ${sufijo}`,
      permisos: [...gestorRol.permisos, 'empresa.editar'],
      version: gestorRol.version,
    });
    expect(subir.status).toBe(403);
    const nuevoAdmin = await gestor.api('POST', 'usuarios', {
      correo: `x-${sufijo}@prueba.pe`,
      nombres: 'X',
      apellidos: 'Y',
      rolId: rol('administrador').id,
      dobleFactor: false,
    });
    expect(nuevoAdmin.status).toBe(403);
    const jefe = (await admin.json<Usuario[]>('usuarios')).find(
      (u) => u.correo === env.ADMIN_CORREO!.toLowerCase(),
    )!;
    expect((await gestor.api('PATCH', `usuarios/${jefe.id}`, { activo: false })).status).toBe(403);
    expect((await gestor.api('POST', `usuarios/${jefe.id}/restablecer-clave`)).status).toBe(403);
  });

  it('desactivar a alguien corta su sesión de inmediato', async () => {
    const { id, correo, navegador } = await crearUsuario(rol('consulta').id, 'temporal');
    expect((await navegador.api('GET', 'auth/sesion')).status).toBe(200);
    expect((await admin.api('PATCH', `usuarios/${id}`, { activo: false })).status).toBe(204);
    expect((await navegador.api('GET', 'auth/sesion')).status).toBe(401);
    const otra = new Navegador();
    const final = await otra.ingresar(correo, CLAVE);
    expect(final.search).toBe('?error=sin-acceso');
  });

  it('restablecer la clave cierra la sesión e invalida la anterior', async () => {
    const { id, correo, navegador } = await crearUsuario(rol('consulta').id, 'olvido');
    const r = await admin.api('POST', `usuarios/${id}/restablecer-clave`);
    const { claveTemporal } = (await r.json()) as { claveTemporal: string };
    expect((await navegador.api('GET', 'auth/sesion')).status).toBe(401);
    const vieja = new Navegador();
    await vieja.ingresar(correo, CLAVE);
    expect(vieja.csrf).toBe('');
    const nueva = new Navegador();
    await nueva.ingresar(correo, claveTemporal, `${CLAVE}-2`);
    expect(nueva.csrf).not.toBe('');
  });

  it('el administrador no puede desactivarse ni editar su propio rol', async () => {
    const s = await admin.json<{ usuario: { id: string } }>('auth/sesion');
    const r = await admin.api('PATCH', `usuarios/${s.usuario.id}`, { activo: false });
    expect(r.status).toBe(403);
    const a = rol('administrador');
    const e = await admin.api('PUT', `roles/${a.id}`, { nombre: 'Otro', permisos: [], version: a.version });
    expect(e.status).toBe(403);
  });
});

describe('usuarios', () => {
  it('rechaza un correo repetido y conserva la cuenta original', async () => {
    const { correo, navegador } = await crearUsuario(rol('consulta').id, 'repetido');
    const r = await admin.api('POST', 'usuarios', {
      correo,
      nombres: 'Otro',
      apellidos: 'Otro',
      rolId: rol('consulta').id,
      dobleFactor: false,
    });
    expect(r.status).toBe(409);
    expect((await navegador.api('GET', 'auth/sesion')).status).toBe(200);
  });

  it('exige configurar el doble factor antes de entrar', async () => {
    const correo = `doble-${sufijo}@prueba.pe`;
    const r = await admin.api('POST', 'usuarios', {
      correo,
      nombres: 'Doble',
      apellidos: 'Factor',
      rolId: rol('consulta').id,
      dobleFactor: true,
    });
    const { claveTemporal } = (await r.json()) as { claveTemporal: string };
    const n = new Navegador();
    const final = await n.ingresar(correo, claveTemporal, CLAVE);
    expect(final.href).toContain('CONFIGURE_TOTP');
    expect(n.csrf).toBe('');
  });

  it('rechaza campos que no existen', async () => {
    const r = await admin.api('PATCH', `usuarios/${randomUUID()}`, { empresaId: OTRA_EMPRESA });
    expect(r.status).toBe(400);
  });
});

describe('empresa', () => {
  const datos = { razonSocial: 'Prueba', moneda: 'PEN', igv: '18.00', gastosGenerales: '10', utilidad: '8.5', horasJornada: '8' };

  it('guarda decimales exactos y rechaza una versión vieja', async () => {
    const { version } = await admin.json<{ version: number }>('empresa');
    const ok = await admin.api('PUT', 'empresa', { ...datos, version });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ utilidad: '8.5', version: version + 1 });
    expect((await admin.api('PUT', 'empresa', { ...datos, version })).status).toBe(409);
  });

  it.each([{ igv: '101' }, { igv: '-1' }, { igv: 18 }, { utilidad: '8.555' }, { horasJornada: '0' }, { horasJornada: '25' }, { ruc: '20131312954' }])(
    'rechaza %o',
    async (malo) => {
      const r = await admin.api('PUT', 'empresa', { ...datos, version: 1, ...malo });
      expect(r.status).toBe(400);
    },
  );

  it('registra el cambio en el historial', async () => {
    const { registros } = await admin.json<{ registros: { accion: string; usuario: string }[] }>(
      'auditoria',
    );
    const r = registros.find((x) => x.accion === 'empresa.editar');
    expect(r?.usuario).toContain('admin@prueba.pe');
  });
});

describe('catálogo', () => {
  type Recurso = {
    id: string;
    tipo: string;
    nombre: string;
    unidadId: string;
    precio: string;
    simulado: boolean;
    activo: boolean;
    version: number;
    usos: number;
  };
  type Partida = {
    id: string;
    codigo: string;
    nombre: string;
    especialidadId: string;
    unidadId: string;
    version: number;
    precioUnitario: string;
    simulado: boolean;
    porTipo: Record<string, string>;
    lineas: { recursoId: string; cantidad: string; parcial: string }[];
  };
  type Especialidad = { id: string; codigo: string; padreId: string | null; version: number; partidas: number };
  let recursos: Recurso[];
  let especialidad: Especialidad;
  let unidadId: string;

  const nuevoRecurso = async (datos: object) => {
    const r = await admin.api('POST', 'recursos', { unidadId, simulado: false, tipo: 'MATERIAL', ...datos });
    expect(r.status).toBe(201);
    return (await r.json()) as Recurso;
  };
  const linea = (recursoId: string, valor: string, modo = 'CANTIDAD', desperdicio = '0') => ({
    recursoId,
    modo,
    valor,
    desperdicio,
  });
  const cuerpo = (lineas: object[], mas: object = {}) => ({
    especialidadId: especialidad.id,
    unidadId,
    nombre: 'Partida de prueba',
    lineas,
    ...mas,
  });

  beforeAll(async () => {
    recursos = await admin.json('recursos');
    const e = await admin.api('POST', 'especialidades', { codigo: `T${sufijo % 1e8}`, nombre: 'Prueba' });
    expect(e.status).toBe(201);
    especialidad = { ...((await e.json()) as Especialidad) };
    unidadId = recursos[0]!.unidadId;
  });

  it('carga el Excel una sola vez, marcado como simulado', async () => {
    const iniciales = sql(
      'construct_propietario',
      `SELECT set_config('app.empresa_id', '${empresaId}', false) \\g /dev/null
       SELECT count(*), bool_and(simulado) FROM precio_recurso WHERE usuario = 'Instalación' AND fuente = 'Excel de referencia'`,
    );
    expect(iniciales).toBe('47|t');
    const partidas = await admin.json<Partida[]>('partidas');
    const ladrillo = partidas.find((p) => p.nombre === 'Muro de ladrillo de soga');
    expect(ladrillo).toMatchObject({ codigo: '09.01', precioUnitario: '83.25', simulado: true });
    const lista = await admin.json<Especialidad[]>('especialidades');
    expect(lista.filter((e) => /^\d\d$/.test(e.codigo))).toHaveLength(27);
  });

  it('carga el catálogo maestro una sola vez y señala lo que falta cotizar', async () => {
    const partidas = await admin.json<(Partida & { porCotizar: boolean })[]>('partidas');
    const maestro = partidas.filter((p) => p.codigo.startsWith('CM'));
    expect(maestro).toHaveLength(369);
    expect(maestro.filter((p) => !p.porCotizar)).toHaveLength(156);
    const buscar = (codigo: string) => maestro.find((p) => p.codigo === codigo);
    expect(buscar('CM02.03.01')).toMatchObject({ precioUnitario: '406.00', porCotizar: false });
    expect(buscar('CM03.07.07')).toMatchObject({ precioUnitario: '53.18', porCotizar: true });
  });

  it('recalcula las partidas al cambiar un precio y guarda el historial', async () => {
    const r = await nuevoRecurso({ nombre: `Bloque ${sufijo}`, precio: '1.005' });
    const mo = await nuevoRecurso({ nombre: `Operario ${sufijo}`, tipo: 'MANO_OBRA', precio: '20' });
    const h = await nuevoRecurso({ nombre: `Herramientas ${sufijo}`, tipo: 'HERRAMIENTA', precio: '0' });
    const creada = await admin.api(
      'POST',
      'partidas',
      cuerpo([linea(r.id, '40', 'CANTIDAD', '5'), linea(mo.id, '2', 'CUADRILLA'), linea(h.id, '3', 'PORCENTAJE_MO')], {
        rendimiento: '25',
      }),
    );
    expect(creada.status).toBe(201);
    const p = (await creada.json()) as Partida;
    // 42 × 1.005 + 0.64 hh × 20 + 3 % de 12.80 = 55.394
    expect(p).toMatchObject({ codigo: `${especialidad.codigo}.01`, precioUnitario: '55.39', simulado: false });

    const cambio = await admin.api('PUT', `recursos/${r.id}`, {
      tipo: r.tipo,
      nombre: r.nombre,
      unidadId,
      precio: '2',
      simulado: false,
      activo: true,
      version: r.version,
    });
    expect(await cambio.json()).toMatchObject({ precio: '2', usos: 1 });
    expect((await admin.json<Partida>(`partidas/${p.id}`)).precioUnitario).toBe('97.18');
    const precios = await admin.json<{ precio: string }[]>(`recursos/${r.id}/precios`);
    expect(precios.map((x) => x.precio)).toEqual(['2', '1.005']);
  });

  it('cada partida puede tener su jornada, de 1 a 8 horas', async () => {
    const mo = await nuevoRecurso({ nombre: `Peón ${sufijo}`, tipo: 'MANO_OBRA', precio: '20' });
    const lineas = [{ recursoId: mo.id, modo: 'CUADRILLA', valor: '1', desperdicio: '0' }];
    const con = (horasJornada: unknown) =>
      admin.api('POST', 'partidas', cuerpo(lineas, { rendimiento: '10', horasJornada }));
    for (const [horas, precio, jornada] of [[null, '16.00', '8'], [4, '8.00', '4'], [1, '2.00', '1']] as const) {
      const r = await con(horas);
      expect(r.status).toBe(201);
      expect(await r.json()).toMatchObject({ precioUnitario: precio, horasJornada: jornada, jornadaEmpresa: '8' });
    }
    for (const malo of [0, 9, 1.5, '4']) expect((await con(malo)).status).toBe(400);
  });

  it('la lista tiene solo las partidas agregadas; el catálogo las conserva', async () => {
    type P = { id: string; enLista: boolean };
    const buscar = async (id: string) => (await admin.json<P[]>('partidas')).find((x) => x.id === id);
    const { id } = (await (await admin.api('POST', 'partidas', cuerpo([]))).json()) as P;
    expect(await buscar(id)).toMatchObject({ enLista: true });
    const { navegador } = await crearUsuario(rol('consulta').id, 'consulta-lista');
    expect((await navegador.api('DELETE', `partidas/${id}/lista`)).status).toBe(403);
    expect((await admin.api('DELETE', `partidas/${id}/lista`)).status).toBe(204);
    expect(await buscar(id)).toMatchObject({ enLista: false });
    const editada = await admin.api('PUT', `partidas/${id}`, cuerpo([], { activo: true, version: 1 }));
    expect(await editada.json()).toMatchObject({ enLista: true });
  });

  it('no acepta importes enviados por el navegador', async () => {
    const r = await admin.api('POST', 'partidas', cuerpo([], { precioUnitario: '1' }));
    expect(r.status).toBe(400);
  });

  it('actualiza la mano de obra con CAPECO, o avisa sin cambiar nada', async () => {
    const { navegador } = await crearUsuario(rol('consulta').id, 'consulta-capeco');
    expect((await navegador.api('POST', 'recursos/capeco')).status).toBe(403);
    type R = { nombre: string; tipo: string; precio: string; fuente: string | null };
    const precios = async () =>
      (await admin.json<R[]>('recursos')).filter((x) => x.tipo === 'MANO_OBRA').map((x) => [x.nombre, x.precio]);
    const antes = await precios();
    const r = await admin.api('POST', 'recursos/capeco');
    // Depende de la web de CAPECO: sin ella, 422 y los precios intactos.
    expect([200, 422]).toContain(r.status);
    const c = r.ok ? ((await r.json()) as { categorias: { nombre: string; ahora: string }[] }).categorias : [];
    if (r.ok) expect(c.map((x) => x.nombre)).toEqual(['Operario', 'Oficial', 'Peón']);
    const nuevos = new Map(c.map((x) => [x.nombre, x.ahora]));
    expect((await precios()).map(([n, p]) => [n, Number(p)])).toEqual(
      antes.map(([n, p]) => [n, Number(nuevos.get(n!) ?? p)]),
    );
  }, 60_000);

  it('dos ediciones simultáneas: solo una se guarda, sin líneas mezcladas', async () => {
    const [a, b] = recursos;
    const p = (await (await admin.api('POST', 'partidas', cuerpo([linea(a!.id, '1')]))).json()) as Partida;
    const editar = (id: string) =>
      admin.api('PUT', `partidas/${p.id}`, cuerpo([linea(id, '7')], { activo: true, version: p.version }));
    const estados = (await Promise.all([editar(a!.id), editar(b!.id)])).map((r) => r.status);
    expect(estados.sort()).toEqual([200, 409]);
    expect((await admin.json<Partida>(`partidas/${p.id}`)).lineas).toHaveLength(1);
  });

  it('rechaza APU incoherentes', async () => {
    const mo = recursos.find((r) => r.tipo === 'MANO_OBRA')!;
    const [a] = recursos.filter((r) => r.tipo === 'MATERIAL');
    const malos: [object, number][] = [
      [cuerpo([linea(a!.id, '1'), linea(a!.id, '2')]), 400],
      [cuerpo([linea(mo.id, '3', 'PORCENTAJE_MO')]), 400],
      [cuerpo([linea(mo.id, '1', 'CUADRILLA')]), 400],
      [cuerpo([], { rendimiento: '0' }), 400],
      [cuerpo([linea(a!.id, '-1')]), 400],
      [cuerpo([linea(a!.id, '1', 'CANTIDAD', '101')]), 400],
      [cuerpo([linea(randomUUID(), '1')]), 404],
      [cuerpo([], { especialidadId: randomUUID() }), 404],
    ];
    for (const [malo, estado] of malos)
      expect((await admin.api('POST', 'partidas', malo)).status, JSON.stringify(malo)).toBe(estado);
  });

  it('ordena el catálogo en ocho especialidades y ubica dentro las del Excel', async () => {
    const lista = await admin.json<(Especialidad & { nombre: string })[]>('especialidades');
    const principales = lista.filter((e) => !e.padreId && e.codigo.startsWith('CM'));
    expect(principales.map((e) => `${e.codigo} ${e.nombre}`)).toEqual([
      'CM01 Obras provisionales y trabajos preliminares',
      'CM02 Estructuras',
      'CM03 Arquitectura',
      'CM04 Instalaciones sanitarias',
      'CM05 Instalaciones eléctricas',
      'CM06 Instalaciones mecánicas',
      'CM07 Instalaciones de gas',
      'CM08 Comunicaciones y sistemas especiales',
    ]);
    expect(lista.filter((e) => !e.padreId && /^\d\d$/.test(e.codigo))).toEqual([]);
    const partidas = await admin.json<Partida[]>('partidas');
    const de = (codigo: string) => {
      const e = lista.find((x) => x.codigo === codigo)!;
      const grupo = new Set([e.id, ...lista.filter((x) => x.padreId === e.id).map((x) => x.id)]);
      return partidas.filter((p) => grupo.has(p.especialidadId)).map((p) => p.codigo);
    };
    expect(de('CM02')).toEqual(expect.arrayContaining(['CM02.03.01', '04.01', '07.01']));
    expect(de('CM06')).toHaveLength(13);
    expect(de('CM06')).toContain('CM06.02.01');
  });

  it('duplica una especialidad con sus APU, independientes del original', async () => {
    const lista = await admin.json<Especialidad[]>('especialidades');
    const origen = lista.find((e) => e.codigo === '09')!;
    const codigo = `D${sufijo % 1e8}`;
    const r = await admin.api('POST', `especialidades/${origen.id}/duplicar`, { codigo, nombre: 'Copia' });
    expect(r.status).toBe(201);
    const { id } = (await r.json()) as Especialidad;
    const partidas = await admin.json<Partida[]>('partidas');
    const de = (e: string) => partidas.filter((p) => p.especialidadId === e).map((p) => p.precioUnitario);
    expect(de(id)).toHaveLength(origen.partidas);
    expect(de(id)).toEqual(de(origen.id));
  });

  it('no permite ciclos ni tres niveles de especialidades', async () => {
    const lista = await admin.json<Especialidad[]>('especialidades');
    const hija = lista.find((e) => e.padreId)!;
    const datos = { codigo: especialidad.codigo, nombre: 'Prueba', activo: true, version: especialidad.version };
    for (const padreId of [especialidad.id, hija.id])
      expect((await admin.api('PUT', `especialidades/${especialidad.id}`, { ...datos, padreId })).status).toBe(400);
  });

  it('no borra una unidad en uso', async () => {
    expect((await admin.api('DELETE', `unidades/${unidadId}`)).status).toBe(409);
  });

  it('el inspector ve las partidas pero ningún precio', async () => {
    const { navegador } = await crearUsuario(rol('inspector').id, 'inspector-catalogo');
    const lista = await navegador.json<Partida[]>('partidas');
    expect(lista.length).toBeGreaterThanOrEqual(67);
    const uno = await navegador.json<Partida>(`partidas/${lista[0]!.id}`);
    for (const p of [...lista, uno])
      for (const campo of ['precioUnitario', 'porTipo', 'lineas', 'simulado']) expect(p).not.toHaveProperty(campo);
    expect((await navegador.api('GET', 'recursos')).status).toBe(403);
    expect((await navegador.api('GET', `recursos/${recursos[0]!.id}/precios`)).status).toBe(403);
    expect((await navegador.api('POST', 'partidas', cuerpo([]))).status).toBe(403);
  });

  it('el historial de precios no se puede alterar ni leer desde otra empresa', () => {
    expect(() => sql('construct_app', 'DELETE FROM precio_recurso')).toThrow(/permission denied/);
    expect(() => sql('construct_app', 'UPDATE precio_recurso SET precio = 0')).toThrow(/permission denied/);
    const ajeno = `SELECT set_config('app.empresa_id', '${OTRA_EMPRESA}', false) \\g /dev/null\n`;
    for (const t of ['unidad', 'especialidad', 'recurso', 'precio_recurso', 'partida', 'apu_linea', 'cliente', 'proyecto', 'cotizacion', 'cotizacion_seccion', 'cotizacion_partida']) {
      expect(sql('construct_app', `SELECT count(*) FROM ${t}`), t).toBe('0');
      expect(sql('construct_app', `${ajeno} SELECT count(*) FROM ${t}`), t).toBe('0');
    }
  });
});

describe('cotizaciones', () => {
  type Partida = {
    id: string;
    seccionId: string;
    origenId: string | null;
    codigo: string;
    nombre: string;
    incluida: boolean;
    metradoManual: string | null;
    precioManual: string | null;
  };
  type Cotizacion = {
    id: string;
    numero: string;
    version: number;
    estado: string;
    areas: string[];
    margenes: Record<string, string> | null;
    secciones: { id: string; codigo: string; padreId: string | null; incluida: boolean }[];
    partidas: Partida[];
    calculo: Record<string, string> & {
      partidas: Record<string, { metrado: string; precioUnitario: string; parcial: string }>;
      secciones: Record<string, { total: string }>;
    };
  };
  let proyectoId: string;
  let base: Cotizacion;

  const crear = async (areas: string[]) => {
    const r = await admin.api('POST', 'cotizaciones', { proyectoId, areas });
    expect(r.status).toBe(201);
    return (await r.json()) as Cotizacion;
  };
  const cuerpo = (c: Cotizacion, mas: object = {}) => ({
    version: c.version,
    areas: c.areas,
    margenes: c.margenes,
    secciones: c.secciones.map(({ id, incluida }) => ({ id, incluida })),
    partidas: c.partidas.map(({ id, incluida, nombre, metradoManual, precioManual }) => ({
      id,
      incluida,
      nombre,
      metradoManual,
      precioManual,
    })),
    ...mas,
  });
  const guardar = async (c: Cotizacion, mas: object = {}) => {
    const r = await admin.api('PUT', `cotizaciones/${c.id}`, cuerpo(c, mas));
    expect(r.status, await r.clone().text()).toBe(200);
    return (await r.json()) as Cotizacion;
  };
  const cambiar = (c: Cotizacion, nombre: string, cambio: Partial<Partida>) =>
    cuerpo({ ...c, partidas: c.partidas.map((p) => (p.nombre === nombre ? { ...p, ...cambio } : p)) }).partidas;
  const partida = (c: Cotizacion, nombre: string) => c.partidas.find((p) => p.nombre === nombre)!;

  beforeAll(async () => {
    const cliente = await admin.api('POST', 'clientes', { nombre: `Cliente ${sufijo}` });
    expect(cliente.status).toBe(201);
    const p = await admin.api('POST', 'proyectos', {
      clienteId: ((await cliente.json()) as { id: string }).id,
      nombre: `Vivienda ${sufijo}`,
      tipoObra: 'OBRA_NUEVA',
    });
    expect(p.status).toBe(201);
    proyectoId = ((await p.json()) as { id: string }).id;
    const { version, ...e } = await admin.json<Record<string, string>>('empresa');
    const { razonSocial, moneda, igv, horasJornada } = e;
    const r = await admin.api('PUT', 'empresa', {
      razonSocial,
      moneda,
      igv,
      horasJornada,
      gastosGenerales: '10',
      utilidad: '8',
      version,
    });
    expect(r.status).toBe(200);
    base = await crear(['100', '100', '100']);
  });

  it('valida el documento del cliente', async () => {
    const malo = { nombre: 'Uno', tipoDocumento: 'RUC', documento: '20131312954' };
    expect((await admin.api('POST', 'clientes', malo)).status).toBe(400);
    expect((await admin.api('POST', 'clientes', { nombre: 'Dos', documento: '12345678' })).status).toBe(400);
  });

  it('una cotización nueva usa el catálogo maestro: 3 pisos de 100 m²', () => {
    expect(base.numero).toMatch(/^COT-\d{4}-\d{4}$/);
    expect(base.partidas.filter((p) => p.incluida)).toHaveLength(41);
    expect(base.calculo).toMatchObject({ costoDirecto: '393157.73', total: '547432.82', porM2: '1824.78' });
  });

  it('si falta cotizar un insumo entra la partida anterior, y al completarlo la nueva', async () => {
    const seccionDe = (c: Cotizacion, codigo: string) =>
      c.secciones.find((s) => s.id === c.partidas.find((p) => p.codigo === codigo)?.seccionId)?.codigo;
    expect(seccionDe(base, '16.01')).toBe('CM03.07');
    expect(seccionDe(base, 'CM03.07.07')).toBeUndefined();
    type R = Record<string, unknown> & { id: string; nombre: string; version: number };
    const poner = async (precio: string) => {
      const r = (await admin.json<R[]>('recursos')).find((x) => x.nombre.startsWith('Materiales: Ventana corrediza'))!;
      const { tipo, nombre, unidadId, activo, version } = r;
      const cuerpoR = { tipo, nombre, unidadId, activo, version, simulado: false, precio };
      expect((await admin.api('PUT', `recursos/${r.id}`, cuerpoR)).status).toBe(200);
    };
    await poner('300');
    const c = await crear(['100', '100', '100']);
    await poner('0');
    expect(seccionDe(c, 'CM03.07.07')).toBe('CM03.07');
    expect(seccionDe(c, '16.01')).toBeUndefined();
    expect(c.partidas.find((p) => p.codigo === 'CM03.07.07')!.incluida).toBe(true);
  });

  it('guarda metrado y precio manuales, y recalcula en el servidor', async () => {
    const c = await guardar(base, {
      partidas: cambiar(base, "Concreto en zapatas, f'c 210", { metradoManual: '12.5', precioManual: '450' }),
    });
    const { id } = partida(c, "Concreto en zapatas, f'c 210");
    expect(c.calculo.partidas[id]).toMatchObject({ metrado: '12.500', precioUnitario: '450.00', parcial: '5625.00' });
    expect(c.calculo.costoDirecto).toBe('398782.73');
    base = await guardar(c, { partidas: cambiar(c, "Concreto en zapatas, f'c 210", { metradoManual: null, precioManual: null }) });
    expect(base.calculo.total).toBe('547432.82');
  });

  it('apagar Arquitectura apaga sus subespecialidades', async () => {
    const arquitectura = base.secciones.find((x) => x.codigo === 'CM03')!;
    const antes = base.calculo.secciones[arquitectura.id]!.total;
    const c = await guardar(base, {
      secciones: base.secciones.map(({ id, incluida }) => ({ id, incluida: id === arquitectura.id ? false : incluida })),
    });
    expect(Number(c.calculo.costoDirecto)).toBeCloseTo(393157.73 - Number(antes), 2);
    base = await guardar(c, { secciones: base.secciones.map(({ id }) => ({ id, incluida: true })) });
  });

  it('cambiar el catálogo no altera la cotización hasta que se pide', async () => {
    type R = Record<string, unknown> & { id: string; nombre: string; version: number; precio: string };
    const acero = (await admin.json<R[]>('recursos')).find((r) => r.nombre === 'Acero corrugado grado 60')!;
    const { tipo, nombre, unidadId, activo } = acero;
    const nuevo = String(Number(acero.precio) + 1);
    const poner = async (precio: string, version: number) =>
      (await (
        await admin.api('PUT', `recursos/${acero.id}`, { tipo, nombre, unidadId, activo, simulado: false, precio, version })
      ).json()) as R;
    const editado = await poner(nuevo, acero.version);

    expect((await admin.json<Cotizacion>(`cotizaciones/${base.id}`)).calculo.total).toBe('547432.82');
    const vista = await admin.json<{ antes: string; despues: string; partidas: { nombre: string }[] }>(
      `cotizaciones/${base.id}/actualizacion`,
    );
    expect(vista.antes).toBe('547432.82');
    const afectadas = vista.partidas.map((p) => p.nombre);
    expect(afectadas).toContain('Acero corrugado fy = 4,200 kg/cm², grado 60');
    expect(afectadas).not.toContain('Solado, mezcla 1:12, e = 4"');

    const copia = (await (await admin.api('POST', `cotizaciones/${base.id}/duplicar`)).json()) as Cotizacion;
    expect(copia.calculo.total).toBe('547432.82');
    const r = await admin.api('POST', `cotizaciones/${copia.id}/actualizacion`, { version: copia.version });
    expect(((await r.json()) as Cotizacion).calculo.total).toBe(vista.despues);
    expect((await admin.json<Cotizacion>(`cotizaciones/${base.id}`)).calculo.total).toBe('547432.82');
    await poner(acero.precio, editado.version);
    const repuesto = await admin.json<{ partidas: unknown[] }>(`cotizaciones/${base.id}/actualizacion`);
    expect(repuesto.partidas).toHaveLength(0);
  });

  it('agrega partidas propias y del catálogo, y quita una', async () => {
    const seccion = base.secciones.find((x) => x.codigo === 'CM07')!;
    const propia = { seccionId: seccion.id, nombre: 'Red de gas', unidad: 'gb', precio: '1500.5', metrado: '2' };
    let r = await admin.api('POST', `cotizaciones/${base.id}/partidas`, { version: base.version, ...propia });
    expect(r.status).toBe(201);
    let c = (await r.json()) as Cotizacion;
    const gas = partida(c, 'Red de gas');
    expect(gas.codigo).toBe('CM07.X1');
    expect(c.calculo.partidas[gas.id]!.parcial).toBe('3001.00');

    const muro = partida(base, 'Muro de soga, ladrillo King Kong 18 huecos, mortero 1:4');
    r = await admin.api('POST', `cotizaciones/${base.id}/partidas`, { version: c.version, catalogoIds: [muro.origenId] });
    c = (await r.json()) as Cotizacion;
    expect(c.partidas.filter((p) => p.origenId === muro.origenId)).toHaveLength(2);
    const maestra = (await admin.json<{ id: string; codigo: string }[]>('partidas')).find((p) => p.codigo === 'CM08.02.06')!;
    r = await admin.api('POST', `cotizaciones/${base.id}/partidas`, { version: c.version, catalogoIds: [maestra.id] });
    c = (await r.json()) as Cotizacion;
    const switch24 = c.partidas.find((p) => p.codigo === 'CM08.02.06')!;
    expect(c.calculo.partidas[switch24.id]!.precioUnitario).toBe('762.18');
    const hija = c.secciones.find((x) => x.id === switch24.seccionId)!;
    expect(c.secciones.find((x) => x.id === hija.padreId)?.codigo).toBe('CM08');
    for (const p of c.partidas.filter((x) => !base.partidas.some((y) => y.id === x.id))) {
      r = await admin.api('DELETE', `cotizaciones/${base.id}/partidas/${p.id}?version=${c.version}`);
      expect(r.status).toBe(200);
      c = (await r.json()) as Cotizacion;
    }
    expect(c.calculo.total).toBe('547432.82');
    base = c;
  });

  it('una versión vieja no pisa cambios ajenos', async () => {
    const estados = await Promise.all(
      ['1', '2'].map(async (x) => (await admin.api('PUT', `cotizaciones/${base.id}`, cuerpo(base, { titulo: x }))).status),
    );
    expect(estados.sort()).toEqual([200, 409]);
    base = await admin.json(`cotizaciones/${base.id}`);
  });

  it('numera sin repetir aunque se creen a la vez', async () => {
    const varias = await Promise.all(Array.from({ length: 5 }, () => crear(['50'])));
    expect(new Set(varias.map((c) => c.numero)).size).toBe(5);
  });

  it('rechaza datos imposibles y partidas de otra cotización', async () => {
    const otra = await crear(['80']);
    const malos: [object, number][] = [
      [{ areas: ['0'] }, 400],
      [{ areas: ['0.00'] }, 400],
      [{ areas: [] }, 400],
      [{ margenes: { ...base.margenes, igv: '101' } }, 400],
      [{ margenes: { ...base.margenes, descuentoModo: 'PORCENTAJE', descuento: '101' } }, 400],
      [{ margenes: { ...base.margenes, descuentoModo: 'MONTO', descuento: '99999999' } }, 400],
      [{ partidas: cambiar(base, 'Solado, mezcla 1:12, e = 4"', { metradoManual: '-1' }) }, 400],
      [{ partidas: cambiar(base, 'Solado, mezcla 1:12, e = 4"', { metradoManual: '1.0001' }) }, 400],
      [{ partidas: cuerpo(otra).partidas }, 404],
      [{ secciones: cuerpo(otra).secciones }, 404],
      [{ total: '1' }, 400],
    ];
    for (const [malo, estado] of malos)
      expect((await admin.api('PUT', `cotizaciones/${base.id}`, cuerpo(base, malo))).status, JSON.stringify(malo).slice(0, 90)).toBe(estado);
    const { version } = await admin.json<Cotizacion>(`cotizaciones/${base.id}`);
    expect(version).toBe(base.version);
  });

  it('una anulada no se edita, pero se puede reactivar', async () => {
    const c = await crear(['60']);
    let r = await admin.api('PUT', `cotizaciones/${c.id}/estado`, { estado: 'ANULADA', version: c.version });
    const anulada = (await r.json()) as Cotizacion;
    expect(anulada.estado).toBe('ANULADA');
    expect((await admin.api('PUT', `cotizaciones/${c.id}`, cuerpo(anulada))).status).toBe(409);
    r = await admin.api('PUT', `cotizaciones/${c.id}/estado`, { estado: 'BORRADOR', version: anulada.version });
    expect(r.status).toBe(200);
  });

  it('una aprobada queda fija, también en la base de datos, y se corrige con otra versión', async () => {
    let c = await crear(['50']);
    // Las de metrado cero quedan a criterio de la persona.
    c = await guardar(c, {
      partidas: cuerpo(c).partidas.map((p) => ({
        ...p,
        incluida: p.incluida && Number(c.calculo.partidas[p.id]!.metrado) > 0,
      })),
    });
    const ruta = `cotizaciones/${c.id}`;
    const aprobar = (n: Navegador, mas: object) => n.api('POST', `${ruta}/aprobar`, { version: c.version, ...mas });
    const activa = c.partidas.find((p) => Number(c.calculo.partidas[p.id]!.parcial) > 0)!;
    c = await guardar(c, {
      condiciones: 'Adelanto 50 %',
      validezDias: 20,
      partidas: cambiar(c, activa.nombre, { metradoManual: '0' }),
    });
    let r = await aprobar(admin, { aceptaSimulados: true });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain(activa.nombre);
    c = await guardar(c, { partidas: cambiar(c, activa.nombre, { metradoManual: '7' }) });
    expect((await admin.api('POST', `${ruta}/version`)).status).toBe(409);
    const { navegador: presupuestista } = await crearUsuario(rol('presupuestista').id, 'presupuestista-ap');
    expect((await aprobar(presupuestista, { aceptaSimulados: true })).status).toBe(403);
    expect((await aprobar(admin, { version: c.version - 1, aceptaSimulados: true })).status).toBe(409);
    r = await aprobar(admin, {});
    expect(r.status).toBe(400);
    expect(await r.text()).toContain('simulados');
    r = await aprobar(admin, { aceptaSimulados: true });
    expect(r.status, await r.clone().text()).toBe(200);
    const a = (await r.json()) as Cotizacion & { condiciones: string; aprobadoPor: string };
    expect(a).toMatchObject({ estado: 'APROBADA', condiciones: 'Adelanto 50 %', validezDias: 20 });
    expect(a.aprobadoPor).toBeTruthy();
    expect(a.calculo.total).toBe(c.calculo.total);

    const v = { version: a.version };
    for (const [metodo, sub, datos] of [
      ['PUT', '', cuerpo(a)],
      ['PUT', '/estado', { ...v, estado: 'ANULADA' }],
      ['POST', '/aprobar', { ...v, aceptaSimulados: true }],
      ['POST', '/actualizacion', v],
      ['DELETE', `?version=${a.version}`, undefined],
      ['POST', '/partidas', { ...v, nombre: 'Partida extra', seccionId: a.secciones[0]!.id, unidad: 'und', metrado: '1', precio: '1' }],
    ] as const)
      expect((await admin.api(metodo, ruta + sub, datos)).status, sub).toBe(409);
    for (const usuario of ['construct_app', 'construct_propietario'] as const)
      for (const orden of [
        `UPDATE cotizacion SET total = 1 WHERE id = '${c.id}'`,
        `UPDATE cotizacion SET estado = 'BORRADOR', aprobado_por = NULL, aprobado_en = NULL, emision = NULL WHERE id = '${c.id}'`,
        `UPDATE cotizacion_partida SET precio_manual = 1 WHERE cotizacion_id = '${c.id}'`,
        `DELETE FROM cotizacion WHERE id = '${c.id}'`,
        `DELETE FROM cotizacion_partida WHERE cotizacion_id = '${c.id}'`,
        `UPDATE cotizacion_seccion SET incluida = false WHERE cotizacion_id = '${c.id}'`,
      ])
        expect(
          () => sql(usuario, `BEGIN; SELECT set_config('app.empresa_id', '${empresaId}', true); ${orden}; COMMIT;`),
          `${usuario}: ${orden}`,
        ).toThrow(/no se puede modificar/);

    // Renombrar la obra no cambia lo que ya se aprobó.
    const excel = async (id: string) => {
      const d = await admin.api('GET', `cotizaciones/${id}/excel`);
      expect(d.status).toBe(200);
      return strFromU8(unzipSync(new Uint8Array(await d.arrayBuffer()))['xl/worksheets/sheet1.xml']!);
    };
    const antes = await excel(c.id);
    expect(antes).toContain(`<v>${a.calculo.total}</v>`);
    type Proyecto = { id: string; clienteId: string; nombre: string; tipoObra: string; version: number };
    const p = (await admin.json<Proyecto[]>('proyectos')).find((x) => x.id === proyectoId)!;
    const { clienteId, tipoObra } = p;
    const nombrar = (nombre: string, version: number) =>
      admin.api('PUT', `proyectos/${p.id}`, { clienteId, tipoObra, nombre, version, activo: true });
    expect((await nombrar('=1+1', p.version)).status).toBe(200);
    expect(await excel(c.id)).toBe(antes);

    r = await admin.api('POST', `${ruta}/version`);
    expect(r.status).toBe(201);
    const v2 = (await r.json()) as Cotizacion;
    expect(v2).toMatchObject({ numero: `${a.numero}-V2`, estado: 'BORRADOR', revision: 2, aprobadoPor: null });
    expect(v2.calculo.total).toBe(a.calculo.total);
    // El texto que parece fórmula se escribe como texto.
    expect(await excel(v2.id)).toMatch(/t="inlineStr"><is><t[^>]*>=1\+1</);
    expect((await nombrar(p.nombre, p.version + 1)).status).toBe(200);
    expect((await admin.api('POST', `${ruta}/version`)).status).toBe(409);
    await guardar(v2, { areas: ['80'] });
    expect((await admin.json<Cotizacion>(ruta)).calculo).toEqual(a.calculo);

    r = await admin.api('GET', `${ruta}/pdf`);
    expect(r.headers.get('content-disposition')).toBe(`attachment; filename="${a.numero}.pdf"`);
    const resumido = await r.text();
    expect(resumido.startsWith('%PDF-')).toBe(true);
    r = await admin.api('GET', `${ruta}/pdf?detalle=1`);
    expect(r.headers.get('content-disposition')).toContain('-detallado.pdf');
    expect((await r.text()).length).toBeGreaterThan(resumido.length);
    const { navegador: supervisor } = await crearUsuario(rol('supervisor').id, 'supervisor-ap');
    for (const tipo of ['pdf', 'excel']) expect((await supervisor.api('GET', `${ruta}/${tipo}`)).status).toBe(403);
  });

  it('mide un plano y cotiza con sus áreas', async () => {
    const subir = (cuerpo: BodyInit, nombre = 'casa.pdf', n = admin, proyecto = proyectoId) =>
      n.pedir(`/api/v1/planos?${new URLSearchParams({ proyectoId: proyecto, nombre })}`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-csrf-token': n.csrf },
        body: cuerpo,
      });
    const contenido = `%PDF-1.7 ${'x'.repeat(20 * 1024 * 1024)}`;
    let r = await subir(contenido);
    expect(r.status).toBe(201);
    type P = { id: string; version: number; areas: string[]; pendientes: string[]; tipo: string };
    let p = (await r.json()) as P;
    expect(p).toMatchObject({ tipo: 'application/pdf', areas: [], version: 1 });
    r = await admin.api('GET', `planos/${p.id}/archivo`);
    expect(r.headers.get('content-disposition')).toContain('attachment');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await r.text()).toBe(contenido);

    expect((await subir('<html><script>alert(1)</script>')).status).toBe(400);
    expect((await subir(Buffer.alloc(25.5 * 1024 * 1024))).status).toBe(413);
    expect((await subir('%PDF-', 'a.pdf', admin, crypto.randomUUID())).status).toBe(404);

    const caja = (w: number, h: number) => [[0, 0], [w, 0], [w, h], [0, h]];
    const medida = { id: crypto.randomUUID(), pagina: 1, tipo: 'AREA', nombre: 'Típico', pisos: [1, 2, 3], puntos: caja(200, 200) };
    const datos = { version: 1, nombre: 'casa.pdf', escalas: [{ pagina: 1, a: [0, 0], b: [100, 0], metros: '5' }], medidas: [medida] };
    for (const malo of [
      { medidas: [{ ...medida, puntos: [[0, 0], [1, '2']] }] },
      { medidas: [{ ...medida, pisos: [0] }] },
      { escalas: [{ ...datos.escalas[0], metros: '-5' }] },
    ])
      expect((await admin.api('PUT', `planos/${p.id}`, { ...datos, ...malo })).status, JSON.stringify(malo)).toBe(400);
    r = await admin.api('PUT', `planos/${p.id}`, datos);
    expect(r.status).toBe(200);
    p = (await r.json()) as P;
    expect(p).toMatchObject({ areas: ['100.00', '100.00', '100.00'], pendientes: [], version: 2 });
    expect((await admin.api('PUT', `planos/${p.id}`, datos)).status).toBe(409);

    r = await admin.api('POST', 'cotizaciones', { proyectoId, planoId: p.id, areas: p.areas });
    expect(r.status).toBe(201);
    const c = (await r.json()) as Cotizacion & { plano: P };
    expect(c.plano).toMatchObject({ id: p.id, areas: p.areas });
    expect(c.calculo.total).toBe('547432.82');
    r = await admin.api('POST', `cotizaciones/${c.id}/duplicar`);
    expect(r.status).toBe(201);
    const copia = (await r.json()) as Cotizacion & { plano: P | null };

    const { navegador: consulta } = await crearUsuario(rol('consulta').id, 'consulta-plano');
    expect((await consulta.api('GET', `planos/${p.id}/archivo`)).status).toBe(200);
    expect((await subir('%PDF-', 'a.pdf', consulta)).status).toBe(403);
    expect((await consulta.api('DELETE', `planos/${p.id}`)).status).toBe(403);
    expect((await consulta.api('DELETE', `cotizaciones/${copia.id}?version=${copia.version}`)).status).toBe(403);
    // Una cotización se elimina con todo su detalle, salvo que haya cambiado mientras tanto.
    expect((await admin.api('DELETE', `cotizaciones/${copia.id}?version=${copia.version + 1}`)).status).toBe(409);
    expect((await admin.api('GET', `cotizaciones/${copia.id}`)).status).toBe(200);
    expect((await admin.api('DELETE', `cotizaciones/${copia.id}?version=${copia.version}`)).status).toBe(204);
    expect((await admin.api('GET', `cotizaciones/${copia.id}`)).status).toBe(404);
    // Al eliminar el plano, el borrador conserva sus importes.
    expect((await admin.api('DELETE', `planos/${p.id}`)).status).toBe(204);
    expect(await admin.json<Cotizacion>(`cotizaciones/${c.id}`)).toMatchObject({
      plano: null,
      areas: c.areas,
      calculo: { total: '547432.82' },
    });
    const { navegador: inspector } = await crearUsuario(rol('inspector').id, 'inspector-plano');
    expect((await inspector.api('GET', `planos/${p.id}/archivo`)).status).toBe(403);

    const libre = (await (await subir('%PDF-1.4', 'otro.pdf')).json()) as P;
    expect((await admin.api('DELETE', `planos/${libre.id}`)).status).toBe(204);
    expect((await admin.api('GET', `planos/${libre.id}`)).status).toBe(404);
  });

  it('pasa al presupuesto las cantidades confirmadas del plano', async () => {
    const r0 = await admin.pedir(`/api/v1/planos?${new URLSearchParams({ proyectoId, nombre: 'muros.pdf' })}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'x-csrf-token': admin.csrf },
      body: '%PDF-1.4',
    });
    const { id } = (await r0.json()) as { id: string };
    const medidaId = crypto.randomUUID();
    const cantidad = (clase: string, n: string, ancho: string | null = null, alto: string | null = null, confirmada = true) => ({
      id: crypto.randomUUID(), medidaId, clase, codigo: '', cantidad: n, ancho, alto, confirmada, lugares: [[1, 2]],
    });
    const datos = {
      version: 1,
      nombre: 'muros.pdf',
      escalas: [{ pagina: 1, a: [0, 0], b: [100, 0], metros: '5' }],
      medidas: [{ id: medidaId, pagina: 1, tipo: 'AREA', nombre: 'Típico', pisos: [1, 2], puntos: [[0, 0], [200, 0], [200, 200], [0, 200]] }],
      cantidades: [
        cantidad('PUERTA', '5', '0.80'),
        cantidad('PUERTA', '1', null, null, false),
        cantidad('MURO', '20', '0.15'),
        cantidad('MURO_PERIMETRO', '10', '0.15'),
        cantidad('MAMPARA', '1', '2.00', '2.40'),
      ],
      alturaMuros: '2.50' as string | null,
    };
    for (const malo of [
      { cantidades: [{ ...datos.cantidades[0], medidaId: crypto.randomUUID() }] },
      { cantidades: [{ ...datos.cantidades[0], cantidad: '-1' }] },
      { cantidades: [{ ...datos.cantidades[0], clase: 'TECHO' }] },
      { alturaMuros: '0' },
    ])
      expect((await admin.api('PUT', `planos/${id}`, { ...datos, ...malo })).status, JSON.stringify(malo)).toBe(400);
    expect((await admin.api('PUT', `planos/${id}`, datos)).status).toBe(200);

    type Medida = Cotizacion & { plano: { cantidades: boolean } };
    const areas = ['100.00', '100.00'];
    let c = (await (await admin.api('POST', 'cotizaciones', { proyectoId, planoId: id, areas })).json()) as Medida;
    const metrados = (x: Medida) =>
      Object.fromEntries(
        x.partidas
          .filter((p) => (p as unknown as { metradoPlano: string | null }).metradoPlano !== null && p.incluida)
          .map((p) => [p.nombre, x.calculo.partidas[p.id]!.metrado]),
      );
    const leidos = metrados(c);
    const con = (parte: RegExp) => Object.entries(leidos).find(([n]) => parte.test(n))?.[1];
    expect(con(/^Puerta/)).toBe('10.000');
    expect(con(/^Muro .*soga/)).toBe('150.000');
    expect(con(/^Tarrajeo.*/)).toBe('250.000');
    // No se estima por área: entra porque está en el plano.
    expect(con(/^Mampara/)).toBe('9.600');
    expect(c.plano.cantidades).toBe(false);

    // El plano cambia: la cotización lo avisa y lo trae sin tocar lo escrito a mano.
    const puerta = c.partidas.find((p) => /^Puerta/.test(p.nombre) && p.incluida)!;
    datos.cantidades[0]!.cantidad = '7';
    datos.cantidades[2]!.cantidad = '30';
    expect((await admin.api('PUT', `planos/${id}`, { ...datos, version: 2 })).status).toBe(200);
    c = await admin.json<Medida>(`cotizaciones/${c.id}`);
    expect(c.plano.cantidades).toBe(true);
    expect(metrados(c)).toEqual(leidos);
    const partidas = c.partidas.map((p) => ({
      id: p.id, incluida: p.incluida, nombre: p.nombre, precioManual: p.precioManual, metradoManual: p.id === puerta.id ? '4' : p.metradoManual,
    }));
    c = (await (
      await admin.api('PUT', `cotizaciones/${c.id}`, { version: c.version, areas, secciones: c.secciones.map(({ id: s, incluida }) => ({ id: s, incluida })), partidas })
    ).json()) as Medida;
    const r = await admin.api('POST', `cotizaciones/${c.id}/plano`, { version: c.version });
    expect(r.status).toBe(201);
    c = (await r.json()) as Medida;
    expect(c.plano.cantidades).toBe(false);
    expect(c.calculo.partidas[puerta.id]!.metrado).toBe('4.000');
    expect(Object.entries(metrados(c)).find(([n]) => /^Muro .*soga/.test(n))?.[1]).toBe('200.000');

    // Una cotización sin plano no tiene de dónde traerlas.
    expect((await admin.api('POST', `cotizaciones/${base.id}/plano`, { version: base.version })).status).not.toBe(201);
  });

  it('por actividades empieza vacía y mide en el plano lo que se agrega', async () => {
    type Act = Cotizacion & { porActividades: boolean; partidas: (Partida & { metradoPlano: string | null; metodo: string | null })[] };
    const nueva = async (mas: object) => admin.api('POST', 'cotizaciones', { proyectoId, porActividades: true, ...mas });
    const catalogo = await admin.json<{ id: string; codigo: string; nombre: string; activo: boolean }[]>('partidas');
    const de = (parte: RegExp) => catalogo.find((p) => p.codigo.startsWith('CM') && parte.test(p.nombre))!;
    const muro = de(/^Muro de soga/);
    const limpieza = de(/^Limpieza de terreno manual/);

    let c = (await (await nueva({ areas: [] })).json()) as Act;
    expect(c).toMatchObject({ porActividades: true, areas: [], partidas: [] });
    expect(c.calculo.total).toBe('0.00');
    const agregar = (ids: string[]) =>
      admin.api('POST', `cotizaciones/${c.id}/partidas`, { version: c.version, catalogoIds: ids });
    expect((await agregar([])).status).toBe(400);
    expect((await agregar([muro.id, crypto.randomUUID()])).status).toBe(404);
    let r = await agregar([muro.id, limpieza.id]);
    expect(r.status).toBe(201);
    c = (await r.json()) as Act;
    expect(c.partidas.every((p) => p.incluida && c.calculo.partidas[p.id]!.metrado === '0.000')).toBe(true);
    // Con metrado cero no se aprueba.
    expect((await admin.api('POST', `cotizaciones/${c.id}/aprobar`, { version: c.version, aceptaSimulados: true })).status).toBe(400);
    for (const tipo of ['pdf', 'excel']) expect((await admin.pedir(`/api/v1/cotizaciones/${c.id}/${tipo}`)).status).toBe(200);
    r = await admin.api('PUT', `cotizaciones/${c.id}`, cuerpo(c, { areas: ['95'] }));
    c = (await r.json()) as Act;
    expect(Number(c.calculo.partidas[partida(c, limpieza.nombre).id]!.metrado)).toBeGreaterThan(0);
    expect((await admin.api('PUT', `cotizaciones/${c.id}`, cuerpo(c, { areas: [] }))).status).toBe(200);

    // Desde la lista de APU: nueva o a un borrador, y salen de la lista solo si todo salió bien.
    const enLista = async (id: string) =>
      (await admin.json<{ id: string; enLista: boolean }[]>('partidas')).find((p) => p.id === id)!.enLista;
    const propia = (await (
      await admin.api('POST', 'partidas', {
        especialidadId: (await admin.json<{ id: string }[]>('especialidades'))[0]!.id,
        unidadId: (await admin.json<{ id: string }[]>('unidades'))[0]!.id,
        nombre: 'Partida para llevar',
        lineas: [],
      })
    ).json()) as { id: string };
    const llevar = { catalogoIds: [propia.id, muro.id], quitarDeLista: true };
    expect((await nueva({ areas: ['50'], porActividades: false, ...llevar })).status).toBe(400);
    expect((await nueva({ areas: [], ...llevar, catalogoIds: [propia.id, crypto.randomUUID()] })).status).toBe(404);
    expect(await enLista(propia.id)).toBe(true);
    const llevada = (await (await nueva({ areas: [], ...llevar, quitarDeLista: false })).json()) as Act;
    expect(llevada.partidas).toHaveLength(2);
    expect(await enLista(propia.id)).toBe(true);
    r = await admin.api('POST', `cotizaciones/${llevada.id}/partidas`, { version: llevada.version, ...llevar });
    expect(((await r.json()) as Act).partidas).toHaveLength(4);
    expect(await enLista(propia.id)).toBe(false);

    const planos = await admin.json<{ id: string; nombre: string }[]>('planos');
    const planoId = planos.find((p) => p.nombre === 'muros.pdf')!.id;
    c = (await (await nueva({ areas: ['100', '100'], planoId })).json()) as Act;
    expect(c.partidas).toHaveLength(0);
    c = (await (await agregar([muro.id])).json()) as Act;
    expect(c.calculo.partidas[c.partidas[0]!.id]!.metrado).toBe('200.000');
    // Repetida entra por llenar: con el metrado del plano contaría dos veces.
    c = (await (await agregar([muro.id])).json()) as Act;
    expect(c.partidas.map((p) => c.calculo.partidas[p.id]!.metrado)).toEqual(['200.000', '0.000']);
    c = (await (await admin.api('POST', `cotizaciones/${c.id}/plano`, { version: c.version })).json()) as Act;
    expect(c.partidas).toHaveLength(2);
    r = await admin.api('POST', `cotizaciones/${c.id}/duplicar`);
    expect(await r.json()).toMatchObject({ porActividades: true });
  });

  it('sin permiso de márgenes solo se ve el costo directo', async () => {
    const { navegador } = await crearUsuario(rol('supervisor').id, 'supervisor-cot');
    const c = await navegador.json<Cotizacion>(`cotizaciones/${base.id}`);
    expect(c.margenes).toBeNull();
    expect(c.calculo.costoDirecto).toBe('393157.73');
    for (const k of ['total', 'utilidad', 'gastosGenerales', 'subtotal', 'igv', 'porM2']) expect(c.calculo).not.toHaveProperty(k);
    expect((await navegador.json<{ total: unknown }[]>('cotizaciones'))[0]!.total).toBeNull();
    expect((await navegador.api('PUT', `cotizaciones/${base.id}`, cuerpo(c, { margenes: undefined }))).status).toBe(403);
    const { navegador: inspector } = await crearUsuario(rol('inspector').id, 'inspector-cot');
    for (const ruta of ['cotizaciones', `cotizaciones/${base.id}`, 'clientes', 'proyectos'])
      expect((await inspector.api('GET', ruta)).status, ruta).toBe(403);
  });

  it('quien edita sin permiso de márgenes no puede tocarlos', async () => {
    const r = await admin.api('POST', 'roles', {
      nombre: `Metrador ${sufijo}`,
      permisos: ['catalogo.ver', 'precios.ver', 'comercial.ver', 'cotizaciones.ver', 'cotizaciones.editar'],
    });
    const { navegador } = await crearUsuario(((await r.json()) as Rol).id, 'metrador');
    expect((await navegador.api('PUT', `cotizaciones/${base.id}`, cuerpo(base))).status).toBe(403);
    const ok = await navegador.api('PUT', `cotizaciones/${base.id}`, cuerpo(base, { margenes: undefined }));
    expect(ok.status).toBe(200);
    expect((await admin.json<Cotizacion>(`cotizaciones/${base.id}`)).calculo.total).toBe('547432.82');
  });
});

describe('aislamiento entre empresas', () => {
  it('la API no muestra ni modifica registros ajenos', async () => {
    expect((await admin.api('PATCH', `usuarios/${OTRO_USUARIO}`, { nombres: 'Z' })).status).toBe(404);
    expect((await admin.api('POST', `usuarios/${OTRO_USUARIO}/restablecer-clave`)).status).toBe(404);
    const datos = { nombre: 'Tomado', permisos: [], version: 1 };
    expect((await admin.api('PUT', `roles/${OTRO_ROL}`, datos)).status).toBe(404);
    expect((await admin.api('DELETE', `roles/${OTRO_ROL}`)).status).toBe(404);
    const r = await admin.api('POST', 'usuarios', {
      correo: `cruce-${sufijo}@prueba.pe`,
      nombres: 'X',
      apellidos: 'Y',
      rolId: OTRO_ROL,
      dobleFactor: false,
    });
    expect(r.status).toBe(404);
    const correos = (await admin.json<Usuario[]>('usuarios')).map((u) => u.correo);
    expect(correos).not.toContain(`ajeno-${sufijo}@prueba.pe`);
  });

  it('sin contexto, la base de datos no devuelve filas', () => {
    for (const t of ['empresa', 'usuario', 'rol', 'membresia', 'auditoria'])
      expect(sql('construct_app', `SELECT count(*) FROM ${t}`), t).toBe('0');
  });

  it('con contexto de una empresa, no alcanza a la otra', () => {
    const ctx = `SELECT set_config('app.empresa_id', '${empresaId}', false) \\g /dev/null\n`;
    for (const t of ['rol', 'membresia', 'auditoria'])
      expect(
        sql('construct_app', `${ctx} SELECT count(*) FROM ${t} WHERE empresa_id = '${OTRA_EMPRESA}'`),
      ).toBe('0');
    expect(
      sql('construct_app', `${ctx} WITH c AS (UPDATE rol SET nombre='Z' WHERE id='${OTRO_ROL}' RETURNING 1) SELECT count(*) FROM c`),
    ).toBe('0');
    expect(() =>
      sql('construct_app', `${ctx} UPDATE rol SET empresa_id='${OTRA_EMPRESA}' WHERE codigo='consulta'`),
    ).toThrow(/row-level security/);
  });

  it('una membresía no puede usar el rol de otra empresa', () => {
    expect(() =>
      sql(
        'construct_app',
        `SELECT set_config('app.empresa_id', '${empresaId}', false);
         INSERT INTO membresia (id, empresa_id, usuario_id, rol_id, actualizado_en)
         VALUES (gen_random_uuid(), '${empresaId}', '${OTRO_USUARIO}', '${OTRO_ROL}', now())`,
      ),
    ).toThrow(/foreign key/);
  });

  it('el usuario de la API no altera el historial ni crea empresas', () => {
    expect(() => sql('construct_app', 'DELETE FROM auditoria')).toThrow(/permission denied/);
    expect(() => sql('construct_app', "UPDATE auditoria SET usuario='x'")).toThrow(/permission denied/);
    expect(() =>
      sql('construct_app', "INSERT INTO empresa (id, razon_social, actualizado_en) VALUES (gen_random_uuid(),'x',now())"),
    ).toThrow(/permission denied/);
  });
});

// Al final: agota el límite de ingresos durante unos segundos.
describe('límite de intentos', () => {
  it('frena los ingresos masivos sin afectar a quien ya tiene sesión', async () => {
    const estados = await Promise.all(
      Array.from({ length: 100 }, async () =>
        (await fetch(`${BASE}/api/v1/auth/iniciar`, { redirect: 'manual' })).status,
      ),
    );
    expect(estados).toContain(302);
    expect(estados).toContain(429);
    expect((await admin.api('GET', 'auth/sesion')).status).toBe(200);
  });
});
