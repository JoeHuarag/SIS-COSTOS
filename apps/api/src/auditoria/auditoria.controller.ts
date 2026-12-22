import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { Bd } from '../comun/bd.js';

const PAGINA = 50;

export class ConsultaAuditoriaDto {
  /** Último id recibido: devuelve los anteriores a ese. */
  @IsOptional() @Matches(/^\d{1,18}$/) antesDe?: string;
}

@ApiTags('Auditoría')
@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly bd: Bd) {}

  @Get()
  @Requiere('auditoria.ver')
  async listar(@Sesion() s: SesionActiva, @Query() q: ConsultaAuditoriaDto) {
    const filas = await this.bd.con(s, (tx) =>
      tx.auditoria.findMany({
        where: q.antesDe ? { id: { lt: BigInt(q.antesDe) } } : {},
        orderBy: { id: 'desc' },
        take: PAGINA + 1,
      }),
    );
    return {
      registros: filas
        .slice(0, PAGINA)
        .map(({ id, empresaId: _, ...f }) => ({ id: id.toString(), ...f })),
      hayMas: filas.length > PAGINA,
    };
  }
}
