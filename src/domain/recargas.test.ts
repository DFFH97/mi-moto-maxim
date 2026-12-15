import { describe, expect, it } from 'vitest';
import { calcularSaldos } from './cuentas';
import { construirImportacion } from './importar';
import { registrarRecargaManual } from './recargas';
import { AJUSTES_INICIALES, type Ajustes } from './types';

const AHORA = '2026-12-15T12:00';
const ajustes: Ajustes = {
  ...structuredClone(AJUSTES_INICIALES),
  saldosIniciales: {
    banco: { monto: 5000000, fecha: '2026-12-01T00:00' },
    efectivo: { monto: 0, fecha: '2026-12-01T00:00' },
    maxim: { monto: 0, fecha: '2026-12-01T00:00' },
  },
};

function ids(prefijo: string) {
  let n = 0;
  return () => `${prefijo}${++n}`;
}

describe('Recarga escrita a mano', () => {
  const manual = registrarRecargaManual(
    { monto: 1000000, costo: 80000, fecha: '2026-12-15T11:00', desde: 'banco' },
    ids('m'),
    AHORA,
  );

  it('pasa 10.000 del Banco al Saldo Maxim y descuenta 800 de costo', () => {
    expect(manual.map((m) => m.categoria)).toEqual(['recarga', 'costo_recarga']);
    const saldos = calcularSaldos(manual, ajustes);
    expect(saldos.banco).toBe(4000000);
    expect(saldos.maxim).toBe(920000);
  });

  it('sin costo guarda solo la recarga', () => {
    const r = registrarRecargaManual(
      { monto: 1000000, costo: 0, fecha: AHORA, desde: 'efectivo' },
      ids('x'),
      AHORA,
    );
    expect(r).toHaveLength(1);
    expect(r[0]?.cuenta).toBe('efectivo');
  });

  it('al importar la de Maxim, la escrita a mano se cambia por la importada (no se duplica)', () => {
    const filas = [
      {
        fecha: '2026-12-15T11:20',
        importe: 1000000,
        tipo: 'Pago con la tarjeta bancaria',
        categoria: 'recarga' as const,
      },
      {
        fecha: '2026-12-15T11:20',
        importe: -80000,
        tipo: 'Comisión del sistema de pago',
        categoria: 'costo_recarga' as const,
      },
    ];
    const r = construirImportacion(filas, manual, ajustes, ids('i'), AHORA);
    expect(r.recargasUnidas).toBe(1);
    expect(r.borrados.sort()).toEqual(manual.map((m) => m.id).sort());
    const quedan = [...manual.filter((m) => !r.borrados.includes(m.id)), ...r.nuevos];
    const saldos = calcularSaldos(quedan, ajustes);
    expect(saldos.banco).toBe(4000000);
    expect(saldos.maxim).toBe(920000);
  });

  it('conserva la cuenta elegida a mano (Efectivo) al unir', () => {
    const enEfectivo = registrarRecargaManual(
      { monto: 1500000, costo: 80000, fecha: '2026-12-15T09:00', desde: 'efectivo' },
      ids('e'),
      AHORA,
    );
    const filas = [
      {
        fecha: '2026-12-15T09:05',
        importe: 1500000,
        tipo: 'Pago con la tarjeta bancaria',
        categoria: 'recarga' as const,
      },
    ];
    const r = construirImportacion(filas, enEfectivo, ajustes, ids('j'), AHORA);
    expect(r.nuevos[0]?.cuenta).toBe('efectivo');
  });

  it('una recarga de otro valor o de otro día no se une', () => {
    const filas = [
      {
        fecha: '2026-12-15T11:20',
        importe: 1500000,
        tipo: 'Pago con la tarjeta bancaria',
        categoria: 'recarga' as const,
      },
      {
        fecha: '2026-12-17T11:00',
        importe: 1000000,
        tipo: 'Pago con la tarjeta bancaria',
        categoria: 'recarga' as const,
      },
    ];
    const r = construirImportacion(filas, manual, ajustes, ids('k'), AHORA);
    expect(r.recargasUnidas).toBe(0);
    expect(r.borrados).toEqual([]);
  });
});
