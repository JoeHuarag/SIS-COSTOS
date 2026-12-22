import { Inject, Injectable } from '@nestjs/common';
import * as oidc from 'openid-client';
import { CONFIG, type Config } from '../config.js';

const CLIENTE = 'construct-web';

/** Inicio de sesión con código de autorización y PKCE. Los tokens no salen de la API. */
@Injectable()
export class Oidc {
  private configuracion?: Promise<oidc.Configuration>;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  get urlRetorno(): string {
    return `${this.config.urlPublica}/api/v1/auth/retorno`;
  }

  /**
   * Los metadatos se piden por la red interna, pero el emisor debe ser
   * exactamente el de la URL pública.
   */
  private async descubrir(): Promise<oidc.Configuration> {
    const { urlInterna, realm, webSecreto } = this.config.keycloak;
    const r = await fetch(`${urlInterna}/realms/${realm}/.well-known/openid-configuration`);
    if (!r.ok) throw new Error(`Keycloak respondió ${r.status}`);
    const metadatos = (await r.json()) as oidc.ServerMetadata;
    const esperado = `${this.config.urlPublica}/auth/realms/${realm}`;
    if (metadatos.issuer !== esperado)
      throw new Error(`Emisor inesperado: ${metadatos.issuer} (se esperaba ${esperado})`);
    const c = new oidc.Configuration(
      metadatos,
      CLIENTE,
      { client_secret: webSecreto },
      oidc.ClientSecretPost(webSecreto),
    );
    // Tráfico HTTP solo dentro de la red privada de Docker.
    oidc.allowInsecureRequests(c);
    return c;
  }

  private obtener(): Promise<oidc.Configuration> {
    this.configuracion ??= this.descubrir().catch((e) => {
      this.configuracion = undefined;
      throw e;
    });
    return this.configuracion;
  }

  async iniciar() {
    const c = await this.obtener();
    const verificador = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(c, {
      redirect_uri: this.urlRetorno,
      scope: 'openid profile email',
      code_challenge: await oidc.calculatePKCECodeChallenge(verificador),
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url: url.href, verificador, state, nonce };
  }

  async completar(consulta: string, p: { verificador: string; state: string; nonce: string }) {
    const c = await this.obtener();
    const tokens = await oidc.authorizationCodeGrant(c, new URL(`${this.urlRetorno}${consulta}`), {
      pkceCodeVerifier: p.verificador,
      expectedState: p.state,
      expectedNonce: p.nonce,
      idTokenExpected: true,
    });
    return { keycloakId: tokens.claims()!.sub, idToken: tokens.id_token! };
  }

  async urlCierre(idToken: string): Promise<string> {
    const c = await this.obtener();
    return oidc.buildEndSessionUrl(c, {
      id_token_hint: idToken,
      post_logout_redirect_uri: `${this.config.urlPublica}/ingresar`,
    }).href;
  }
}
