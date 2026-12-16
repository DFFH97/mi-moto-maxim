import { describe, expect, it } from 'vitest';
import { planificarCapturas } from './capturas';
import { confirmarViajesCompletos, construirImportacion } from './importar';
import { AJUSTES_INICIALES, type Movimiento } from './types';
import { registrarViajeManual } from './viajes';

const AHORA = '2026-12-16T10:00';
const ajustes = structuredClone(AJUSTES_INICIALES);
function ids() {
  let n = 0;
  return () => `id${++n}`;
}
const ID = '11573001491062883';
const completo = [
  {
    fecha: '2026-12-15T11:20',
    importe: -48000,
    tipo: 'Pedido',
    comentario: `Intereses sobre el pedido ID ${ID}`,
    categoria: 'comision' as const,
  },
  {
    fecha: '2026-12-15T11:20',
    importe: -9120,
    tipo: 'Cobro de IVA',
    comentario: `IVA a la comisión por el pedido ID ${ID}`,
    categoria: 'iva' as const,
  },
  {
    fecha: '2026-12-15T11:20',
    importe: -20000,
    tipo: 'Pedido',
    comentario: `Deducción del cliente, ID ${ID}`,
    categoria: 'cargo_fijo' as const,
  },
];

describe('Viajes que la tabla trae completos', () => {
  it('con comisión (con pedido), IVA y cargo fijo quedan confirmados solos', () => {
    const r = construirImportacion(completo, [], ajustes, ids(), AHORA);
    const viaje = r.nuevos.find((m) => m.categoria === 'viaje');
    expect(viaje).toMatchObject({
      monto: 420000,
      estadoViaje: 'confirmado',
      confirmadoPorTabla: true,
    });
  });

  it('sin IVA queda «calculado» para revisarlo', () => {
    const r = construirImportacion(
      [completo[0], completo[2]].filter((f) => f !== undefined),
      [],
      ajustes,
      ids(),
      AHORA,
    );
    expect(r.nuevos.find((m) => m.categoria === 'viaje')?.estadoViaje).toBe('calculado');
  });

  it('un viaje escrito a mano después se une con el confirmado por la tabla (no se duplica)', () => {
    const r = construirImportacion(completo, [], ajustes, ids(), AHORA);
    const m = registrarViajeManual(
      { precio: 420000, fecha: '2026-12-15T11:19', cuenta: 'banco' },
      r.nuevos,
      ajustes,
      () => 'nuevo',
      AHORA,
    );
    expect(m.tipo).toBe('unido');
    expect(m.viaje.confirmadoPorTabla).toBeUndefined();
    expect(m.viaje.cuenta).toBe('banco');
  });

  it('una captura con otro precio corrige el viaje confirmado por la tabla', () => {
    const r = construirImportacion(completo, [], ajustes, ids(), AHORA);
    const plan = planificarCapturas(
      [{ fecha: '2026-12-15T11:19', precio: 450000 }],
      r.nuevos,
      ajustes,
    );
    expect(plan[0]?.accion.tipo).toBe('confirmar');
  });

  it('los guardados por versiones anteriores se confirman si están completos', () => {
    const r = construirImportacion(completo, [], ajustes, ids(), AHORA);
    const viejo = r.nuevos.map((m): Movimiento => {
      if (m.categoria !== 'viaje') return m;
      const { confirmadoPorTabla: _q, ...resto } = m;
      return { ...resto, estadoViaje: 'calculado' };
    });
    const listos = confirmarViajesCompletos(viejo);
    expect(listos).toHaveLength(1);
    expect(listos[0]).toMatchObject({ estadoViaje: 'confirmado', confirmadoPorTabla: true });
    const sinIva = viejo.filter((m) => m.categoria !== 'iva');
    expect(confirmarViajesCompletos(sinIva)).toEqual([]);
  });
});

describe('Viaje cancelado (no me pagaron)', () => {
  it('no cuenta como ingreso ni para la chaqueta; los descuentos siguen como gasto', async () => {
    const { resumir } = await import('./cuentas');
    const { chaquetaPorDia } = await import('./chaqueta');
    const r = construirImportacion(completo, [], ajustes, ids(), AHORA);
    const movs = r.nuevos.map(
      (m): Movimiento =>
        m.categoria === 'viaje'
          ? { ...m, cancelado: true, precioAntesDeCancelar: m.monto, monto: 0 }
          : m,
    );
    const s = resumir(movs, '2026-12-15T00:00', '2026-12-16T00:00');
    expect(s.ingresos).toBe(0);
    expect(s.egresos).toBe(48000 + 9120 + 20000);
    expect(chaquetaPorDia(movs, ajustes)[0]?.esperado).toBe(0);
    const plan = planificarCapturas([{ fecha: '2026-12-15T11:19', precio: 420000 }], movs, ajustes);
    expect(plan[0]?.accion.tipo).toBe('nuevo');
  });
});

describe('Viaje con abono de deuda del cliente', () => {
  const PED = '11573001491100314';
  const filas = [
    {
      fecha: '2026-12-15T17:37',
      importe: -90000,
      tipo: 'Pedido',
      comentario: `Abono de la deuda de la cuenta personal del cliente por el pedido ${PED}`,
      categoria: 'abono_deuda_cliente' as const,
    },
    {
      fecha: '2026-12-15T17:37',
      importe: -20000,
      tipo: 'Pedido',
      comentario: `Deducción del cliente, ID ${PED}`,
      categoria: 'cargo_fijo' as const,
    },
    {
      fecha: '2026-12-15T17:37',
      importe: -54000,
      tipo: 'Pedido',
      comentario: `Intereses sobre el pedido ID ${PED}`,
      categoria: 'comision' as const,
    },
    {
      fecha: '2026-12-15T17:37',
      importe: -10260,
      tipo: 'Cobro de IVA',
      comentario: `IVA a la comisión por el pedido ID ${PED}`,
      categoria: 'iva' as const,
    },
  ];

  it('la captura de 5.600 (4.700 + 900 de deuda) se une con el viaje de 4.700 al importar', () => {
    const captura: Movimiento = {
      id: 'cap',
      fecha: '2026-12-15T17:36',
      monto: 560000,
      categoria: 'viaje',
      cuenta: 'efectivo',
      origen: 'manual',
      estadoViaje: 'confirmado',
      deCaptura: true,
      creadoEn: AHORA,
    };
    const r = construirImportacion(filas, [captura], ajustes, ids(), AHORA);
    expect(r.viajesUnidos).toBe(1);
    expect(r.viajesCalculados).toBe(0);
    expect(r.actualizados[0]?.monto).toBe(470000);
  });

  it('una captura después de importar confirma el viaje con su precio (sin la deuda)', () => {
    const r = construirImportacion(filas, [], ajustes, ids(), AHORA);
    const plan = planificarCapturas(
      [{ fecha: '2026-12-15T17:36', precio: 560000 }],
      r.nuevos,
      ajustes,
    );
    expect(plan[0]?.accion.tipo).toBe('ya_registrado');
  });
});
