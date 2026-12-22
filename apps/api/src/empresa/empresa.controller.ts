import { Body, ConflictException, Controller, Get, Injectable, Put } from '@nestjs/common';
import { ApiConflictResponse, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { Requiere } from '../auth/guardia.js';
import { Sesion, type SesionActiva } from '../auth/sesion.js';
import { auditar } from '../comun/auditar.js';
import { Bd } from '../comun/bd.js';
import { rucValido } from '../comun/ruc.js';

const Recortar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const VacioANulo = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));
// Texto decimal, nunca número binario: 0 a 100 con hasta dos decimales.
const PORCENTAJE = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;
const MENSAJE_PORCENTAJE = { message: '$property debe estar entre 0 y 100, con 2 decimales' };

@ValidatorConstraint({ name: 'ruc' })
class RucValido implements ValidatorConstraintInterface {
  validate = (v: unknown) => typeof v === 'string' && rucValido(v);
  defaultMessage = () => 'El RUC no es válido';
}

export class EmpresaDto {
  @Recortar() @IsString() @Length(2, 200) razonSocial: string;
  @VacioANulo() @IsOptional() @Validate(RucValido) ruc?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(300) direccion?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(200) representanteLegal?: string | null;
  @VacioANulo() @IsOptional() @IsString() @MaxLength(30) telefono?: string | null;
  @VacioANulo() @IsOptional() @IsEmail() @MaxLength(200) correo?: string | null;
  @IsIn(['PEN', 'USD']) moneda: string;
  @Matches(PORCENTAJE, MENSAJE_PORCENTAJE) igv: string;
  @Matches(PORCENTAJE, MENSAJE_PORCENTAJE) gastosGenerales: string;
  @Matches(PORCENTAJE, MENSAJE_PORCENTAJE) utilidad: string;
  /** Versión leída antes de editar. Si alguien guardó después, se rechaza. */
  @IsInt() @Min(1) version: number;
}

@Injectable()
export class EmpresaServicio {
  constructor(private readonly bd: Bd) {}

  obtener(s: SesionActiva) {
    return this.bd.con(s, (tx) => tx.empresa.findUniqueOrThrow({ where: { id: s.empresaId } }));
  }

  actualizar(s: SesionActiva, { version, ...datos }: EmpresaDto) {
    return this.bd.con(s, async (tx) => {
      const anterior = await tx.empresa.findUniqueOrThrow({ where: { id: s.empresaId } });
      const { count } = await tx.empresa.updateMany({
        where: { id: s.empresaId, version },
        data: { ...datos, version: { increment: 1 } },
      });
      if (!count)
        throw new ConflictException('Otra persona guardó cambios antes. Recargue e intente otra vez');
      const nuevo = await tx.empresa.findUniqueOrThrow({ where: { id: s.empresaId } });
      await auditar(tx, s, {
        accion: 'empresa.editar',
        entidad: 'empresa',
        entidadId: s.empresaId,
        anterior,
        nuevo,
      });
      return nuevo;
    });
  }
}

@ApiTags('Empresa')
@Controller('empresa')
export class EmpresaController {
  constructor(private readonly servicio: EmpresaServicio) {}

  @Get()
  @Requiere('empresa.ver')
  obtener(@Sesion() s: SesionActiva) {
    return this.servicio.obtener(s);
  }

  @Put()
  @Requiere('empresa.editar')
  @ApiConflictResponse({ description: 'La versión enviada ya no es la vigente' })
  actualizar(@Sesion() s: SesionActiva, @Body() dto: EmpresaDto) {
    return this.servicio.actualizar(s, dto);
  }
}
