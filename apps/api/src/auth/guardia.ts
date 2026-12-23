import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import { Bd } from '../comun/bd.js';
import { type Permiso, puedeOtorgar } from '../comun/permisos.js';
import { CONFIG, type Config } from '../config.js';
import { AlmacenSesiones, COOKIE_SESION, type PeticionConSesion } from './sesion.js';

const PUBLICO = 'publico';
const PERMISO = 'permiso';

export const Publico = () => SetMetadata(PUBLICO, true);
export const SoloSesion = () => SetMetadata(PERMISO, []);
/** Exige todos los permisos indicados. */
export const Requiere = (...permisos: [Permiso, ...Permiso[]]) =>
  applyDecorators(
    SetMetadata(PERMISO, permisos),
    ApiUnauthorizedResponse({ description: 'Sin sesión' }),
    ApiForbiddenResponse({ description: `Requiere: ${permisos.join(', ')}` }),
  );

const iguales = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Se aplica a toda la API. Una ruta que no declara @Publico, @SoloSesion
 * ni @Requiere se rechaza: olvidar el permiso nunca deja una puerta abierta.
 */
@Injectable()
export class GuardiaAcceso implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sesiones: AlmacenSesiones,
    private readonly bd: Bd,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const destinos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLICO, destinos)) return true;
    const permisos = this.reflector.getAllAndOverride<Permiso[] | undefined>(PERMISO, destinos);
    if (!permisos) throw new ForbiddenException('Ruta sin permiso declarado');

    const req = ctx.switchToHttp().getRequest<PeticionConSesion>();
    const id = (req.cookies as Record<string, string>)[COOKIE_SESION];
    const guardada = id ? await this.sesiones.leer(id) : null;
    if (!id || !guardada) throw new UnauthorizedException('Inicie sesión');

    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origen = req.get('origin');
      if (origen && origen !== this.config.origen)
        throw new ForbiddenException('Origen no permitido');
      if (!iguales(req.get('x-csrf-token') ?? '', guardada.csrf))
        throw new ForbiddenException('Token CSRF inválido');
    }

    // Se consulta en cada petición: desactivar a alguien o quitarle
    // permisos tiene efecto inmediato.
    const { usuarioId, empresaId, keycloakId } = guardada;
    const m = await this.bd.con({ usuarioId, empresaId }, (tx) =>
      tx.membresia.findUnique({
        where: { empresaId_usuarioId: { empresaId, usuarioId } },
        include: { rol: true, usuario: true },
      }),
    );
    if (!m?.activo || m.usuario.sesionesDesde.getTime() > guardada.creadaEn) {
      await this.sesiones.cerrar(id);
      throw new UnauthorizedException('La sesión ya no es válida');
    }
    req.sesion = {
      id,
      csrf: guardada.csrf,
      usuarioId,
      keycloakId,
      empresaId,
      nombre: `${m.usuario.nombres} ${m.usuario.apellidos}`,
      correo: m.usuario.correo,
      rol: { id: m.rol.id, nombre: m.rol.nombre },
      permisos: m.rol.permisos as Permiso[],
      ip: req.ip,
    };
    if (!puedeOtorgar(req.sesion.permisos, permisos))
      throw new ForbiddenException('No tiene permiso para esta operación');
    return true;
  }
}
