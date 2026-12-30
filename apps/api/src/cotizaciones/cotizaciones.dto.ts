import { MODOS_DESCUENTO, type ModoDescuento } from '@construct-cost/motor-calculo';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { EsDecimal, EsPorcentaje, Recortar, VacioANulo } from '../comun/dto.js';

const EsArea = () =>
  Matches(/^(?!0+(\.0+)?$)\d{1,6}(\.\d{1,2})?$/, {
    each: true,
    message: 'Cada piso debe tener un área mayor que cero, con hasta 2 decimales',
  });

export class CrearCotizacionDto {
  @IsUUID() proyectoId: string;
  /** Plano del que se midieron las áreas. */
  @IsOptional() @IsUUID() planoId?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(120) titulo?: string | null;
  @IsOptional() @IsBoolean() porActividades?: boolean;
  /** Con qué partidas empieza una cotización por actividades. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined, { each: true })
  catalogoIds?: string[];
  /** Las que se llevan salen de la lista de APU de la empresa. */
  @IsOptional() @IsBoolean() quitarDeLista?: boolean;
  /** Por actividades puede ir vacía. */
  @IsArray() @ArrayMaxSize(60) @EsArea() areas: string[];
}

export class VersionDto {
  @IsInt() @Min(1) version: number;
}

/** Utilidad, tasas y descuento: exige el permiso de márgenes. */
export class MargenesDto {
  @EsPorcentaje() contingencia: string;
  @EsPorcentaje() imprevistos: string;
  @EsPorcentaje() transporte: string;
  @EsPorcentaje() gastosGenerales: string;
  @EsPorcentaje() utilidad: string;
  @EsPorcentaje() igv: string;
  @IsIn(MODOS_DESCUENTO) descuentoModo: ModoDescuento;
  @EsDecimal(12, 2) descuento: string;
}

export class SeccionDto {
  @IsUUID() id: string;
  @IsBoolean() incluida: boolean;
}
export class PartidaCotizadaDto {
  @IsUUID() id: string;
  @IsBoolean() incluida: boolean;
  @Recortar() @IsString() @Length(2, 200) nombre: string;
  /** Nulo: se estima por área. */
  @ValidateIf((o: PartidaCotizadaDto) => o.metradoManual !== null) @EsDecimal(9, 3)
  metradoManual: string | null;
  /** Nulo: se usa el APU. */
  @ValidateIf((o: PartidaCotizadaDto) => o.precioManual !== null) @EsDecimal(9, 2)
  precioManual: string | null;
}

export class GuardarCotizacionDto extends VersionDto {
  @VacioANulo() @IsOptional() @IsString() @MaxLength(120) titulo?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(2000) notas?: string | null;
  /** Salen en el documento del cliente. */
  @VacioANulo() @IsOptional() @IsString() @MaxLength(2000) condiciones?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(365) validezDias?: number;
  @IsArray() @ArrayMaxSize(60) @EsArea() areas: string[];
  @IsOptional() @ValidateNested() @Type(() => MargenesDto) margenes?: MargenesDto;
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => SeccionDto)
  secciones: SeccionDto[];
  @IsArray() @ArrayMaxSize(3000) @ValidateNested({ each: true }) @Type(() => PartidaCotizadaDto)
  partidas: PartidaCotizadaDto[];
}

/** Partidas del catálogo o una propia de esta cotización. */
export class AgregarPartidaDto extends VersionDto {
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined, { each: true })
  catalogoIds?: string[];
  /** Las que se llevan salen de la lista de APU de la empresa. */
  @IsOptional() @IsBoolean() quitarDeLista?: boolean;
  @ValidateIf((o: AgregarPartidaDto) => !o.catalogoIds) @IsUUID() seccionId?: string;
  @ValidateIf((o: AgregarPartidaDto) => !o.catalogoIds) @Recortar() @IsString() @Length(2, 200)
  nombre?: string;
  @ValidateIf((o: AgregarPartidaDto) => !o.catalogoIds) @Recortar() @IsString() @Length(1, 12)
  unidad?: string;
  @ValidateIf((o: AgregarPartidaDto) => !o.catalogoIds) @EsDecimal(9, 2) precio?: string;
  @ValidateIf((o: AgregarPartidaDto) => !o.catalogoIds) @EsDecimal(9, 3) metrado?: string;
}

export class AprobarDto extends VersionDto {
  /** Consta en el historial que se aprobó sabiendo que hay precios simulados. */
  @IsOptional() @IsBoolean() aceptaSimulados?: boolean;
}

export class EstadoDto extends VersionDto {
  @IsIn(['BORRADOR', 'ANULADA']) estado: 'BORRADOR' | 'ANULADA';
}
