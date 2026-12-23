import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import {
  AgregarPartidaDto,
  CrearCotizacionDto,
  EstadoDto,
  GuardarCotizacionDto,
  VersionDto,
} from './cotizaciones.dto.js';
import { CotizacionesServicio } from './cotizaciones.servicio.js';

export { CotizacionesServicio };

@ApiTags('Cotizaciones')
@Controller('cotizaciones')
export class CotizacionesController {
  constructor(private readonly servicio: CotizacionesServicio) {}

  @Get()
  @Requiere('cotizaciones.ver')
  listar(@Sesion() s: SesionActiva) {
    return this.servicio.listar(s);
  }

  @Get(':id')
  @Requiere('cotizaciones.ver')
  detalle(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.detalle(s, id);
  }

  @Post()
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  crear(@Sesion() s: SesionActiva, @Body() dto: CrearCotizacionDto) {
    return this.servicio.crear(s, dto);
  }

  @Put(':id')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  guardar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuardarCotizacionDto,
  ) {
    return this.servicio.guardar(s, id, dto);
  }

  @Put(':id/estado')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  cambiarEstado(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EstadoDto) {
    return this.servicio.cambiarEstado(s, id, dto);
  }

  @Post(':id/duplicar')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  duplicar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.duplicar(s, id);
  }

  @Post(':id/partidas')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  agregar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AgregarPartidaDto,
  ) {
    return this.servicio.agregar(s, id, dto);
  }

  @Delete(':id/partidas/:partidaId')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  quitar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('partidaId', ParseUUIDPipe) partidaId: string,
    @Query('version', ParseIntPipe) version: number,
  ) {
    return this.servicio.quitar(s, id, partidaId, version);
  }

  /** Qué cambiaría al traer los precios y APU vigentes. No modifica nada. */
  @Get(':id/actualizacion')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  compararCatalogo(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.compararCatalogo(s, id);
  }

  @Post(':id/actualizacion')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  actualizarDesdeCatalogo(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return this.servicio.actualizarDesdeCatalogo(s, id, dto.version);
  }
}
