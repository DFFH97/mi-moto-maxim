import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clasificarFilas, type FilaConCategoria } from './clasificar';
import { calcularSaldos, deudaChaqueta, resumir } from './cuentas';
import { claveFila } from './duplicados';
import { construirImportacion } from './importar';
import { leerTablaPegada } from './leerTabla';
import { AJUSTES_INICIALES, type Ajustes, type FilaMaxim, type Movimiento } from './types';

const AHORA = '2026-12-15T10:00';

function importar(texto: string, ajustes: Ajustes = structuredClone(AJUSTES_INICIALES)) {
  const { filas, problemas } = leerTablaPegada(texto);
  const clasif = clasificarFilas(filas, ajustes);
  const conCategoria: FilaConCategoria[] = filas.map((f, i) => ({
    ...f,
    categoria: clasif[i]?.categoria ?? 'por_clasificar',
  }));
  let n = 0;
  return {
    problemas,
    leidas: filas,
    clasif,
    ...construirImportacion(conCategoria, [], ajustes, () => `id${++n}`, AHORA),
  };
}

const porCategoria = (movs: Movimiento[], categoria: string) =>
  movs.filter((m) => m.categoria === categoria);

/** Datos inventados con la misma forma que el archivo de Maxim (5 columnas, punto y coma). */
const CSV_INVENTADO = [
  '﻿#;Fecha;Importe;Tipo;Comentarios',
  // Viaje normal, filas revueltas.
  '1;09.12.2026 09:07;-200,00;Pedido;Deducción del cliente, ID 11500000000000001',
  '2;09.12.2026 09:07;-107,16;Cobro de IVA;IVA a la comisión por el pedido ID 11500000000000001',
  '3;09.12.2026 09:07;-564,00;Pedido;Intereses sobre el pedido ID 11500000000000001',
  // Viaje en el MISMO minuto con otro pedido: se separa por el número, no por la hora.
  '4;09.12.2026 09:07;-408,00;Pedido;Intereses sobre el pedido ID 11500000000000002',
  '5;09.12.2026 09:07;-200,00;Pedido;Deducción del cliente, ID 11500000000000002',
  '6;09.12.2026 09:07;-77,52;Cobro de IVA;IVA a la comisión por el pedido ID 11500000000000002',
  // Pago sin efectivo (+600) del viaje de 6.900.
  '7;09.12.2026 15:40;-152,76;Cobro de IVA;IVA a la comisión por el pedido ID 11500000000000003',
  '8;09.12.2026 15:40;600,00;Pedido;Pago sin efectivo del pedido ID 11500000000000003',
  '9;09.12.2026 15:40;-200,00;Pedido;Deducción del cliente, ID 11500000000000003',
  '10;09.12.2026 15:40;-804,00;Pedido;Intereses sobre el pedido ID 11500000000000003',
  // Cashback y abono de deuda del cliente.
  '11;07.12.2026 14:30;-200,00;Pedido;Deducción del cliente, ID 11500000000000004',
  '12;07.12.2026 14:30;-305,52;Cobro de IVA;IVA a la comisión por el pedido ID 11500000000000004',
  '13;07.12.2026 14:30;-2 600,00;Cashback al cliente por el pedido;Cashback al cliente por el pedido 11500000000000004',
  '14;07.12.2026 14:30;-1 608,00;Pedido;Intereses sobre el pedido ID 11500000000000004',
  '15;10.12.2026 11:26;-107,16;Cobro de IVA;IVA a la comisión por el pedido ID 11500000000000005',
  '16;10.12.2026 11:26;-900,00;Pedido;Abono de la deuda de la cuenta personal del cliente por el pedido 11500000000000005',
  '17;10.12.2026 11:26;-564,00;Pedido;Intereses sobre el pedido ID 11500000000000005',
  '18;10.12.2026 11:26;-200,00;Pedido;Deducción del cliente, ID 11500000000000005',
  // Recarga sin comentario y chaqueta.
  '19;07.12.2026 07:06;-800,00;Comisión del sistema de pago;',
  '20;07.12.2026 07:06;10 000,00;Pago con la tarjeta bancaria;',
  '21;07.12.2026 19:33;-1 865,00;Compensación de la cuenta adicional;Comisión adicional por los pedidos por 07.12.2026',
  '',
].join('\r\n');

describe('Tabla de 5 columnas y archivo CSV', () => {
  const r = importar(CSV_INVENTADO);

  it('lee el CSV separado por punto y coma, con comentarios y sin la marca BOM', () => {
    expect(r.problemas).toEqual([]);
    expect(r.leidas).toHaveLength(21);
    expect(r.leidas[0]).toEqual({
      fecha: '2026-12-09T09:07',
      importe: -20000,
      tipo: 'Pedido',
      comentario: 'Deducción del cliente, ID 11500000000000001',
    });
    expect(r.leidas[18]).toEqual({
      fecha: '2026-12-07T07:06',
      importe: -80000,
      tipo: 'Comisión del sistema de pago',
    });
  });

  it('lee la misma tabla pegada con tabuladores y comentarios', () => {
    const pegada = CSV_INVENTADO.replace(/;/g, '\t');
    expect(leerTablaPegada(pegada).filas).toEqual(r.leidas);
  });

  it('lee una celda por renglón, con o sin comentario', () => {
    const texto = [
      '1',
      '09.12.2026 15:40',
      '600,00',
      'Pedido',
      'Pago sin efectivo del pedido ID 11500000000000003',
      '2',
      '07.12.2026 07:06',
      '10\n000,00',
      'Pago con la tarjeta bancaria',
      '3',
      '07.12.2026 07:06',
      '-800,00',
      'Comisión del sistema de pago',
    ].join('\n');
    expect(leerTablaPegada(texto).filas.map((f) => [f.importe, f.tipo, f.comentario])).toEqual([
      [60000, 'Pedido', 'Pago sin efectivo del pedido ID 11500000000000003'],
      [1000000, 'Pago con la tarjeta bancaria', undefined],
      [-80000, 'Comisión del sistema de pago', undefined],
    ]);
  });
});

describe('Tipo y Comentario pegados en una celda', () => {
  it('los separa y la fila se reconoce como ya guardada', () => {
    const pegado = [
      '1\t16.12.2026 18:31\t-102,60\tCobro de IVA IVA a la comisión por el pedido ID 111',
      '2\t07.12.2026 14:30\t-2 600,00\tCashback al cliente por el pedidoCashback al cliente por el pedido 222',
      '3\t16.12.2026 08:52\t10 000,00\tPago con la tarjeta bancaria',
      '4\t16.12.2026 18:31\t-200,00\tPedido\tDeducción del cliente, ID 111',
    ].join('\n');
    const { filas } = leerTablaPegada(pegado);
    expect(filas.map((f) => [f.tipo, f.comentario])).toEqual([
      ['Cobro de IVA', 'IVA a la comisión por el pedido ID 111'],
      ['Cashback al cliente por el pedido', 'Cashback al cliente por el pedido 222'],
      ['Pago con la tarjeta bancaria', undefined],
      ['Pedido', 'Deducción del cliente, ID 111'],
    ]);
    const bien: FilaMaxim = {
      fecha: '2026-12-16T18:31',
      importe: -10260,
      tipo: 'Cobro de IVA',
      comentario: 'IVA a la comisión por el pedido ID 111',
    };
    expect(filas[0] && claveFila(filas[0])).toBe(claveFila(bien));
    // Una fila guardada antes con el Tipo y el Comentario juntos también se reconoce.
    const vieja: FilaMaxim = {
      fecha: '2026-12-16T18:31',
      importe: -10260,
      tipo: 'Cobro de IVA IVA a la comisión por el pedido ID 111',
    };
    expect(claveFila(vieja)).toBe(claveFila(bien));
  });
});

describe('Clasificación por Comentarios', () => {
  const r = importar(CSV_INVENTADO);
  const cats = r.clasif.map((c) => c.categoria);

  it('clasifica cada fila según el comentario', () => {
    expect(cats).toEqual([
      'cargo_fijo',
      'iva',
      'comision',
      'comision',
      'cargo_fijo',
      'iva',
      'iva',
      'pago_sin_efectivo',
      'cargo_fijo',
      'comision',
      'cargo_fijo',
      'iva',
      'cashback',
      'comision',
      'iva',
      'abono_deuda_cliente',
      'comision',
      'cargo_fijo',
      'costo_recarga',
      'recarga',
      'dotacion',
    ]);
  });

  it('une todas las filas de cada viaje por su número de pedido', () => {
    const viajes = porCategoria(r.nuevos, 'viaje');
    expect(viajes.map((v) => v.monto)).toEqual([490000, 360000, 690000, 1360000, 490000]);
    for (const v of viajes) {
      const hijos = r.nuevos.filter((m) => m.viajeId === v.id);
      expect(new Set(hijos.map((h) => h.pedidoId)).size).toBe(1);
    }
    const conCashback = viajes[3];
    expect(r.nuevos.filter((m) => m.viajeId === conCashback?.id)).toHaveLength(4);
  });

  it('pago sin efectivo: pasa de Efectivo a Saldo Maxim y no es ingreso extra', () => {
    const [pago] = porCategoria(r.nuevos, 'pago_sin_efectivo');
    expect(pago).toMatchObject({ monto: 60000, cuenta: 'efectivo', cuentaDestino: 'maxim' });
  });

  it('abono de deuda del cliente: neutro, del Saldo Maxim al Efectivo', () => {
    const [abono] = porCategoria(r.nuevos, 'abono_deuda_cliente');
    expect(abono).toMatchObject({ monto: 90000, cuenta: 'maxim', cuentaDestino: 'efectivo' });
  });

  it('cashback es un egreso y el costo de recarga usa el valor real', () => {
    const s = resumir(r.nuevos, '2026-12-01T00:00', '2026-12-31T00:00');
    expect(s.egresosPorCategoria.cashback).toBe(260000);
    expect(s.egresosPorCategoria.costo_recarga).toBe(80000);
    expect(s.ingresos).toBe(490000 + 360000 + 690000 + 1360000 + 490000);
  });
});

const ARCHIVO_REAL = new URL('./datos-privados/movimientos_maxim.csv', import.meta.url);

/**
 * Prueba con el archivo real del conductor. El archivo NO se sube al repositorio público
 * (está en .gitignore), así que en GitHub esta parte se salta.
 */
const HAY_ARCHIVO_REAL = existsSync(ARCHIVO_REAL);

describe.skipIf(!HAY_ARCHIVO_REAL)('Prueba con movimientos_maxim.csv', () => {
  const ajustes: Ajustes = {
    ...structuredClone(AJUSTES_INICIALES),
    saldosIniciales: {
      ...AJUSTES_INICIALES.saldosIniciales,
      maxim: { monto: 24500, fecha: '2026-12-03T00:00' },
    },
  };
  // Vitest ejecuta este cuerpo aunque el bloque se salte: sin archivo, se lee un texto vacío.
  const r = importar(HAY_ARCHIVO_REAL ? readFileSync(ARCHIVO_REAL, 'utf8') : '', ajustes);
  const s = resumir(r.nuevos, '2026-12-03T00:00', '2026-12-15T00:00');

  it('186 movimientos y 54 viajes', () => {
    expect(r.problemas).toEqual([]);
    expect(r.leidas).toHaveLength(186);
    expect(s.viajes).toBe(54);
    expect(s.porClasificar.cantidad).toBe(0);
  });

  it('ingresos 273.800 y egresos por categoría', () => {
    expect(s.ingresos).toBe(27380000);
    expect(s.egresosPorCategoria).toEqual({
      comision: 3156000,
      iva: 599640,
      cargo_fijo: 1080000,
      costo_recarga: 560000,
      cashback: 260000,
      dotacion: 1305500,
    });
  });

  it('ganancia antes de gasolina: 204.188,60', () => {
    expect(s.ganancia).toBe(20418860);
  });

  it('saldo Maxim: de 245 a 5.333,60', () => {
    expect(calcularSaldos(r.nuevos, ajustes).maxim).toBe(533360);
  });

  it('chaqueta: 80.000 - 13.055 abonados = 66.945 pendientes', () => {
    expect(deudaChaqueta(r.nuevos, ajustes)).toEqual({ pendiente: 6694500, abonado: 1305500 });
  });
});
