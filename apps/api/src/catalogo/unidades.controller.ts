import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd } from '../comun/bd.js';
import { Recortar } from '../comun/dto.js';

export class UnidadDto {
  @Recortar() @IsString() @Length(1, 12) codigo: string;
  @Recortar() @IsString() @Length(1, 60) nombre: string;
}

@Injectable()
export class UnidadesServicio {
  constructor(private readonly bd: Bd) {}

  listar(s: SesionActiva) {
    return this.bd.con(s, (tx) =>
      tx.unidad.findMany({
        orderBy: { codigo: 'asc' },
        select: { id: true, codigo: true, nombre: true },
      }),
    );
  }

  crear(s: SesionActiva, dto: UnidadDto) {
    return this.bd.con(s, async (tx) => {
      const nuevo = await tx.unidad.create({
        data: { id: randomUUID(), empresaId: s.empresaId, ...dto },
      });
      await auditar(tx, s, { accion: 'unidad.crear', entidad: 'unidad', entidadId: nuevo.id, nuevo });
      return nuevo;
    });
  }

  editar(s: SesionActiva, id: string, dto: UnidadDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await tx.unidad.findUnique({ where: { id } });
      if (!anterior) throw new NotFoundException('La unidad no existe');
      const nuevo = await tx.unidad.update({ where: { id }, data: { ...dto } });
      await auditar(tx, s, {
        accion: 'unidad.editar',
        entidad: 'unidad',
        entidadId: id,
        anterior,
        nuevo,
      });
      return nuevo;
    });
  }

  /** La base de datos impide borrar una unidad en uso. */
  async eliminar(s: SesionActiva, id: string) {
    await this.bd.con(s, async (tx) => {
      const anterior = await tx.unidad.findUnique({ where: { id } });
      if (!anterior) throw new NotFoundException('La unidad no existe');
      await tx.unidad.delete({ where: { id } });
      await auditar(tx, s, { accion: 'unidad.eliminar', entidad: 'unidad', entidadId: id, anterior });
    });
  }
}

@ApiTags('Catálogo: unidades')
@Controller('unidades')
export class UnidadesController {
  constructor(private readonly servicio: UnidadesServicio) {}

  @Get()
  @Requiere('catalogo.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Post()
  @Requiere('catalogo.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: UnidadDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('catalogo.editar')
  editar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UnidadDto) {
    return this.servicio.editar(s, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requiere('catalogo.editar')
  eliminar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.eliminar(s, id);
  }
}
