import { describe, expect, it } from 'vitest';
import {
  combustibleDelDia,
  combustiblePorViaje,
  diasSinCombustible,
  resumenPorDia,
} from './combustible';
import type { Categoria, Movimiento } from './types';

let n = 0;
function mov(fecha: string, categoria: Categoria, monto: number): Movimiento {
  return {
    id: `m${++n}`,
    fecha,
    monto,
    categoria,
    cuenta: categoria === 'viaje' || categoria === 'gasolina' ? 'efectivo' : 'maxim',
    origen: 'manual',
    creadoEn: '2026-12-15T00:00',
  };
}

const MOVS: Movimiento[] = [
  // 14/12: 4 viajes y dos tanqueadas.
  mov('2026-12-14T07:15', 'viaje', 490000),
  mov('2026-12-14T09:40', 'viaje', 640000),
  mov('2026-12-14T12:05', 'viaje', 360000),
  mov('2026-12-14T18:20', 'viaje', 510000),
  mov('2026-12-14T07:00', 'gasolina', 500000),
  mov('2026-12-14T15:00', 'gasolina', 300000),
  mov('2026-12-14T07:15', 'comision', 56400),
  // 13/12: viajes sin gasolina anotada.
  mov('2026-12-13T10:00', 'viaje', 490000),
  mov('2026-12-13T11:00', 'viaje', 360000),
  // 12/12: viajes sin gasolina, pero marcado "no tanqueé".
  mov('2026-12-12T10:00', 'viaje', 490000),
  // 01/12: muy antiguo, no se pregunta.
  mov('2026-12-01T10:00', 'viaje', 490000),
  // 15/12 (hoy): un viaje, todavía no se pregunta como pendiente.
  mov('2026-12-15T09:00', 'viaje', 490000),
];

describe('Combustible por día', () => {
  it('suma todas las tanqueadas del día', () => {
    expect(combustibleDelDia(MOVS, '2026-12-14')).toBe(800000);
    expect(combustibleDelDia(MOVS, '2026-12-13')).toBe(0);
  });

  it('pregunta por los días recientes con viajes y sin gasolina anotada', () => {
    expect(diasSinCombustible(MOVS, '2026-12-15T10:00', ['2026-12-12'])).toEqual([
      { dia: '2026-12-13', viajes: 2 },
    ]);
    expect(diasSinCombustible(MOVS, '2026-12-15T10:00', [])).toEqual([
      { dia: '2026-12-13', viajes: 2 },
      { dia: '2026-12-12', viajes: 1 },
    ]);
  });

  it('resumen día por día con combustible y ganancia', () => {
    const dias = resumenPorDia(MOVS, '2026-12-13T00:00', '2026-12-15T00:00');
    expect(dias).toEqual([
      {
        dia: '2026-12-14',
        viajes: 4,
        ingresos: 2000000,
        combustible: 800000,
        egresos: 856400,
        ganancia: 1143600,
      },
      {
        dia: '2026-12-13',
        viajes: 2,
        ingresos: 850000,
        combustible: 0,
        egresos: 0,
        ganancia: 850000,
      },
    ]);
  });

  it('combustible por viaje', () => {
    expect(combustiblePorViaje(800000, 4)).toBe(200000);
    expect(combustiblePorViaje(800000, 0)).toBe(0);
  });
});
