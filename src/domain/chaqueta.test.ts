import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chaquetaPorDia, descuentosEstimados, diaDelAbono, estadoChaqueta } from './chaqueta';
import { clasificarFilas, type FilaConCategoria } from './clasificar';
import { construirImportacion } from './importar';
import { leerTablaPegada } from './leerTabla';
import { comisionDesdePrecio, precioDesdeComision, tieneChaquetaEn } from './tarifas';
import { AJUSTES_INICIALES, type Ajustes, type Movimiento } from './types';

const AHORA = '2026-12-15T10:00';

function ajustesPrueba(cambios: Partial<Ajustes> = {}): Ajustes {
  return structuredClone({ ...AJUSTES_INICIALES, ...cambios });
}

let n = 0;
function mov(datos: Partial<Movimiento> & Pick<Movimiento, 'fecha' | 'monto' | 'categoria'>) {
  return {
    id: `m${++n}`,
    cuenta: 'maxim',
    origen: 'manual',
    creadoEn: AHORA,
    ...datos,
  } as Movimiento;
}

const TARIFA = AJUSTES_INICIALES.tarifas[0];
if (!TARIFA) throw new Error('Falta la tarifa inicial');

describe('Comisión con y sin chaqueta', () => {
  it('con chaqueta 12 %: 564 de comisión → viaje de 4.900', () => {
    expect(precioDesdeComision(56400, TARIFA, true)).toBe(490000);
    expect(comisionDesdePrecio(490000, TARIFA, true)).toBe(56400);
  });

  it('sin chaqueta 20 %: viaje de 4.900 → 940 de comisión', () => {
    expect(comisionDesdePrecio(490000, TARIFA, false)).toBe(94000);
    expect(precioDesdeComision(94000, TARIFA, false)).toBe(490000);
  });

  it('una tarifa guardada antes (sin el dato) usa 20 % sin chaqueta', () => {
    const vieja = { desde: '2000-01-01T00:00', porcentajeBp: 1200, cargoFijo: 20000 };
    expect(comisionDesdePrecio(490000, vieja, false)).toBe(94000);
  });

  it('tiene chaqueta solo desde la fecha indicada', () => {
    const a = ajustesPrueba({ chaqueta: { tiene: true, desde: '2026-12-10T00:00', abonoBp: 500 } });
    expect(tieneChaquetaEn(a, '2026-12-09T23:59')).toBe(false);
    expect(tieneChaquetaEn(a, '2026-12-10T08:00')).toBe(true);
    const sin = ajustesPrueba({
      chaqueta: { tiene: false, desde: '2000-01-01T00:00', abonoBp: 500 },
    });
    expect(tieneChaquetaEn(sin, '2026-12-10T08:00')).toBe(false);
  });
});

describe('Abono de la chaqueta (5 % de los viajes del día)', () => {
  const ajustes = ajustesPrueba({ deudaChaqueta: { monto: 100000, fecha: '2026-12-01T00:00' } });

  it('lee el día del comentario de Maxim', () => {
    const m = mov({
      fecha: '2026-12-14T19:33',
      monto: 100000,
      categoria: 'dotacion',
      comentarioMaxim: 'Comisión adicional por los pedidos por 13.12.2026',
    });
    expect(diaDelAbono(m)).toBe('2026-12-13');
  });

  it('compara lo esperado con lo cobrado y no cuenta los viajes de calle', () => {
    const movs = [
      mov({ fecha: '2026-12-02T10:00', monto: 1000000, categoria: 'viaje' }),
      mov({ fecha: '2026-12-02T11:00', monto: 500000, categoria: 'viaje', deCalle: true }),
      mov({
        fecha: '2026-12-02T19:33',
        monto: 50000,
        categoria: 'dotacion',
        comentarioMaxim: 'Comisión adicional por los pedidos por 02.12.2026',
      }),
      mov({ fecha: '2026-12-03T10:00', monto: 600000, categoria: 'viaje' }),
    ];
    expect(chaquetaPorDia(movs, ajustes)).toEqual([
      { dia: '2026-12-02', base: 1000000, esperado: 50000, cobrado: 50000, diferencia: 0 },
      { dia: '2026-12-03', base: 600000, esperado: 30000, cobrado: null, diferencia: null },
    ]);
    const e = estadoChaqueta(movs, ajustes);
    expect(e.pendiente).toBe(50000);
    expect(e.porCobrar).toBe(30000);
    expect(e.pendienteEstimado).toBe(20000);
    expect(e.promedioDiario).toBe(50000);
    expect(e.diasParaTerminar).toBe(1);
  });

  it('deja de cobrar cuando la chaqueta queda paga', () => {
    const movs = [mov({ fecha: '2026-12-02T10:00', monto: 10000000, categoria: 'viaje' })];
    expect(chaquetaPorDia(movs, ajustes)[0]?.esperado).toBe(100000);
  });

  it('sin chaqueta no espera abono', () => {
    const sin = { ...ajustes, chaqueta: { tiene: false, desde: '2000-01-01T00:00', abonoBp: 500 } };
    const movs = [mov({ fecha: '2026-12-02T10:00', monto: 1000000, categoria: 'viaje' })];
    expect(chaquetaPorDia(movs, sin)).toEqual([]);
  });
});

describe('Descuentos que todavía no llegan', () => {
  it('viaje de captura sin comisión importada: comisión, IVA, cargo fijo y chaqueta', () => {
    const ajustes = ajustesPrueba();
    const movs = [
      mov({ fecha: '2026-12-16T10:00', monto: 490000, categoria: 'viaje', deCaptura: true }),
    ];
    const d = descuentosEstimados(movs, ajustes);
    // 4.700 × 12 % = 564; IVA 19 % = 107,16; cargo fijo 200; chaqueta 5 % de 4.900 = 245.
    expect(d).toEqual({
      viajes: 1,
      comision: 56400,
      iva: 10716,
      cargoFijo: 20000,
      chaqueta: 24500,
      total: 111616,
    });
  });

  it('no cuenta viajes de calle ni viajes que ya tienen su comisión', () => {
    const ajustes = ajustesPrueba();
    const v = mov({ fecha: '2026-12-16T10:00', monto: 490000, categoria: 'viaje' });
    const movs = [
      v,
      mov({ fecha: '2026-12-16T10:00', monto: 56400, categoria: 'comision', viajeId: v.id }),
      mov({ fecha: '2026-12-16T11:00', monto: 490000, categoria: 'viaje', deCalle: true }),
    ];
    const d = descuentosEstimados(movs, ajustes);
    expect(d.viajes).toBe(0);
    expect(d.comision).toBe(0);
  });
});

const ARCHIVO_REAL = new URL('./datos-privados/movimientos_maxim.csv', import.meta.url);
const HAY_ARCHIVO_REAL = existsSync(ARCHIVO_REAL);

/** Con el archivo real del conductor (no se sube a GitHub; allá esta parte se salta). */
describe.skipIf(!HAY_ARCHIVO_REAL)('Chaqueta con movimientos_maxim.csv', () => {
  const ajustes = ajustesPrueba();
  const { filas } = leerTablaPegada(HAY_ARCHIVO_REAL ? readFileSync(ARCHIVO_REAL, 'utf8') : '');
  const clasif = clasificarFilas(filas, ajustes);
  const conCategoria: FilaConCategoria[] = filas.map((f, i) => ({
    ...f,
    categoria: clasif[i]?.categoria ?? 'por_clasificar',
  }));
  let k = 0;
  const r = construirImportacion(conCategoria, [], ajustes, () => `id${++k}`, AHORA);
  const dias = chaquetaPorDia(r.nuevos, ajustes);

  // El 10/12 cuadra porque se suma el abono de deuda del cliente (900 × 5 % = 45).
  // El 07/12 Maxim cobró 680 menos: es el 5 % del viaje de 13.600 que tuvo cashback de 2.600;
  // parece que ese viaje no cuenta para la chaqueta. Es un solo caso, así que se muestra como
  // diferencia en vez de volverlo regla.
  it('el 5 % de los viajes del día cuadra con lo cobrado, salvo el 07/12', () => {
    const diferencias = Object.fromEntries(dias.map((d) => [d.dia, d.diferencia]));
    expect(diferencias).toEqual({
      '2026-12-03': 0,
      '2026-12-04': 0,
      '2026-12-07': -68000,
      '2026-12-09': 0,
      '2026-12-10': 0,
      '2026-12-11': 0,
      '2026-12-14': 0,
    });
  });

  it('deuda pendiente 66.945', () => {
    const e = estadoChaqueta(r.nuevos, ajustes);
    expect(e.abonado).toBe(1305500);
    expect(e.pendiente).toBe(6694500);
    expect(e.porCobrar).toBe(0);
  });
});
