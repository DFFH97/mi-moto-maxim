import type { Ajustes, Centavos, FechaHora, Tarifa } from './types';

/** Comisión sin chaqueta cuando la tarifa no la trae (ajustes guardados antes): 20 %. */
export const COMISION_SIN_CHAQUETA_BP = 2000;

/** ¿Tenía la chaqueta en esa fecha? */
export function tieneChaquetaEn(ajustes: Pick<Ajustes, 'chaqueta'>, fecha: FechaHora): boolean {
  return ajustes.chaqueta.tiene && fecha >= ajustes.chaqueta.desde;
}

/** Porcentaje de comisión (puntos básicos): 12 % con chaqueta, 20 % sin chaqueta. */
export function porcentajeComision(tarifa: Tarifa, conChaqueta: boolean): number {
  return conChaqueta
    ? tarifa.porcentajeBp
    : (tarifa.porcentajeSinChaquetaBp ?? COMISION_SIN_CHAQUETA_BP);
}

/** La tarifa vigente en una fecha es la última cuya fecha "desde" ya llegó. */
export function tarifaVigente(tarifas: readonly Tarifa[], fecha: FechaHora): Tarifa {
  const ordenadas = [...tarifas].sort((a, b) => a.desde.localeCompare(b.desde));
  const primera = ordenadas[0];
  if (!primera) throw new Error('No hay tarifas configuradas.');
  let vigente = primera;
  for (const t of ordenadas) {
    if (t.desde <= fecha) vigente = t;
  }
  return vigente;
}

/**
 * Precio del viaje a partir de la comisión que cobró Maxim:
 * precio = comisión / porcentaje + cargo fijo.
 * Ejemplo con chaqueta (12 %): 564 / 0,12 + 200 = 4.900. Sin chaqueta (20 %): 940 / 0,20 + 200.
 */
export function precioDesdeComision(
  comision: Centavos,
  tarifa: Tarifa,
  conChaqueta = true,
): Centavos {
  const bp = porcentajeComision(tarifa, conChaqueta);
  return Math.round((Math.abs(comision) * 10000) / bp) + tarifa.cargoFijo;
}

/** Lo contrario: la comisión que cobrará Maxim por un viaje de ese precio. */
export function comisionDesdePrecio(
  precio: Centavos,
  tarifa: Tarifa,
  conChaqueta: boolean,
): Centavos {
  const bp = porcentajeComision(tarifa, conChaqueta);
  return Math.round((Math.max(0, precio - tarifa.cargoFijo) * bp) / 10000);
}
