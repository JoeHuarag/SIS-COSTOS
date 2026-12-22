import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { CONFIG, type Config } from '../config.js';
import { type Prisma, PrismaClient } from '../generado/prisma/client.js';

export type Tx = Prisma.TransactionClient;

export interface ContextoBd {
  empresaId?: string;
  usuarioId?: string;
  keycloakId?: string;
}

/** Fija el contexto que leen las políticas RLS. Dura solo esta transacción. */
export async function fijarContexto(tx: Tx, c: ContextoBd): Promise<void> {
  await tx.$executeRaw`SELECT
    set_config('app.empresa_id', ${c.empresaId ?? ''}, true),
    set_config('app.usuario_id', ${c.usuarioId ?? ''}, true),
    set_config('app.keycloak_id', ${c.keycloakId ?? ''}, true)`;
}

/**
 * Único acceso a la base de datos. El cliente Prisma no se expone:
 * así ninguna consulta puede ejecutarse sin indicar la empresa.
 */
@Injectable()
export class Bd implements OnModuleDestroy {
  private readonly prisma: PrismaClient;

  constructor(@Inject(CONFIG) config: Config) {
    this.prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: config.databaseUrl }),
    });
  }

  con<T>(contexto: ContextoBd, trabajo: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await fijarContexto(tx, contexto);
      return trabajo(tx);
    });
  }

  async disponible(): Promise<void> {
    await this.prisma.$queryRaw`SELECT 1`;
  }

  async onModuleDestroy() {
    await this.prisma.$disconnect();
  }
}
