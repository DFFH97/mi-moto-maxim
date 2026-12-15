/**
 * Recargas del Saldo Maxim escritas a mano.
 *
 * Una recarga de 10.000 hecha con tarjeta aparece en Maxim como dos filas:
 * - «Pago con la tarjeta bancaria» +10.000 → traslado de Banco (o Efectivo) a Saldo Maxim.
 * - «Comisión del sistema de pago» −800 → gasto «Costo de recarga» en Saldo Maxim.
 * A mano se guardan igual, para que el saldo cuadre antes de importar. Cuando después se importa
 * la tabla de Maxim, la recarga escrita a mano se cambia por la importada (no se cuenta dos veces).
 */
import type { Centavos, Cuenta, FechaHora, Movimiento } from './types';

/** Costo que cobra Maxim por recargar (Comisión del sistema de pago). */
export const COSTO_RECARGA: Centavos = 80000;

/** Horas de diferencia permitidas entre la recarga escrita a mano y la importada. */
const HORAS_PARA_UNIR = 12;

export function registrarRecargaManual(
  datos: { monto: Centavos; costo: Centavos; fecha: FechaHora; desde: Cuenta; nota?: string },
  nuevoId: () => string,
  ahora: string,
): Movimiento[] {
  const recargaId = nuevoId();
  const nota = datos.nota ? { nota: datos.nota } : {};
  const recarga: Movimiento = {
    id: recargaId,
    fecha: datos.fecha,
    monto: datos.monto,
    categoria: 'recarga',
    cuenta: datos.desde,
    cuentaDestino: 'maxim',
    origen: 'manual',
    ...nota,
    creadoEn: ahora,
  };
  if (datos.costo <= 0) return [recarga];
  return [
    recarga,
    {
      id: nuevoId(),
      fecha: datos.fecha,
      monto: datos.costo,
      categoria: 'costo_recarga',
      cuenta: 'maxim',
      origen: 'manual',
      recargaId,
      creadoEn: ahora,
    },
  ];
}

function minutos(fecha: FechaHora): number {
  return Date.parse(`${fecha}:00Z`) / 60000;
}

/**
 * Busca la recarga escrita a mano que corresponde a una recarga importada: mismo valor, a menos
 * de 12 horas, la más cercana. `usadas` evita unir dos veces la misma.
 */
export function buscarRecargaManual(
  movs: readonly Movimiento[],
  monto: Centavos,
  fecha: FechaHora,
  usadas: ReadonlySet<string>,
): Movimiento | undefined {
  let mejor: Movimiento | undefined;
  let menor = HORAS_PARA_UNIR * 60;
  for (const m of movs) {
    if (m.categoria !== 'recarga' || m.origen !== 'manual' || m.monto !== monto) continue;
    if (usadas.has(m.id)) continue;
    const d = Math.abs(minutos(m.fecha) - minutos(fecha));
    if (d <= menor) {
      menor = d;
      mejor = m;
    }
  }
  return mejor;
}

/** Ids a borrar al unir: la recarga a mano y su costo. */
export function idsDeRecargaManual(movs: readonly Movimiento[], recarga: Movimiento): string[] {
  return [recarga.id, ...movs.filter((m) => m.recargaId === recarga.id).map((m) => m.id)];
}
