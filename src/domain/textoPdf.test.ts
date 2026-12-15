import { existsSync, readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { clasificarFilas } from './clasificar';
import { separarRepetidas } from './duplicados';
import { leerTablaPegada } from './leerTabla';
import { pedazosDelPdf, type TextoPosicionado, textoDePaginas } from './textoPdf';
import { AJUSTES_INICIALES } from './types';

/** Lee un PDF con pdf.js igual que la app, y luego la tabla. */
async function leerPdf(ruta: URL) {
  const tarea = getDocument({ data: new Uint8Array(readFileSync(ruta)), verbosity: 0 });
  try {
    return leerTablaPegada(textoDePaginas(await pedazosDelPdf(await tarea.promise)));
  } finally {
    await tarea.destroy();
  }
}

const leerCsv = (ruta: URL) => leerTablaPegada(readFileSync(ruta, 'utf8'));

/** Pedazo de texto de 10 puntos en (x, y). */
const p = (texto: string, x: number, y: number): TextoPosicionado => ({
  texto,
  x,
  y,
  ancho: texto.length * 5,
  alto: 10,
});

describe('Rearmar la tabla desde las posiciones del PDF', () => {
  it('separa celdas por los huecos grandes y une los pedazos de una misma celda', () => {
    const texto = textoDePaginas([
      [
        p('1', 10, 100),
        p('14.12.2026 19:33', 40, 100),
        p('-1', 160, 100),
        p('000,00', 173, 100),
        p('Pedido', 240, 100),
      ],
    ]);
    expect(texto).toBe('1\t14.12.2026 19:33\t-1 000,00\tPedido');
  });

  it('pega a su fila el comentario partido en dos renglones y la hora debajo de la fecha', () => {
    const texto = textoDePaginas([
      [
        p('Historia de movimientos en la cuenta', 10, 20),
        p('1', 10, 100),
        p('14.12.2026', 40, 100),
        p('-588,00', 160, 100),
        p('Pedido', 240, 100),
        p('Intereses sobre el', 320, 100),
        p('19:33', 40, 112),
        p('pedido ID 11573001490988409', 320, 112),
        p('2', 10, 130),
        p('07.12.2026 19:33', 40, 130),
        p('-1 865,00', 160, 130),
        p('Compensación', 240, 130),
        p('Comisión adicional por los pedidos por', 320, 130),
        p('07.12.2026', 320, 142),
        p('https://driver-latam.taxsee.com 1/3', 10, 400),
      ],
    ]);
    expect(texto.split('\n')).toEqual([
      'Historia de movimientos en la cuenta',
      '1\t14.12.2026 19:33\t-588,00\tPedido\tIntereses sobre el pedido ID 11573001490988409',
      '2\t07.12.2026 19:33\t-1 865,00\tCompensación\tComisión adicional por los pedidos por 07.12.2026',
      'https://driver-latam.taxsee.com 1/3',
    ]);
  });

  it('un PDF sin texto (una foto) da texto vacío', () => {
    expect(textoDePaginas([[], []])).toBe('');
  });
});

/** PDFs de prueba con datos inventados, impresos desde Chrome como la página de Maxim. */
const CSV_INVENTADO = new URL('./fixtures/tabla-inventada.csv', import.meta.url);

describe('PDF impreso desde el navegador (datos inventados)', () => {
  const esperado = leerCsv(CSV_INVENTADO);

  it.each([
    ['página ancha (computador)', 'tabla-inventada-ancha.pdf'],
    ['página angosta (celular): comentarios y fechas partidos', 'tabla-inventada-angosta.pdf'],
    [
      'angosta y con las celdas centradas (la fecha en la mitad de la fila)',
      'tabla-inventada-centrada.pdf',
    ],
  ])('%s: las mismas filas que el CSV', async (_nombre, archivo) => {
    const leido = await leerPdf(new URL(`./fixtures/${archivo}`, import.meta.url));
    expect(esperado.filas).toHaveLength(21);
    expect(leido.problemas).toEqual([]);
    expect(leido.filas).toEqual(esperado.filas);
  });
});

/**
 * Con los datos reales del conductor (no se suben al repositorio público; en GitHub se salta).
 */
const PRIVADOS = new URL('./datos-privados/', import.meta.url);
const HAY_PRIVADOS = existsSync(new URL('real-ancho.pdf', PRIVADOS));

describe.skipIf(!HAY_PRIVADOS)('PDF con movimientos_maxim (datos reales)', () => {
  it.each(['real-ancho.pdf', 'real-angosto.pdf', 'real-medio.pdf', 'real-angosto-medio.pdf'])(
    '%s: las 186 filas iguales al CSV',
    async (archivo) => {
      const esperado = leerCsv(new URL('movimientos_maxim.csv', PRIVADOS));
      const leido = await leerPdf(new URL(archivo, PRIVADOS));
      expect(leido.problemas).toEqual([]);
      expect(leido.filas).toHaveLength(186);
      expect(leido.filas).toEqual(esperado.filas);
    },
  );
});

const HAY_PDF_15 = existsSync(new URL('real-2026-12-15.pdf', PRIVADOS));

describe.skipIf(!HAY_PDF_15)('PDF del 15/12 sobre lo ya importado del CSV (datos reales)', () => {
  it('201 filas: 186 ya estaban (sin usar # ni el orden) y 15 nuevas, nada por clasificar', async () => {
    const leido = await leerPdf(new URL('real-2026-12-15.pdf', PRIVADOS));
    const csv = leerCsv(new URL('movimientos_maxim.csv', PRIVADOS));
    expect(leido.problemas).toEqual([]);
    expect(leido.filas).toHaveLength(201);
    const sep = separarRepetidas(leido.filas, csv.filas);
    expect(sep.yaImportada.filter(Boolean)).toHaveLength(186);
    const nuevas = leido.filas.filter((_, i) => !sep.yaImportada[i]);
    expect(nuevas.every((f) => f.fecha.startsWith('2026-12-15'))).toBe(true);
    const clasif = clasificarFilas(leido.filas, AJUSTES_INICIALES);
    expect(clasif.filter((c) => c.categoria === 'por_clasificar')).toEqual([]);
  });
});
