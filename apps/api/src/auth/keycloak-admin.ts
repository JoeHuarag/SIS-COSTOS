import { ConflictException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';

export interface DatosPersona {
  correo: string;
  nombres: string;
  apellidos: string;
}

/** Operaciones sobre cuentas. Usa un cliente propio que solo administra usuarios. */
@Injectable()
export class KeycloakAdmin {
  private token?: { valor: string; vence: number };

  constructor(@Inject(CONFIG) private readonly config: Pick<Config, 'keycloak'>) {}

  private async obtenerToken(): Promise<string> {
    if (this.token && this.token.vence > Date.now()) return this.token.valor;
    const { urlInterna, realm, adminSecreto } = this.config.keycloak;
    const r = await fetch(`${urlInterna}/realms/${realm}/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: 'construct-admin',
        client_secret: adminSecreto,
      }),
    });
    if (!r.ok) throw new ServiceUnavailableException('No se pudo contactar al servicio de acceso');
    const t = (await r.json()) as { access_token: string; expires_in: number };
    this.token = { valor: t.access_token, vence: Date.now() + (t.expires_in - 15) * 1000 };
    return this.token.valor;
  }

  private async pedir(metodo: string, ruta: string, cuerpo?: unknown): Promise<Response> {
    const { urlInterna, realm } = this.config.keycloak;
    const r = await fetch(`${urlInterna}/admin/realms/${realm}${ruta}`, {
      method: metodo,
      headers: {
        authorization: `Bearer ${await this.obtenerToken()}`,
        'content-type': 'application/json',
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    if (r.status === 409) throw new ConflictException('Ya existe una cuenta con ese correo');
    if (!r.ok && r.status !== 404)
      throw new ServiceUnavailableException(`El servicio de acceso respondió ${r.status}`);
    return r;
  }

  async crear(p: DatosPersona, clave: string, exigirDobleFactor: boolean): Promise<string> {
    const r = await this.pedir('POST', '/users', {
      username: p.correo,
      email: p.correo,
      emailVerified: true,
      firstName: p.nombres,
      lastName: p.apellidos,
      enabled: true,
      credentials: [{ type: 'password', value: clave, temporary: true }],
      requiredActions: ['UPDATE_PASSWORD', ...(exigirDobleFactor ? ['CONFIGURE_TOTP'] : [])],
    });
    const id = r.headers.get('location')?.split('/').pop();
    if (!id) throw new ServiceUnavailableException('El servicio de acceso no devolvió la cuenta');
    return id;
  }

  async buscar(correo: string): Promise<string | null> {
    const r = await this.pedir('GET', `/users?exact=true&email=${encodeURIComponent(correo)}`);
    return ((await r.json()) as { id: string }[])[0]?.id ?? null;
  }

  async eliminar(id: string): Promise<void> {
    await this.pedir('DELETE', `/users/${encodeURIComponent(id)}`);
  }

  async cambiarNombre(id: string, nombres: string, apellidos: string): Promise<void> {
    const ruta = `/users/${encodeURIComponent(id)}`;
    const actual = (await (await this.pedir('GET', ruta)).json()) as object;
    await this.pedir('PUT', ruta, { ...actual, firstName: nombres, lastName: apellidos });
  }

  async restablecerClave(id: string, clave: string): Promise<void> {
    const ruta = `/users/${encodeURIComponent(id)}`;
    await this.pedir('PUT', `${ruta}/reset-password`, {
      type: 'password',
      value: clave,
      temporary: true,
    });
    await this.pedir('POST', `${ruta}/logout`);
  }
}
