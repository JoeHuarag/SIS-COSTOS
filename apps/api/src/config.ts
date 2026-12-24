function requerida(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

/** Configuración leída una sola vez. Falla al arrancar si falta algo. */
export function leerConfig() {
  const urlPublica = requerida('URL_PUBLICA').replace(/\/$/, '');
  return {
    puerto: Number(process.env.PUERTO_API ?? 3000),
    urlPublica,
    origen: new URL(urlPublica).origin,
    databaseUrl: requerida('DATABASE_URL'),
    valkeyUrl: requerida('VALKEY_URL'),
    capecoUrl: requerida('CAPECO_URL').replace(/\/$/, ''),
    documentacion: process.env.API_DOCUMENTACION === '1',
    keycloak: {
      urlInterna: requerida('KEYCLOAK_URL_INTERNA').replace(/\/$/, ''),
      realm: 'construct-cost',
      webSecreto: requerida('KC_CLIENTE_WEB_SECRETO'),
      adminSecreto: requerida('KC_CLIENTE_ADMIN_SECRETO'),
    },
  } as const;
}

export type Config = ReturnType<typeof leerConfig>;
export const CONFIG = Symbol('CONFIG');
