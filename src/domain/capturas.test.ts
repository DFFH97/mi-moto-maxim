import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createWorker, OEM } from 'tesseract.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  avisosDeCapturas,
  leerTextoCaptura,
  type PedidoLeido,
  planificarCapturas,
  type TarjetaPedido,
  viajesDeCapturas,
} from './capturas';
import { clasificarFilas, type FilaConCategoria } from './clasificar';
import { resumir } from './cuentas';
import { construirImportacion } from './importar';
import { leerTablaPegada } from './leerTabla';
import { AJUSTES_INICIALES, type Movimiento } from './types';

const AHORA = '2026-12-15T10:00';
const ajustes = structuredClone(AJUSTES_INICIALES);

/** Texto con la misma forma que da el OCR de "Mis pedidos" (valores inventados). */
const TEXTO_OCR = [
  '$3600',
  'Calle Falsa 123 (d-o Barrio Inventado)',
  'Pedido cumplido / 14 diciembre 2026, 12:23',
  'Maxim Colombia, Moto Viajes',
  '$5100 1',
  'Carrera 0 #00-00 (d-o Prueba)',
  'Pedido cumplido / 14 diciembre 2026, 15:52',
  'Maxim Colombia, Moto Viajes',
  '$4800 *',
  'Pedido cumplido / 15 diciembre 2026, 5:52',
  'Maxim Colombia, Moto Viajes',
  '$5000',
  'Pedido cancelado / 15 diciembre 2026, 6:10',
  'Maxim Colombia, Moto Viajes',
  '$7300',
  'Avenida Imaginaria 45 (d-o Norte)',
].join('\n');

describe('Leer el texto de una captura de "Mis pedidos"', () => {
  const r = leerTextoCaptura(TEXTO_OCR);

  it('saca solo fecha y precio de cada pedido cumplido; ignora íconos y direcciones', () => {
    expect(r.tarjetas).toEqual([
      { fecha: '2026-12-14T12:23', precio: 360000 },
      { fecha: '2026-12-14T15:52', precio: 510000 },
      { fecha: '2026-12-15T05:52', precio: 480000 },
    ]);
    expect(JSON.stringify(r)).not.toMatch(/Calle|Carrera|Avenida/);
  });

  it('avisa del pedido cancelado y de la tarjeta cortada sin fecha', () => {
    expect(r.omitidas.map((o) => o.texto)).toEqual([
      'Pedido del 15 diciembre 6:10: no está cumplido (cancelado), no cuenta.',
      'Una tarjeta quedó cortada abajo: se ve el precio, pero no la fecha. Si no sale en otra captura, toma una más abajo.',
    ]);
  });

  it('tarjeta cortada arriba (sin precio): se omite y se avisa', () => {
    const c = leerTextoCaptura('Calle 68\nPedido cumplido / 14 diciembre 2026, 12:23\n');
    expect(c.tarjetas).toEqual([]);
    expect(c.omitidas[0]?.texto).toMatch(/el precio no se ve completo/);
  });

  it('acepta $ leído como S, decimales y la barra leída como l', () => {
    const c = leerTextoCaptura('S5333.6\nPedido cumplido l 3 enero 2027, 07:05');
    expect(c.tarjetas).toEqual([{ fecha: '2027-01-03T07:05', precio: 533360 }]);
  });

  it('imagen borrosa: una letra suelta después del $ no impide leer el precio', () => {
    const c = leerTextoCaptura('$a4800 *\nPedido cumplido / 15 diciembre 2026, 5:52');
    expect(c.tarjetas).toEqual([{ fecha: '2026-12-15T05:52', precio: 480000 }]);
  });

  it('una dirección corta con S y números no se toma como precio', () => {
    const c = leerTextoCaptura('Sa 12\nPedido cumplido / 15 diciembre 2026, 5:52');
    expect(c.tarjetas).toEqual([]);
  });
});

/** Un viaje de prueba. */
function viaje(id: string, fecha: string, monto: number, extra: Partial<Movimiento> = {}) {
  return {
    id,
    fecha,
    monto,
    categoria: 'viaje',
    cuenta: 'efectivo',
    origen: 'calculado',
    estadoViaje: 'calculado',
    creadoEn: AHORA,
    ...extra,
  } as Movimiento;
}

const t = (fecha: string, precio: number): TarjetaPedido => ({ fecha, precio });
const tipos = (p: PedidoLeido[]) => p.map((x) => `${x.fecha.slice(11)} ${x.accion.tipo}`);

describe('No releer viajes', () => {
  it('confirma el calculado a la misma hora, y crea nuevo si todavía no se importó', () => {
    const movs = [viaje('c1', '2026-12-14T15:52', 510000)];
    const plan = planificarCapturas(
      [t('2026-12-14T15:52', 510000), t('2026-12-15T05:37', 510000)],
      movs,
      ajustes,
    );
    expect(tipos(plan)).toEqual(['15:52 confirmar', '05:37 nuevo']);
  });

  it('las capturas que se solapan no cuentan dos veces el mismo viaje', () => {
    const movs = [viaje('c1', '2026-12-09T09:07', 420000)];
    const primera = [t('2026-12-09T09:07', 420000), t('2026-12-10T11:26', 690000)];
    const plan1 = planificarCapturas(primera, movs, ajustes);
    const guardados = viajesDeCapturas(
      plan1.map((pedido) => ({ pedido, precio: pedido.precio, cuenta: 'efectivo' })),
      () => 'n1',
      AHORA,
    );
    const despues = [...movs.filter((m) => !guardados.some((g) => g.id === m.id)), ...guardados];

    // La segunda captura vuelve a mostrar el viaje de 11:26 y trae uno nuevo.
    const plan2 = planificarCapturas(
      [t('2026-12-10T11:26', 690000), t('2026-12-11T18:33', 480000)],
      despues,
      ajustes,
    );
    expect(tipos(plan2)).toEqual(['11:26 ya_registrado', '18:33 nuevo']);

    // Leer otra vez la primera captura completa: nada nuevo.
    expect(tipos(planificarCapturas(primera, despues, ajustes))).toEqual([
      '09:07 ya_registrado',
      '11:26 ya_registrado',
    ]);
  });

  it('el mismo viaje en dos capturas de la misma tanda se cuenta una vez', () => {
    const plan = planificarCapturas(
      [t('2026-12-11T18:33', 480000), t('2026-12-11T18:33', 480000)],
      [],
      ajustes,
    );
    expect(tipos(plan)).toEqual(['18:33 nuevo', '18:33 repetido']);
  });

  it('un viaje escrito a mano y confirmado (mismo precio, 5 minutos o menos) no se repite', () => {
    const movs = [
      viaje('m1', '2026-12-11T18:30', 480000, { origen: 'manual', estadoViaje: 'confirmado' }),
    ];
    expect(tipos(planificarCapturas([t('2026-12-11T18:33', 480000)], movs, ajustes))).toEqual([
      '18:33 ya_registrado',
    ]);
  });

  it('un viaje de calle a la misma hora no cuenta: el de Maxim sí se agrega', () => {
    const movs = [
      viaje('k1', '2026-12-11T18:33', 480000, {
        origen: 'manual',
        estadoViaje: 'confirmado',
        deCalle: true,
      }),
    ];
    expect(tipos(planificarCapturas([t('2026-12-11T18:33', 480000)], movs, ajustes))).toEqual([
      '18:33 nuevo',
    ]);
  });

  it('si la captura trae otro precio, se confirma con el precio de la captura', () => {
    const movs = [viaje('c1', '2026-12-14T15:52', 500000)];
    const [pedido] = planificarCapturas([t('2026-12-14T15:52', 510000)], movs, ajustes);
    if (!pedido) throw new Error('sin pedido');
    const [guardado] = viajesDeCapturas(
      [{ pedido, precio: pedido.precio, cuenta: 'banco' }],
      () => 'x',
      AHORA,
    );
    expect(guardado).toMatchObject({
      id: 'c1',
      monto: 510000,
      cuenta: 'banco',
      estadoViaje: 'confirmado',
      deCaptura: true,
    });
  });

  it('un viaje nuevo de captura se une con su comisión al importar (sin duplicar ingreso)', () => {
    const [pedido] = planificarCapturas([t('2026-12-14T15:52', 510000)], [], ajustes);
    if (!pedido) throw new Error('sin pedido');
    const nuevos = viajesDeCapturas(
      [{ pedido, precio: 510000, cuenta: 'efectivo' }],
      () => 'cap1',
      AHORA,
    );
    const { filas } = leerTablaPegada(
      [
        '1\t14.12.2026 15:52\t-588,00\tPedido\tIntereses sobre el pedido ID 11500000000000009',
        '2\t14.12.2026 15:52\t-111,72\tCobro de IVA\tIVA a la comisión por el pedido ID 11500000000000009',
        '3\t14.12.2026 15:52\t-200,00\tPedido\tDeducción del cliente, ID 11500000000000009',
      ].join('\n'),
    );
    const clasif = clasificarFilas(filas, ajustes);
    const conCategoria: FilaConCategoria[] = filas.map((f, i) => ({
      ...f,
      categoria: clasif[i]?.categoria ?? 'por_clasificar',
    }));
    let n = 0;
    const imp = construirImportacion(conCategoria, nuevos, ajustes, () => `id${++n}`, AHORA);
    expect(imp.viajesUnidos).toBe(1);
    expect(imp.viajesCalculados).toBe(0);
    const s = resumir([...nuevos, ...imp.nuevos], '2026-12-14T00:00', '2026-12-15T00:00');
    expect(s.viajes).toBe(1);
    expect(s.ingresos).toBe(510000);
  });
});

/** OCR de verdad (Tesseract, el mismo que usa el celular) sobre capturas de prueba. */
describe('OCR de capturas', () => {
  const modulos = new URL('../../node_modules/', import.meta.url);
  let lector: Awaited<ReturnType<typeof createWorker>>;
  const leer = async (archivo: URL) =>
    leerTextoCaptura((await lector.recognize(fileURLToPath(archivo))).data.text);

  beforeAll(async () => {
    lector = await createWorker('spa', OEM.LSTM_ONLY, {
      langPath: fileURLToPath(new URL('@tesseract.js-data/spa/4.0.0_best_int', modulos)),
      gzip: true,
      cacheMethod: 'none',
    });
  }, 60_000);
  afterAll(async () => {
    await lector?.terminate();
  });

  it('dos capturas inventadas que se solapan: cada viaje una sola vez', async () => {
    const c1 = await leer(new URL('./fixtures/captura-inventada-1.png', import.meta.url));
    const c2 = await leer(new URL('./fixtures/captura-inventada-2.png', import.meta.url));
    expect(c1.tarjetas).toEqual([
      t('2026-12-09T09:07', 420000),
      t('2026-12-09T15:40', 360000),
      t('2026-12-10T11:26', 690000),
    ]);
    expect(c1.omitidas).toHaveLength(2); // el cancelado y la tarjeta cortada abajo
    expect(c2.tarjetas).toEqual([t('2026-12-11T18:33', 480000), t('2026-12-12T07:02', 1250000)]);
    expect(c2.omitidas).toHaveLength(2); // 11:26 sin precio (cortada) y el cancelado

    // Avisos: el 11:26 cortado arriba en la 2a se leyó en la 1a; la tarjeta cortada abajo en la
    // 1a (18:33) sale completa en la 2a; el cancelado sale una vez. Da igual el orden.
    const solo = ['Pedido del 10 diciembre 12:05: no está cumplido (cancelado), no cuenta.'];
    expect(avisosDeCapturas([c1, c2])).toEqual(solo);
    expect(avisosDeCapturas([c2, c1])).toEqual(solo);
    expect(avisosDeCapturas([c1])).toHaveLength(2);

    const plan = planificarCapturas([...c1.tarjetas, ...c2.tarjetas], [], ajustes);
    expect(plan.map((p) => p.accion.tipo)).toEqual(['nuevo', 'nuevo', 'nuevo', 'nuevo', 'nuevo']);
  }, 60_000);

  const REAL = new URL('./datos-privados/captura-pedidos-1.png', import.meta.url);
  it.skipIf(!existsSync(REAL))(
    'captura real del conductor (no se sube)',
    async () => {
      const c = await leer(REAL);
      expect(c.tarjetas).toEqual([
        t('2026-12-14T15:52', 510000),
        t('2026-12-15T05:37', 510000),
        t('2026-12-15T05:52', 480000),
      ]);
      expect(avisosDeCapturas([c])).toEqual([
        'Pedido del 14 diciembre 12:23: el precio no se ve completo en la captura.',
      ]);
    },
    60_000,
  );
});
