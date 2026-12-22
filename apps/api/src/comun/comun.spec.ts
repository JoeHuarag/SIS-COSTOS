import { describe, expect, it } from 'vitest';
import { claveTemporal } from './clave.js';
import { CODIGOS_PERMISO, puedeOtorgar, ROLES_INICIALES } from './permisos.js';
import { rucValido } from './ruc.js';

describe('rucValido', () => {
  it('acepta un RUC con dígito verificador correcto', () => {
    expect(rucValido('20131312955')).toBe(true); // SUNAT
    expect(rucValido('20100070970')).toBe(true);
  });
  it.each(['20131312954', '2013131295', '99131312955', '2013131295A', ''])('rechaza %s', (r) => {
    expect(rucValido(r)).toBe(false);
  });
});

describe('puedeOtorgar', () => {
  it('impide otorgar permisos que no se tienen', () => {
    expect(puedeOtorgar(['usuarios.crear'], ['roles.editar'])).toBe(false);
    expect(puedeOtorgar(CODIGOS_PERMISO, ['roles.editar'])).toBe(true);
    expect(puedeOtorgar([], [])).toBe(true);
  });
});

describe('roles iniciales', () => {
  it('solo usan permisos del catálogo', () => {
    for (const rol of ROLES_INICIALES)
      for (const p of rol.permisos) expect(CODIGOS_PERMISO).toContain(p);
  });
});

describe('claveTemporal', () => {
  it('tiene 16 caracteres útiles y no se repite', () => {
    const claves = new Set(Array.from({ length: 200 }, claveTemporal));
    expect(claves.size).toBe(200);
    for (const c of claves) expect(c).toMatch(/^([A-Za-z2-9]{4}-){3}[A-Za-z2-9]{4}$/);
  });
});
