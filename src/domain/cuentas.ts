import {
  type Ajustes,
  type Categoria,
  type Centavos,
  CUENTAS,
  type Cuenta,
  claseDe,
  type FechaHora,
  type Movimiento,
} from './types';

/** Cuánto cambia cada cuenta por un movimiento. */
export function efecto(m: Movimiento): Partial<Record<Cuenta, Centavos>> {
  switch (claseDe(m.categoria)) {
    case 'ingreso':
      return { [m.cuenta]: m.monto };
    case 'egreso':
      return { [m.cuenta]: -m.monto };
    case 'traslado': {
      if (!m.cuentaDestino || m.cuentaDestino === m.cuenta) return {};
      return { [m.cuenta]: -m.monto, [m.cuentaDestino]: m.monto };
    }
    case 'por_clasificar':
      return { [m.cuenta]: m.importeOriginal ?? 0 };
  }
}

/**
 * Saldo de cada cuenta: saldo inicial + movimientos desde la fecha de ese saldo inicial.
 * `hasta` (opcional) limita a los movimientos anteriores a esa fecha.
 */
export function calcularSaldos(
  movs: readonly Movimiento[],
  ajustes: Ajustes,
  hasta?: FechaHora,
): Record<Cuenta, Centavos> {
  const saldos = {} as Record<Cuenta, Centavos>;
  for (const c of CUENTAS) saldos[c] = ajustes.saldosIniciales[c].monto;
  for (const m of movs) {
    if (hasta && m.fecha >= hasta) continue;
    for (const [cuenta, valor] of Object.entries(efecto(m)) as [Cuenta, Centavos][]) {
      if (m.fecha >= ajustes.saldosIniciales[cuenta].fecha) saldos[cuenta] += valor;
    }
  }
  return saldos;
}

/**
 * Deuda de la chaqueta: el valor pendiente a la fecha de corte menos los abonos ("Dotación")
 * POSTERIORES a esa fecha. Los anteriores ya estaban descontados en el valor pendiente.
 */
export function deudaChaqueta(
  movs: readonly Movimiento[],
  ajustes: Ajustes,
): {
  pendiente: Centavos;
  abonado: Centavos;
} {
  const abonado = movs
    .filter((m) => m.categoria === 'dotacion' && m.fecha > ajustes.deudaChaqueta.fecha)
    .reduce((s, m) => s + m.monto, 0);
  return { pendiente: Math.max(0, ajustes.deudaChaqueta.monto - abonado), abonado };
}

export interface Resumen {
  ingresos: Centavos;
  egresos: Centavos;
  ganancia: Centavos;
  ingresosPorCategoria: Partial<Record<Categoria, Centavos>>;
  egresosPorCategoria: Partial<Record<Categoria, Centavos>>;
  /** Plata que solo cambió de cuenta (recargas). No es ingreso ni egreso. */
  traslados: Centavos;
  porClasificar: { cantidad: number; neto: Centavos };
  viajes: number;
  viajesCalculados: number;
  /** Viajes tomados en la calle, por fuera de la app (ya incluidos en `viajes`). */
  viajesCalle: { cantidad: number; monto: Centavos };
  /** Lo que Maxim descontó del saldo (comisión, IVA, cargo fijo, recarga, dotación, turnos). */
  descuentosMaxim: Centavos;
}

/** Resumen de los movimientos entre `desde` (incluido) y `hasta` (excluido). */
export function resumir(movs: readonly Movimiento[], desde: FechaHora, hasta: FechaHora): Resumen {
  const r: Resumen = {
    ingresos: 0,
    egresos: 0,
    ganancia: 0,
    ingresosPorCategoria: {},
    egresosPorCategoria: {},
    traslados: 0,
    porClasificar: { cantidad: 0, neto: 0 },
    viajes: 0,
    viajesCalculados: 0,
    viajesCalle: { cantidad: 0, monto: 0 },
    descuentosMaxim: 0,
  };
  for (const m of movs) {
    if (m.fecha < desde || m.fecha >= hasta) continue;
    const clase = claseDe(m.categoria);
    if (clase === 'ingreso') {
      r.ingresos += m.monto;
      r.ingresosPorCategoria[m.categoria] = (r.ingresosPorCategoria[m.categoria] ?? 0) + m.monto;
      if (m.categoria === 'viaje') {
        r.viajes++;
        if (m.estadoViaje === 'calculado') r.viajesCalculados++;
        if (m.deCalle) {
          r.viajesCalle.cantidad++;
          r.viajesCalle.monto += m.monto;
        }
      }
    } else if (clase === 'egreso') {
      r.egresos += m.monto;
      r.egresosPorCategoria[m.categoria] = (r.egresosPorCategoria[m.categoria] ?? 0) + m.monto;
      if (m.cuenta === 'maxim') r.descuentosMaxim += m.monto;
    } else if (clase === 'traslado') {
      r.traslados += m.monto;
    } else {
      r.porClasificar.cantidad++;
      r.porClasificar.neto += m.importeOriginal ?? 0;
    }
  }
  r.ganancia = r.ingresos - r.egresos;
  return r;
}

/** Diferencia entre el saldo real que ves y el calculado. 0 = cuadra. */
export function diferenciaCuadre(calculado: Centavos, real: Centavos): Centavos {
  return real - calculado;
}
