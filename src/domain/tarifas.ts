import type { Centavos, FechaHora, Tarifa } from './types';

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
 * Ejemplo con 12 %: 564 / 0,12 + 200 = 4.900.
 */
export function precioDesdeComision(comision: Centavos, tarifa: Tarifa): Centavos {
  return Math.round((Math.abs(comision) * 10000) / tarifa.porcentajeBp) + tarifa.cargoFijo;
}
