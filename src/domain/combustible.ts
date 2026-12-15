import { dia, sumarMinutos } from './fechas';
import { type Centavos, claseDe, type FechaHora, type Movimiento } from './types';

/**
 * Combustible por día.
 * La gasolina se guarda como un gasto normal (categoría "Gasolina"); aquí se suma por día y se
 * detecta qué días con viajes no tienen la gasolina anotada, para preguntarla.
 */

export function combustibleDelDia(movs: readonly Movimiento[], d: string): Centavos {
  return movs
    .filter((m) => m.categoria === 'gasolina' && dia(m.fecha) === d)
    .reduce((s, m) => s + m.monto, 0);
}

/**
 * Días anteriores a hoy (hasta `diasAtras`) en los que hubo viajes pero no se anotó gasolina,
 * y que la persona no marcó como "no tanqueé". Del más reciente al más antiguo.
 */
export function diasSinCombustible(
  movs: readonly Movimiento[],
  ahora: FechaHora,
  diasSinTanquear: readonly string[],
  diasAtras = 7,
): Array<{ dia: string; viajes: number }> {
  const hoy = dia(ahora);
  const limite = dia(sumarMinutos(`${hoy}T00:00`, -diasAtras * 24 * 60));
  const viajes = new Map<string, number>();
  const conGasolina = new Set<string>();
  for (const m of movs) {
    const d = dia(m.fecha);
    if (d >= hoy || d < limite) continue;
    if (m.categoria === 'viaje') viajes.set(d, (viajes.get(d) ?? 0) + 1);
    if (m.categoria === 'gasolina') conGasolina.add(d);
  }
  return [...viajes]
    .filter(([d]) => !conGasolina.has(d) && !diasSinTanquear.includes(d))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([d, n]) => ({ dia: d, viajes: n }));
}

export interface ResumenDia {
  dia: string;
  viajes: number;
  ingresos: Centavos;
  combustible: Centavos;
  egresos: Centavos;
  ganancia: Centavos;
}

/** Un renglón por cada día con ingresos o gastos entre `desde` y `hasta`, del más reciente al más antiguo. */
export function resumenPorDia(
  movs: readonly Movimiento[],
  desde: FechaHora,
  hasta: FechaHora,
): ResumenDia[] {
  const dias = new Map<string, ResumenDia>();
  for (const m of movs) {
    if (m.fecha < desde || m.fecha >= hasta) continue;
    const clase = claseDe(m.categoria);
    if (clase !== 'ingreso' && clase !== 'egreso') continue;
    const d = dia(m.fecha);
    const r = dias.get(d) ?? {
      dia: d,
      viajes: 0,
      ingresos: 0,
      combustible: 0,
      egresos: 0,
      ganancia: 0,
    };
    if (clase === 'ingreso') {
      r.ingresos += m.monto;
      if (m.categoria === 'viaje') r.viajes++;
    } else {
      r.egresos += m.monto;
      if (m.categoria === 'gasolina') r.combustible += m.monto;
    }
    r.ganancia = r.ingresos - r.egresos;
    dias.set(d, r);
  }
  return [...dias.values()].sort((a, b) => b.dia.localeCompare(a.dia));
}

/** Gasto de combustible por cada viaje (0 si no hubo viajes). */
export function combustiblePorViaje(combustible: Centavos, viajes: number): Centavos {
  return viajes > 0 ? Math.round(combustible / viajes) : 0;
}
