import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Publico } from '../auth/guardia.js';
import { AlmacenSesiones } from '../auth/sesion.js';
import { Bd } from '../comun/bd.js';

@ApiTags('Salud')
@Controller('salud')
export class SaludController {
  constructor(
    private readonly bd: Bd,
    private readonly sesiones: AlmacenSesiones,
  ) {}

  @Get()
  @Publico()
  async revisar() {
    try {
      await Promise.all([this.bd.disponible(), this.sesiones.disponible()]);
    } catch {
      throw new ServiceUnavailableException('Servicio no disponible');
    }
    return { estado: 'ok' };
  }
}
