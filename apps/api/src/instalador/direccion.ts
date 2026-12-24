/**
 * Keycloak guarda la dirección del sistema al instalarse. Si después cambia
 * (red local o vuelta a esta PC), aquí se corrige. La anterior deja de valer.
 */
export async function ajustarDireccion(urlKeycloak: string, claveAdmin: string, urlPublica: string) {
  const pedir = async (ruta: string, opciones: RequestInit) => {
    const r = await fetch(`${urlKeycloak}${ruta}`, opciones);
    if (!r.ok) throw new Error(`Keycloak respondió ${r.status} al revisar la dirección del sistema`);
    return r;
  };
  const r = await pedir('/realms/master/protocol/openid-connect/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: claveAdmin }),
  });
  const { access_token } = (await r.json()) as { access_token: string };
  const headers = { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' };
  const ruta = '/admin/realms/construct-cost/clients';
  type Cliente = { id: string; redirectUris: string[]; attributes: Record<string, string> };
  const [cliente] = (await (await pedir(`${ruta}?clientId=construct-web`, { headers })).json()) as Cliente[];
  if (!cliente) throw new Error('Falta el cliente construct-web en Keycloak');
  const retorno = `${urlPublica}/api/v1/auth/retorno`;
  if (cliente.redirectUris.length === 1 && cliente.redirectUris[0] === retorno) return;
  await pedir(`${ruta}/${cliente.id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      ...cliente,
      redirectUris: [retorno],
      attributes: { ...cliente.attributes, 'post.logout.redirect.uris': `${urlPublica}/ingresar` },
    }),
  });
  console.log(`Dirección del sistema: ${urlPublica}`);
}
