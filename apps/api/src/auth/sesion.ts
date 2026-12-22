import {
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { Request } from 'express';
import { Redis } from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import type { Permiso } from '../comun/permisos.js';
import { CONFIG, type Config } from '../config.js';

export const COOKIE_SESION = '__Host-cc_sesion';
export const COOKIE_INGRESO = '__Host-cc_ingreso';
export const OPCIONES_COOKIE = {
  httpOnly: true,
  secure: true, // los navegadores aceptan Secure en http://localhost
  sameSite: 'lax',
  path: '/',
} as const;

const INACTIVIDAD_S = 2 * 60 * 60;
const MAXIMO_S = 12 * 60 * 60;
const INGRESO_S = 10 * 60;

/** Lo que se guarda en Valkey. */
export interface SesionGuardada {
  keycloakId: string;
  usuarioId: string;
  empresaId: string;
  idToken: string;
  csrf: string;
  creadaEn: number;
}

/** Sesión ya verificada contra la base de datos en esta petición. */
export interface SesionActiva {
  id: string;
  csrf: string;
  usuarioId: string;
  keycloakId: string;
  empresaId: string;
  nombre: string;
  correo: string;
  rol: { id: string; nombre: string };
  permisos: Permiso[];
  ip?: string;
}

export interface IngresoPendiente {
  state: string;
  nonce: string;
  verificador: string;
  volver: string;
}

export type PeticionConSesion = Request & { sesion?: SesionActiva };

export const Sesion = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<PeticionConSesion>().sesion;
});

const aleatorio = () => randomBytes(32).toString('base64url');
// En Valkey solo se guarda el resumen: leerlo no permite suplantar sesiones.
const resumen = (id: string) => createHash('sha256').update(id).digest('hex');

@Injectable()
export class AlmacenSesiones implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(@Inject(CONFIG) config: Config) {
    this.redis = new Redis(config.valkeyUrl, { maxRetriesPerRequest: 2 });
    this.redis.on('error', () => undefined); // ioredis reintenta; /salud lo informa
  }

  async crear(datos: Omit<SesionGuardada, 'csrf' | 'creadaEn'>): Promise<string> {
    const id = aleatorio();
    const sesion: SesionGuardada = { ...datos, csrf: aleatorio(), creadaEn: Date.now() };
    await this.redis.set(`sesion:${resumen(id)}`, JSON.stringify(sesion), 'EX', INACTIVIDAD_S);
    return id;
  }

  async leer(id: string): Promise<SesionGuardada | null> {
    const clave = `sesion:${resumen(id)}`;
    const texto = await this.redis.get(clave);
    if (!texto) return null;
    const sesion = JSON.parse(texto) as SesionGuardada;
    const restante = MAXIMO_S - Math.floor((Date.now() - sesion.creadaEn) / 1000);
    if (restante <= 0) {
      await this.redis.del(clave);
      return null;
    }
    await this.redis.expire(clave, Math.min(INACTIVIDAD_S, restante));
    return sesion;
  }

  async cerrar(id: string): Promise<void> {
    await this.redis.del(`sesion:${resumen(id)}`);
  }

  async guardarIngreso(datos: IngresoPendiente): Promise<string> {
    const id = aleatorio();
    await this.redis.set(`ingreso:${resumen(id)}`, JSON.stringify(datos), 'EX', INGRESO_S);
    return id;
  }

  /** De un solo uso. */
  async tomarIngreso(id: string): Promise<IngresoPendiente | null> {
    const texto = await this.redis.getdel(`ingreso:${resumen(id)}`);
    return texto ? (JSON.parse(texto) as IngresoPendiente) : null;
  }

  async disponible(): Promise<void> {
    await this.redis.ping();
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
