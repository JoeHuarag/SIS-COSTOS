import { type ArgumentsHost, Catch, ConflictException, NotFoundException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '../generado/prisma/client.js';

/** Traduce los errores esperables de la base de datos. El resto sale como 500 sin detalles. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class FiltroPrisma extends BaseExceptionFilter {
  override catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    if (e.code === 'P2002')
      return super.catch(new ConflictException('Ya existe un registro con esos datos'), host);
    if (e.code === 'P2003')
      return super.catch(new ConflictException('El registro está en uso'), host);
    if (e.code === 'P2025') return super.catch(new NotFoundException('No encontrado'), host);
    return super.catch(e, host);
  }
}
