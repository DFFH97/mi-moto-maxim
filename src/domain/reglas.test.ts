import { describe, expect, it } from 'vitest';
import { clasificarFilas, deducirViajes, type FilaConCategoria } from './clasificar';
import { calcularSaldos, deudaChaqueta, diferenciaCuadre, resumir } from './cuentas';
import { formatoPesos, leerImporteApp, leerImporteWeb, leerMonto, porcentajeDe } from './dinero';
import { prepararGuardadas, separarRepetidas } from './duplicados';
import { leerFechaWeb, rangoPeriodo } from './fechas';
import { construirImportacion } from './importar';
import { leerTablaPegada } from './leerTabla';
import { precioDesdeComision, tarifaVigente } from './tarifas';
import {
  AJUSTES_INICIALES,
  type Ajustes,
  type FilaGuardada,
  type FilaMaxim,
  type Movimiento,
} from './types';
import { registrarViajeManual } from './viajes';

const AHORA = '2026-12-15T10:00';
const NBSP = ' ';

function generadorIds() {
  let n = 0;
  return () => `id${++n}`;
}

function ajustesPrueba(cambios: Partial<Ajustes> = {}): Ajustes {
  return structuredClone({ ...AJUSTES_INICIALES, ...cambios });
}

/** Lee la tabla, clasifica y construye los movimientos, como hace la pantalla de importar. */
function importar(texto: string, ajustes: Ajustes, existentes: Movimiento[] = []) {
  const { filas, problemas } = leerTablaPegada(texto);
  const clasif = clasificarFilas(filas, ajustes);
  const conCategoria: FilaConCategoria[] = filas.map((f, i) => ({
    ...f,
    categoria: clasif[i]?.categoria ?? 'por_clasificar',
  }));
  return {
    problemas,
    clasif,
    leidas: filas,
    ...construirImportacion(conCategoria, existentes, ajustes, generadorIds(), AHORA),
  };
}

describe('Montos', () => {
  it('lee el formato de la web con espacio, espacio duro, espacio fino o salto de línea', () => {
    expect(leerImporteWeb('-1 000,00')).toBe(-100000);
    expect(leerImporteWeb(`-1${NBSP}000,00`)).toBe(-100000);
    expect(leerImporteWeb('-1 000,00')).toBe(-100000);
    expect(leerImporteWeb('-1\n000,00')).toBe(-100000);
    expect(leerImporteWeb('10 000,00')).toBe(1000000);
    expect(leerImporteWeb('−107,16')).toBe(-10716);
    expect(leerImporteWeb('675,36')).toBe(67536);
    expect(leerImporteWeb('-200,00')).toBe(-20000);
    expect(leerImporteWeb('1 234 567,5')).toBe(123456750);
  });

  it('rechaza importes mal escritos', () => {
    expect(leerImporteWeb('abc')).toBeNull();
    expect(leerImporteWeb('1 00,00')).toBeNull();
    expect(leerImporteWeb('12,345')).toBeNull();
  });

  it('lee el formato de la app ($5333.6 = cinco mil trescientos treinta y tres con sesenta)', () => {
    expect(leerImporteApp('$5333.6')).toBe(533360);
    expect(leerImporteApp('$675.36')).toBe(67536);
    expect(leerImporteApp('$10000')).toBe(1000000);
  });

  it('lee lo que escribe la persona en cualquier formato común', () => {
    expect(leerMonto('5333.6')).toBe(533360);
    expect(leerMonto('$5333.6')).toBe(533360);
    expect(leerMonto('5.333,60')).toBe(533360);
    expect(leerMonto('5 333,60')).toBe(533360);
    expect(leerMonto('5.333')).toBe(533300);
    expect(leerMonto('66.945')).toBe(6694500);
    expect(leerMonto('4900')).toBe(490000);
    expect(leerMonto('')).toBeNull();
  });

  it('muestra pesos colombianos', () => {
    expect(formatoPesos(402884)).toBe('$4.028,84');
    expect(formatoPesos(2000000)).toBe('$20.000');
    expect(formatoPesos(-20000)).toBe('-$200');
  });
});

describe('Fechas', () => {
  it('lee "14.12.2026 19:33"', () => {
    expect(leerFechaWeb('14.12.2026 19:33')).toBe('2026-12-14T19:33');
    expect(leerFechaWeb('31.02.2026 10:00')).toBeNull();
  });

  it('la semana va de lunes a domingo y el mes completo', () => {
    // 14/12/2026 es lunes.
    expect(rangoPeriodo('2026-12-16T08:00', 'semana')).toEqual({
      desde: '2026-12-14T00:00',
      hasta: '2026-12-21T00:00',
    });
    expect(rangoPeriodo('2026-12-31T23:59', 'mes')).toEqual({
      desde: '2026-12-01T00:00',
      hasta: '2027-01-01T00:00',
    });
  });
});

describe('Prueba 1 y 2: un viaje', () => {
  const tarifa = tarifaVigente(AJUSTES_INICIALES.tarifas, '2026-12-14T10:00');

  it('viaje de 4.900: comisión 564 + IVA 107,16 + cargo fijo 200 = neto 4.028,84', () => {
    expect(precioDesdeComision(-56400, tarifa)).toBe(490000);
    const iva = porcentajeDe(56400, AJUSTES_INICIALES.ivaBp);
    expect(iva).toBe(10716);
    expect(490000 - 56400 - iva - 20000).toBe(402884);
  });

  it('viaje de 3.600: comisión 408 + IVA 77,52 + cargo fijo 200 = neto 2.914,48', () => {
    expect(precioDesdeComision(-40800, tarifa)).toBe(360000);
    const iva = porcentajeDe(40800, AJUSTES_INICIALES.ivaBp);
    expect(iva).toBe(7752);
    expect(360000 - 40800 - iva - 20000).toBe(291448);
  });

  it('un viaje importado da el neto correcto', () => {
    const texto = [
      '#\tFecha\tImporte\tTipo',
      '1\t14.12.2026 07:15\t-564,00\tPedido',
      '2\t14.12.2026 07:15\t-107,16\tCobro de IVA',
      '3\t14.12.2026 07:15\t-200,00\tPedido',
    ].join('\n');
    const r = importar(texto, ajustesPrueba());
    const s = resumir(r.nuevos, '2026-12-14T00:00', '2026-12-15T00:00');
    expect(s.ingresos).toBe(490000);
    expect(s.ganancia).toBe(402884);
  });
});

/** Día 14/12/2026 tal como se copiaría de la web, con el orden revuelto y espacios raros. */
const DIA_14 = [
  '#\tFecha\tImporte\tTipo',
  // Recarga de 10.000 y su costo.
  `1\t14.12.2026 06:10\t-800,00\tComisión del sistema de pago`,
  `2\t14.12.2026 06:10\t10${NBSP}000,00\tPago con la tarjeta bancaria`,
  // Viaje de 4.900 (IVA primero, luego cargo fijo, luego comisión).
  '3\t14.12.2026 07:15\t-107,16\tCobro de IVA',
  '4\t14.12.2026 07:15\t-200,00\tPedido',
  '5\t14.12.2026 07:15\t-564,00\tPedido',
  // Viaje de 6.400.
  '6\t14.12.2026 09:40\t-200,00\tPedido',
  '7\t14.12.2026 09:40\t-744,00\tPedido',
  '8\t14.12.2026 09:40\t-141,36\tCobro de IVA',
  // Viaje de 3.600.
  '9\t14.12.2026 12:05\t-408,00\tPedido',
  '10\t14.12.2026 12:05\t-77,52\tCobro de IVA',
  '11\t14.12.2026 12:05\t-200,00\tPedido',
  // Viaje de 5.100.
  '12\t14.12.2026 18:20\t-111,72\tCobro de IVA',
  '13\t14.12.2026 18:20\t-588,00\tPedido',
  '14\t14.12.2026 18:20\t-200,00\tPedido',
  // Abono a la chaqueta, con el separador de miles convertido en salto de línea.
  '15\t14.12.2026 19:33\t-1\n000,00\tCompensación de la cuenta adicional',
  '',
  'Mostrando 15 de 15',
].join('\n');

describe('Prueba 3: día 14/12/2026', () => {
  const ajustes = ajustesPrueba({
    saldosIniciales: {
      ...AJUSTES_INICIALES.saldosIniciales,
      maxim: { monto: 67536, fecha: '2026-12-14T00:00' },
    },
  });
  const r = importar(DIA_14, ajustes);
  const s = resumir(r.nuevos, '2026-12-14T00:00', '2026-12-15T00:00');

  it('lee las 15 filas sin problemas', () => {
    expect(r.problemas).toEqual([]);
    expect(r.leidas).toHaveLength(15);
    expect(r.leidas.at(-1)).toEqual({
      fecha: '2026-12-14T19:33',
      importe: -100000,
      tipo: 'Compensación de la cuenta adicional',
    });
  });

  it('deduce los 4 viajes como "Calculado" en Efectivo', () => {
    const viajes = r.nuevos.filter((m) => m.categoria === 'viaje');
    expect(viajes.map((v) => v.monto).sort((a, b) => a - b)).toEqual([
      360000, 490000, 510000, 640000,
    ]);
    expect(viajes.every((v) => v.estadoViaje === 'calculado' && v.cuenta === 'efectivo')).toBe(
      true,
    );
    expect(r.nuevos.filter((m) => m.categoria === 'cargo_fijo').every((m) => m.viajeId)).toBe(true);
  });

  it('ingresos 20.000; comisión 2.304; IVA 437,76; cargo fijo 800; recarga 800; chaqueta 1.000', () => {
    expect(s.ingresos).toBe(2000000);
    expect(s.egresosPorCategoria).toEqual({
      comision: 230400,
      iva: 43776,
      cargo_fijo: 80000,
      costo_recarga: 80000,
      dotacion: 100000,
    });
    expect(s.traslados).toBe(1000000);
    expect(s.porClasificar.cantidad).toBe(0);
  });

  it('ganancia antes de gasolina: 14.658,24', () => {
    expect(s.ganancia).toBe(1465824);
  });

  it('saldo Maxim: 675,36 + 10.000 - 5.341,76 = 5.333,60', () => {
    expect(s.descuentosMaxim).toBe(534176);
    const saldos = calcularSaldos(r.nuevos, ajustes);
    expect(saldos.maxim).toBe(533360);
    expect(saldos.banco).toBe(-1000000);
    expect(saldos.efectivo).toBe(2000000);
    expect(diferenciaCuadre(saldos.maxim, leerImporteApp('$5333.6') ?? 0)).toBe(0);
    expect(diferenciaCuadre(saldos.maxim, 533000)).toBe(-360);
  });

  it('la chaqueta (80.000 desde el 03/12) baja con el abono real de 1.000', () => {
    expect(deudaChaqueta(r.nuevos, ajustes)).toEqual({ pendiente: 7900000, abonado: 100000 });
  });

  it('con la deuda de 66.945 al 14/12 21:53, el abono de las 19:33 ya estaba incluido', () => {
    const corte = { ...ajustes, deudaChaqueta: { monto: 6694500, fecha: '2026-12-14T21:53' } };
    expect(deudaChaqueta(r.nuevos, corte)).toEqual({ pendiente: 6694500, abonado: 0 });
  });
});

describe('Clasificación', () => {
  const ajustes = ajustesPrueba();
  const fila = (fecha: string, importe: number, tipo: string): FilaMaxim => ({
    fecha,
    importe,
    tipo,
  });

  it('nunca adivina: Pedido positivo y tipos desconocidos quedan "Por clasificar"', () => {
    const c = clasificarFilas(
      [
        fila('2026-12-14T10:00', 490000, 'Pedido'),
        fila('2026-12-14T10:00', 5000, 'Bonificación'),
        fila('2026-12-14T10:00', -30000, 'Pedido'),
        fila('2026-12-14T10:00', -100000, 'Pago con la tarjeta bancaria'),
      ],
      ajustes,
    );
    expect(c.map((x) => x.categoria)).toEqual([
      'por_clasificar',
      'por_clasificar',
      'por_clasificar',
      'por_clasificar',
    ]);
  });

  it('compra de turno es egreso y el texto se reconoce sin importar tildes ni mayúsculas', () => {
    const c = clasificarFilas(
      [
        fila('2026-12-14T10:00', -500000, 'Compra de turno'),
        fila('2026-12-14T10:00', -80000, 'COMISION DEL SISTEMA DE PAGO'),
      ],
      ajustes,
    );
    expect(c.map((x) => x.categoria)).toEqual(['compra_turno', 'costo_recarga']);
  });

  it('el IVA se busca en el mismo minuto, no en otro', () => {
    const c = clasificarFilas(
      [
        fila('2026-12-14T10:00', -56400, 'Pedido'),
        fila('2026-12-14T10:01', -10716, 'Cobro de IVA'),
      ],
      ajustes,
    );
    expect(c[0]?.categoria).toBe('por_clasificar');
    expect(c[1]?.categoria).toBe('iva');
    expect(c[1]?.aviso).toBeDefined();
  });

  it('dos viajes en el mismo minuto se emparejan por importe', () => {
    const filas = [
      fila('2026-12-14T10:00', -10716, 'Cobro de IVA'),
      fila('2026-12-14T10:00', -40800, 'Pedido'),
      fila('2026-12-14T10:00', -20000, 'Pedido'),
      fila('2026-12-14T10:00', -7752, 'Cobro de IVA'),
      fila('2026-12-14T10:00', -56400, 'Pedido'),
      fila('2026-12-14T10:00', -20000, 'Pedido'),
    ];
    const c = clasificarFilas(filas, ajustes);
    expect(c.map((x) => x.categoria)).toEqual([
      'iva',
      'comision',
      'cargo_fijo',
      'iva',
      'comision',
      'cargo_fijo',
    ]);
    const viajes = deducirViajes(
      filas.map((f, i) => ({ ...f, categoria: c[i]?.categoria ?? 'por_clasificar' })),
      ajustes,
    );
    expect(viajes.map((v) => [v.precio, v.iva])).toEqual([
      [360000, 3],
      [490000, 0],
    ]);
  });

  it('una comisión de 200 con su IVA de 38 es comisión, no cargo fijo', () => {
    const c = clasificarFilas(
      [fila('2026-12-14T10:00', -20000, 'Pedido'), fila('2026-12-14T10:00', -3800, 'Cobro de IVA')],
      ajustes,
    );
    expect(c[0]?.categoria).toBe('comision');
  });
});

describe('Tarifas con fecha de vigencia', () => {
  const ajustes = ajustesPrueba({
    tarifas: [
      { desde: '2000-01-01T00:00', porcentajeBp: 1200, cargoFijo: 20000 },
      { desde: '2027-01-01T00:00', porcentajeBp: 1000, cargoFijo: 30000 },
    ],
  });

  it('usa el porcentaje y el cargo fijo vigentes en la fecha del viaje', () => {
    expect(precioDesdeComision(-56400, tarifaVigente(ajustes.tarifas, '2026-12-31T23:59'))).toBe(
      490000,
    );
    expect(precioDesdeComision(-50000, tarifaVigente(ajustes.tarifas, '2027-01-02T08:00'))).toBe(
      530000,
    );
  });

  it('el cargo fijo nuevo se reconoce desde su fecha', () => {
    const c = clasificarFilas(
      [{ fecha: '2027-01-02T08:00', importe: -30000, tipo: 'Pedido' }],
      ajustes,
    );
    expect(c[0]?.categoria).toBe('cargo_fijo');
  });
});

describe('Duplicados entre importaciones', () => {
  const a: FilaMaxim = { fecha: '2026-12-14T07:15', importe: -20000, tipo: 'Pedido' };
  const b: FilaMaxim = { fecha: '2026-12-14T07:15', importe: -56400, tipo: 'Pedido' };

  it('volver a pegar lo mismo no duplica nada', () => {
    const r = separarRepetidas([a, b], [a, b]);
    expect(r.yaImportada).toEqual([true, true]);
    expect(r.avisos).toEqual([]);
  });

  it('dos filas iguales en la misma importación se conservan y se avisa', () => {
    const r = separarRepetidas([a, a, b], []);
    expect(r.yaImportada).toEqual([false, false, false]);
    expect(r.avisos).toHaveLength(1);
  });

  it('si antes había una y ahora vienen dos iguales, solo la segunda es nueva', () => {
    const r = separarRepetidas([a, a], [a]);
    expect(r.yaImportada).toEqual([true, false]);
  });

  const conCom = (f: FilaMaxim, comentario: string): FilaMaxim => ({ ...f, comentario });

  it('no usa el orden de las filas: la misma tabla en otro orden no duplica', () => {
    const x = conCom(a, 'Deducción del cliente, ID 1157300149');
    const y = conCom(b, 'Intereses sobre el pedido ID 1157300149');
    expect(separarRepetidas([y, x], [x, y]).yaImportada).toEqual([true, true]);
  });

  it('mismo minuto, importe y tipo pero otro comentario: es un movimiento distinto', () => {
    const viejo = conCom(a, 'Deducción del cliente, ID 111111111');
    const nuevo = conCom(a, 'Deducción del cliente, ID 222222222');
    expect(separarRepetidas([viejo, nuevo], [viejo]).yaImportada).toEqual([true, false]);
  });

  it('el comentario partido en renglones (PDF) o con otras tildes cuenta como el mismo', () => {
    const csv = conCom(b, 'Intereses sobre el pedido ID 11573001490225951');
    const pdf = conCom(b, 'Intereses sobre el\npedido ID 1157300149\n0225951');
    expect(separarRepetidas([pdf], [csv]).yaImportada).toEqual([true]);
  });

  it('las filas viejas toman el comentario de su movimiento y se separan las «Por clasificar»', () => {
    const filas: FilaGuardada[] = [
      { ...a, id: 'f1', clave: 'x', importacionId: 'i' },
      { ...b, id: 'f2', clave: 'y', importacionId: 'i' },
    ];
    const base = { cuenta: 'maxim', origen: 'importado', creadoEn: AHORA } as const;
    const movs: Movimiento[] = [
      {
        ...base,
        id: 'm1',
        fecha: a.fecha,
        monto: 20000,
        categoria: 'cargo_fijo',
        filaId: 'f1',
        comentarioMaxim: 'Deducción del cliente, ID 9',
      },
      {
        ...base,
        id: 'm2',
        fecha: b.fecha,
        monto: 56400,
        categoria: 'por_clasificar',
        filaId: 'f2',
        comentarioMaxim: 'Intereses sobre el pedido ID 9',
      },
    ];
    const g = prepararGuardadas(filas, movs);
    expect(g.buenas.map((f) => f.comentario)).toEqual(['Deducción del cliente, ID 9']);
    expect(g.porArreglar).toEqual([
      { fila: { ...filas[1], comentario: 'Intereses sobre el pedido ID 9' }, movimientoId: 'm2' },
    ]);
    const nueva = conCom(b, 'Intereses sobre el pedido ID 9');
    const r = separarRepetidas(
      [nueva],
      g.porArreglar.map((x) => x.fila),
    );
    expect(r.coincide).toEqual([0]);
  });

  it('una fila guardada sin comentario se reconoce por fecha, importe y tipo', () => {
    expect(separarRepetidas([conCom(a, 'Deducción del cliente, ID 1')], [a]).yaImportada).toEqual([
      true,
    ]);
  });
});

describe('Viaje escrito a mano + importación', () => {
  const ajustes = ajustesPrueba();
  const texto = [
    '1\t14.12.2026 07:15\t-564,00\tPedido',
    '2\t14.12.2026 07:15\t-107,16\tCobro de IVA',
    '3\t14.12.2026 07:15\t-200,00\tPedido',
  ].join('\n');

  it('si el viaje ya estaba escrito, la importación le une los descuentos y no duplica el ingreso', () => {
    const manual = registrarViajeManual(
      { precio: 490000, fecha: '2026-12-14T07:11', cuenta: 'banco' },
      [],
      ajustes,
      () => 'manual1',
      AHORA,
    );
    expect(manual.tipo).toBe('nuevo');
    const r = importar(texto, ajustes, [manual.viaje]);
    expect(r.viajesUnidos).toBe(1);
    expect(r.viajesCalculados).toBe(0);
    expect(r.nuevos.filter((m) => m.categoria === 'viaje')).toHaveLength(0);
    expect(r.nuevos.filter((m) => m.viajeId === 'manual1')).toHaveLength(3);
    const s = resumir([manual.viaje, ...r.nuevos], '2026-12-14T00:00', '2026-12-15T00:00');
    expect(s.ingresos).toBe(490000);
  });

  it('si el viaje se escribe después, se une con el calculado y queda confirmado', () => {
    const r = importar(texto, ajustes);
    const res = registrarViajeManual(
      { precio: 490000, fecha: '2026-12-14T07:20', cuenta: 'banco' },
      r.nuevos,
      ajustes,
      () => 'x',
      AHORA,
    );
    expect(res.tipo).toBe('unido');
    expect(res.viaje.estadoViaje).toBe('confirmado');
    expect(res.viaje.cuenta).toBe('banco');
  });

  it('no se une si pasan más de 5 minutos o el precio es otro', () => {
    const r = importar(texto, ajustes);
    const lejos = registrarViajeManual(
      { precio: 490000, fecha: '2026-12-14T07:21', cuenta: 'efectivo' },
      r.nuevos,
      ajustes,
      () => 'x',
      AHORA,
    );
    const otroPrecio = registrarViajeManual(
      { precio: 500000, fecha: '2026-12-14T07:15', cuenta: 'efectivo' },
      r.nuevos,
      ajustes,
      () => 'y',
      AHORA,
    );
    expect(lejos.tipo).toBe('nuevo');
    expect(otroPrecio.tipo).toBe('nuevo');
  });
});

describe('Viajes de calle (por fuera de la app)', () => {
  const ajustes = ajustesPrueba();
  const texto = [
    '1\t14.12.2026 07:15\t-564,00\tPedido',
    '2\t14.12.2026 07:15\t-107,16\tCobro de IVA',
    '3\t14.12.2026 07:15\t-200,00\tPedido',
  ].join('\n');
  const calle = (existentes: Movimiento[] = []) =>
    registrarViajeManual(
      { precio: 490000, fecha: '2026-12-14T07:15', cuenta: 'efectivo', deCalle: true },
      existentes,
      ajustes,
      () => 'calle1',
      AHORA,
    );

  it('no se une con un viaje de Maxim aunque tenga el mismo precio y la misma hora', () => {
    const r = importar(texto, ajustes);
    const res = calle(r.nuevos);
    expect(res.tipo).toBe('nuevo');
    expect(res.viaje.deCalle).toBe(true);
    const s = resumir([...r.nuevos, res.viaje], '2026-12-14T00:00', '2026-12-15T00:00');
    expect(s.viajes).toBe(2);
    expect(s.ingresos).toBe(980000);
    expect(s.viajesCalle).toEqual({ cantidad: 1, monto: 490000 });
  });

  it('la importación no le pega descuentos de Maxim a un viaje de calle', () => {
    const res = calle();
    const r = importar(texto, ajustes, [res.viaje]);
    expect(r.viajesUnidos).toBe(0);
    expect(r.viajesCalculados).toBe(1);
    expect(r.nuevos.some((m) => m.viajeId === 'calle1')).toBe(false);
  });

  it('suma al efectivo y no cambia el saldo Maxim', () => {
    const r = importar(texto, ajustes);
    const sin = calcularSaldos(r.nuevos, ajustes);
    const con = calcularSaldos([...r.nuevos, calle(r.nuevos).viaje], ajustes);
    expect(con.efectivo - sin.efectivo).toBe(490000);
    expect(con.maxim).toBe(sin.maxim);
    expect(con.banco).toBe(sin.banco);
  });
});

describe('Deuda de la chaqueta', () => {
  it('solo la reducen los abonos posteriores a la fecha de corte, por su valor real', () => {
    const ajustes = ajustesPrueba({
      deudaChaqueta: { monto: 6694500, fecha: '2026-12-14T21:53' },
    });
    const texto = [
      '1\t14.12.2026 21:53\t-1 000,00\tCompensación de la cuenta adicional',
      '2\t15.12.2026 08:00\t-1 250,00\tCompensación de la cuenta adicional',
      '3\t16.12.2026 08:00\t-900,00\tCompensación de la cuenta adicional',
    ].join('\n');
    const r = importar(texto, ajustes);
    expect(deudaChaqueta(r.nuevos, ajustes)).toEqual({
      pendiente: 6694500 - 215000,
      abonado: 215000,
    });
    // En la ganancia solo cuenta lo abonado, no la deuda completa.
    const s = resumir(r.nuevos, '2026-12-15T00:00', '2026-12-17T00:00');
    expect(s.ganancia).toBe(-215000);
  });
});

describe('Lectura de la tabla pegada', () => {
  it('lee una celda por renglón (como al copiar desde el celular)', () => {
    const texto = [
      '#',
      'Fecha',
      'Importe',
      'Tipo',
      '1',
      '14.12.2026 19:33',
      '-1 000,00',
      'Pedido',
    ].join('\n');
    expect(leerTablaPegada(texto).filas).toEqual([
      { fecha: '2026-12-14T19:33', importe: -100000, tipo: 'Pedido' },
    ]);
  });

  it('avisa si no encuentra fechas', () => {
    expect(leerTablaPegada('hola').problemas).toHaveLength(1);
  });

  it('avisa si una fila no tiene importe válido', () => {
    const r = leerTablaPegada('1\t14.12.2026 19:33\tabc\tPedido');
    expect(r.filas).toHaveLength(0);
    expect(r.problemas).toHaveLength(1);
  });
});
