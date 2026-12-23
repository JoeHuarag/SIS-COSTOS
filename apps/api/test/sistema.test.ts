import { randomUUID } from 'node:crypto';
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
    especialidad = { partidas: 0, ...((await e.json()) as Especialidad) };
    unidadId = recursos[0]!.unidadId;
  });

  it('carga el Excel una sola vez, marcado como simulado', async () => {
    const iniciales = sql(
      'construct_propietario',
      `SELECT set_config('app.empresa_id', '${empresaId}', false) \\g /dev/null
       SELECT count(*) FILTER (WHERE usuario = 'Instalación'), bool_and(simulado) FILTER (WHERE usuario = 'Instalación') FROM precio_recurso`,
    );
    expect(iniciales).toBe('47|t');
    const partidas = await admin.json<Partida[]>('partidas');
    const ladrillo = partidas.find((p) => p.nombre === 'Muro de ladrillo de soga');
    expect(ladrillo).toMatchObject({ codigo: '09.01', precioUnitario: '83.25', simulado: true });
    const lista = await admin.json<Especialidad[]>('especialidades');
    expect(lista.filter((e) => /^\d\d$/.test(e.codigo))).toHaveLength(27);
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

  it('no acepta importes enviados por el navegador', async () => {
    const r = await admin.api('POST', 'partidas', cuerpo([], { precioUnitario: '1' }));
    expect(r.status).toBe(400);
  });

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
    for (const t of ['unidad', 'especialidad', 'recurso', 'precio_recurso', 'partida', 'apu_linea']) {
      expect(sql('construct_app', `SELECT count(*) FROM ${t}`), t).toBe('0');
      expect(sql('construct_app', `${ajeno} SELECT count(*) FROM ${t}`), t).toBe('0');
    }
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
