import { Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Bd } from '../comun/bd.js';
import { Publico, SoloSesion } from './guardia.js';
import { Oidc } from './oidc.js';
import {
  AlmacenSesiones,
  COOKIE_INGRESO,
  COOKIE_SESION,
  OPCIONES_COOKIE,
  Sesion,
  type SesionActiva,
} from './sesion.js';

/** Solo rutas internas: evita redirecciones hacia otros sitios. */
export function rutaInterna(ruta: unknown): string {
  return typeof ruta === 'string' && /^\/(?![/\\])[\w\-/?=&.%]*$/.test(ruta) ? ruta : '/';
}

@ApiTags('Acceso')
@Controller('auth')
export class AuthController {
  private readonly log = new Logger('Acceso');

  constructor(
    private readonly oidc: Oidc,
    private readonly sesiones: AlmacenSesiones,
    private readonly bd: Bd,
  ) {}

  @Get('iniciar')
  @Publico()
  @ApiExcludeEndpoint()
  async iniciar(@Query('volver') volver: unknown, @Res() res: Response) {
    const { url, ...datos } = await this.oidc.iniciar();
    const id = await this.sesiones.guardarIngreso({ ...datos, volver: rutaInterna(volver) });
    res.cookie(COOKIE_INGRESO, id, { ...OPCIONES_COOKIE, maxAge: 10 * 60 * 1000 });
    res.redirect(url);
  }

  @Get('retorno')
  @Publico()
  @ApiExcludeEndpoint()
  async retorno(@Req() req: Request, @Res() res: Response) {
    const id = (req.cookies as Record<string, string>)[COOKIE_INGRESO];
    res.clearCookie(COOKIE_INGRESO, OPCIONES_COOKIE);
    const pendiente = id ? await this.sesiones.tomarIngreso(id) : null;
    if (!pendiente) return res.redirect('/ingresar?error=vencido');

    let identidad: { keycloakId: string; idToken: string };
    try {
      const i = req.originalUrl.indexOf('?');
      identidad = await this.oidc.completar(i < 0 ? '' : req.originalUrl.slice(i), pendiente);
    } catch (e) {
      this.log.warn(`Ingreso rechazado: ${e instanceof Error ? e.message : e}`);
      return res.redirect('/ingresar?error=rechazado');
    }

    const { keycloakId, idToken } = identidad;
    const usuario = await this.bd.con({ keycloakId }, (tx) =>
      tx.usuario.findUnique({ where: { keycloakId }, select: { id: true } }),
    );
    // Uso interno: se toma la primera empresa activa de la persona.
    const membresia = usuario
      ? await this.bd.con({ usuarioId: usuario.id }, (tx) =>
          tx.membresia.findFirst({
            where: { usuarioId: usuario.id, activo: true },
            orderBy: { creadoEn: 'asc' },
          }),
        )
      : null;
    if (!usuario || !membresia) {
      this.log.warn('Ingreso de una cuenta sin acceso a ninguna empresa');
      return res.redirect('/ingresar?error=sin-acceso');
    }
    const sesion = await this.sesiones.crear({
      keycloakId,
      idToken,
      usuarioId: usuario.id,
      empresaId: membresia.empresaId,
    });
    res.cookie(COOKIE_SESION, sesion, OPCIONES_COOKIE);
    res.redirect(pendiente.volver);
  }

  @Get('sesion')
  @SoloSesion()
  async sesion(@Sesion() s: SesionActiva) {
    const empresa = await this.bd.con(s, (tx) =>
      tx.empresa.findUniqueOrThrow({
        where: { id: s.empresaId },
        select: { id: true, razonSocial: true },
      }),
    );
    return {
      usuario: { id: s.usuarioId, nombre: s.nombre, correo: s.correo },
      empresa,
      rol: s.rol,
      permisos: s.permisos,
      csrf: s.csrf,
    };
  }

  @Post('cerrar')
  @HttpCode(200)
  @SoloSesion()
  async cerrar(@Sesion() s: SesionActiva, @Res({ passthrough: true }) res: Response) {
    const guardada = await this.sesiones.leer(s.id);
    await this.sesiones.cerrar(s.id);
    res.clearCookie(COOKIE_SESION, OPCIONES_COOKIE);
    return { url: guardada ? await this.oidc.urlCierre(guardada.idToken) : '/ingresar' };
  }
}
