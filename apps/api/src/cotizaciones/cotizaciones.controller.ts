import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import {
  AgregarPartidaDto,
  AprobarDto,
  CrearCotizacionDto,
  EstadoDto,
  GuardarCotizacionDto,
  VersionDto,
} from './cotizaciones.dto.js';
import { CotizacionesServicio } from './cotizaciones.servicio.js';
import { crearExcel } from './excel.js';
import { crearPdf } from './pdf.js';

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

  /** Fija la cotización para siempre. Un cambio posterior es una nueva versión. */
  @Post(':id/aprobar')
  @HttpCode(200)
  @Requiere('cotizaciones.ver', 'cotizaciones.margenes', 'cotizaciones.aprobar')
  aprobar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AprobarDto) {
    return this.servicio.aprobar(s, id, dto);
  }

  @Post(':id/version')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  nuevaVersion(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.nuevaVersion(s, id);
  }

  @Get(':id/pdf')
  @Requiere('cotizaciones.ver', 'cotizaciones.margenes')
  async pdf(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('detalle') detalle?: string,
  ) {
    const d = await this.servicio.documento(s, id);
    return new StreamableFile(await crearPdf(d, detalle === '1'), {
      type: 'application/pdf',
      disposition: `attachment; filename="${d.numero}${detalle === '1' ? '-detallado' : ''}.pdf"`,
    });
  }

  @Get(':id/excel')
  @Requiere('cotizaciones.ver', 'cotizaciones.margenes')
  async excel(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.servicio.documento(s, id);
    return new StreamableFile(crearExcel(d), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="${d.numero}.xlsx"`,
    });
  }

  @Post(':id/duplicar')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  duplicar(@Sesion() s: SesionActiva, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.duplicar(s, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  eliminar(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version', ParseIntPipe) version: number,
  ) {
    return this.servicio.eliminar(s, id, version);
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

  /** Vuelve a tomar las áreas y cantidades del plano. */
  @Post(':id/plano')
  @Requiere('cotizaciones.ver', 'cotizaciones.editar')
  actualizarDesdePlano(
    @Sesion() s: SesionActiva,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return this.servicio.actualizarDesdePlano(s, id, dto.version);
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
