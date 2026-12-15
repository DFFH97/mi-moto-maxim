/**
 * Cuentas de la chaqueta y de los descuentos de Maxim que todavía no llegan.
 *
 * Cómo cobra Maxim (según la tabla "Historia de movimientos"):
 * - Con chaqueta (pasando fotocontrol con ella): comisión 12 % y, una vez al día (19:33), un
 *   abono a la chaqueta de 5 % del valor de los viajes de ese día: "Comisión adicional por los
 *   pedidos por DD.MM.AAAA". Cuando la chaqueta queda paga, deja de cobrarlo.
 * - Sin chaqueta: comisión 20 % y no hay abono.
 */
import { porcentajeComision, tarifaVigente, tieneChaquetaEn } from './tarifas';
import type { Ajustes, Centavos, FechaHora, Movimiento } from './types';

/** "Comisión adicional por los pedidos por 14.12.2026" → "2026-12-14". */
export function diaDelAbono(m: Movimiento): string {
  const r = /por\s+(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(m.comentarioMaxim ?? '');
  if (!r) return m.fecha.slice(0, 10);
  return `${r[3]}-${r[2]?.padStart(2, '0')}-${r[1]?.padStart(2, '0')}`;
}

/** Viaje hecho por la app (no de calle). */
function esViajeApp(m: Movimiento): boolean {
  return m.categoria === 'viaje' && !m.deCalle;
}

export interface DiaChaqueta {
  /** "AAAA-MM-DD". */
  dia: string;
  /** Valor de los viajes por la app de ese día + abonos de deuda de clientes. */
  base: Centavos;
  /** Lo que debería cobrar Maxim por la chaqueta ese día (5 % de la base, sin pasar la deuda). */
  esperado: Centavos;
  /** Lo que Maxim cobró de verdad (null si todavía no llega en lo importado). */
  cobrado: Centavos | null;
  /** cobrado − esperado (null si todavía no llega). */
  diferencia: Centavos | null;
}

/**
 * Abono de la chaqueta día por día: lo que debería cobrar Maxim y lo que cobró.
 * Solo días desde la fecha de la deuda y en los que tenías la chaqueta.
 */
export function chaquetaPorDia(movs: readonly Movimiento[], ajustes: Ajustes): DiaChaqueta[] {
  const desde = ajustes.deudaChaqueta.fecha;
  const base = new Map<string, Centavos>();
  const cobrado = new Map<string, Centavos>();
  for (const m of movs) {
    if (m.fecha < desde) continue;
    if (m.categoria === 'dotacion') {
      const dia = diaDelAbono(m);
      cobrado.set(dia, (cobrado.get(dia) ?? 0) + m.monto);
    } else if (
      (esViajeApp(m) || m.categoria === 'abono_deuda_cliente') &&
      tieneChaquetaEn(ajustes, m.fecha)
    ) {
      const dia = m.fecha.slice(0, 10);
      base.set(dia, (base.get(dia) ?? 0) + m.monto);
    }
  }
  const dias = [...new Set([...base.keys(), ...cobrado.keys()])].sort();
  let pendiente = ajustes.deudaChaqueta.monto;
  return dias.map((dia) => {
    const b = base.get(dia) ?? 0;
    const esperado = Math.min(pendiente, Math.round((b * ajustes.chaqueta.abonoBp) / 10000));
    const c = cobrado.get(dia);
    pendiente = Math.max(0, pendiente - (c ?? esperado));
    return {
      dia,
      base: b,
      esperado,
      cobrado: c ?? null,
      diferencia: c === undefined ? null : c - esperado,
    };
  });
}

export interface EstadoChaqueta {
  tiene: boolean;
  /** Deuda según lo que Maxim ya cobró. */
  pendiente: Centavos;
  abonado: Centavos;
  /** Abonos de días que todavía no llegan en lo importado (estimados). */
  porCobrar: Centavos;
  /** Deuda contando también lo que falta por cobrar. */
  pendienteEstimado: Centavos;
  /** Promedio de abono por día trabajado. */
  promedioDiario: Centavos;
  /** Días trabajados que faltan para terminar de pagarla a ese ritmo (null si no se sabe). */
  diasParaTerminar: number | null;
  /** Días en que Maxim cobró distinto de lo esperado (diferencia de $1 o más). */
  diferencias: DiaChaqueta[];
}

export function estadoChaqueta(movs: readonly Movimiento[], ajustes: Ajustes): EstadoChaqueta {
  const dias = chaquetaPorDia(movs, ajustes);
  const abonado = dias.reduce((s, d) => s + (d.cobrado ?? 0), 0);
  const porCobrar = dias.reduce((s, d) => s + (d.cobrado === null ? d.esperado : 0), 0);
  const pendiente = Math.max(0, ajustes.deudaChaqueta.monto - abonado);
  const pendienteEstimado = Math.max(0, pendiente - porCobrar);
  // El promedio usa los días que Maxim ya cobró (completos); si aún no hay, los estimados.
  const cobrados = dias.flatMap((d) => (d.cobrado ? [d.cobrado] : []));
  const valores = cobrados.length ? cobrados : dias.map((d) => d.esperado).filter((v) => v > 0);
  const promedioDiario = valores.length
    ? Math.round(valores.reduce((s, v) => s + v, 0) / valores.length)
    : 0;
  let diasParaTerminar: number | null = null;
  if (pendienteEstimado === 0) diasParaTerminar = 0;
  else if (promedioDiario > 0) diasParaTerminar = Math.ceil(pendienteEstimado / promedioDiario);
  return {
    tiene: ajustes.chaqueta.tiene,
    pendiente,
    abonado,
    porCobrar,
    pendienteEstimado,
    promedioDiario,
    diasParaTerminar,
    diferencias: dias.filter((d) => d.diferencia !== null && Math.abs(d.diferencia) >= 100),
  };
}

export interface DescuentosEstimados {
  /** Viajes por la app que todavía no tienen sus descuentos (comisión) importados. */
  viajes: number;
  comision: Centavos;
  iva: Centavos;
  cargoFijo: Centavos;
  /** Abono de la chaqueta de días que todavía no llegan. */
  chaqueta: Centavos;
  total: Centavos;
}

/**
 * Lo que Maxim todavía va a descontar por viajes que registraste (a mano o por captura) y que
 * aún no aparecen en lo importado: comisión, IVA, cargo fijo y abono de la chaqueta.
 * Solo cuenta lo que pasa entre `desde` (incluido) y `hasta` (excluido).
 */
export function descuentosEstimados(
  movs: readonly Movimiento[],
  ajustes: Ajustes,
  desde: FechaHora = '0000',
  hasta: FechaHora = '9999',
): DescuentosEstimados {
  const conDescuento = new Set(
    movs.filter((m) => m.categoria === 'comision' && m.viajeId).map((m) => m.viajeId),
  );
  const r: DescuentosEstimados = {
    viajes: 0,
    comision: 0,
    iva: 0,
    cargoFijo: 0,
    chaqueta: 0,
    total: 0,
  };
  for (const m of movs) {
    if (m.fecha < desde || m.fecha >= hasta) continue;
    if (!esViajeApp(m) || m.origen !== 'manual' || conDescuento.has(m.id)) continue;
    const tarifa = tarifaVigente(ajustes.tarifas, m.fecha);
    const bp = porcentajeComision(tarifa, tieneChaquetaEn(ajustes, m.fecha));
    const comision = Math.round((Math.max(0, m.monto - tarifa.cargoFijo) * bp) / 10000);
    r.viajes++;
    r.comision += comision;
    r.iva += Math.round((comision * ajustes.ivaBp) / 10000);
    r.cargoFijo += tarifa.cargoFijo;
  }
  const diaDesde = desde.slice(0, 10);
  const diaHasta = hasta.slice(0, 10);
  for (const d of chaquetaPorDia(movs, ajustes)) {
    if (d.cobrado === null && d.dia >= diaDesde && d.dia < diaHasta) r.chaqueta += d.esperado;
  }
  r.total = r.comision + r.iva + r.cargoFijo + r.chaqueta;
  return r;
}
