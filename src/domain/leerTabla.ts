import { leerImporteWeb } from './dinero';
import { leerFechaWeb } from './fechas';
import type { FilaMaxim } from './types';

/**
 * Lee la tabla "Historia de movimientos en la cuenta" pegada desde driver-latam.taxsee.com.
 * Columnas: #, Fecha, Importe, Tipo.
 *
 * Al copiar una tabla, cada navegador la pega distinto: con tabuladores, una celda por renglón,
 * con espacios duros o con el separador de miles convertido en salto de línea. Por eso no se lee
 * columna por columna: se buscan las FECHAS como puntos de referencia y se lee lo que sigue a cada
 * una (primero el importe, luego el tipo).
 */

const FECHA = /(\d{1,2}\.\d{1,2}\.\d{4})[\s ]+(\d{1,2}:\d{2}(?::\d{2})?)/g;
/** Importe al comienzo del texto: signo, cifras con separador de miles de cualquier tipo, coma decimal. */
const IMPORTE =
  /^[\s    ]*([-+−‒–—]?[\s ]*\d{1,3}(?:[\s    ]+\d{3}(?!\d))*(?:,\d{1,2})?|[-+−‒–—]?\d+(?:,\d{1,2})?)/;

export interface ResultadoLectura {
  filas: FilaMaxim[];
  problemas: string[];
}

export function leerTablaPegada(texto: string): ResultadoLectura {
  const filas: FilaMaxim[] = [];
  const problemas: string[] = [];
  const coincidencias = [...texto.matchAll(FECHA)];

  coincidencias.forEach((m, i) => {
    const textoFecha = `${m[1]} ${m[2]}`;
    const fecha = leerFechaWeb(textoFecha);
    const inicio = (m.index ?? 0) + m[0].length;
    const fin = coincidencias[i + 1]?.index ?? texto.length;
    const resto = texto.slice(inicio, fin);

    if (!fecha) {
      problemas.push(`Fecha no válida: "${textoFecha}".`);
      return;
    }
    const mImporte = IMPORTE.exec(resto);
    const importe = mImporte ? leerImporteWeb(mImporte[1] ?? '') : null;
    if (!mImporte || importe === null) {
      problemas.push(`No se entendió el importe de la fila del ${textoFecha}.`);
      return;
    }
    const tipo = leerTipo(resto.slice(mImporte[0].length));
    if (!tipo) {
      problemas.push(`Falta el tipo en la fila del ${textoFecha}.`);
    }
    filas.push({ fecha, importe, tipo });
  });

  if (coincidencias.length === 0 && texto.trim() !== '') {
    problemas.push('No se encontró ninguna fecha con el formato 14.12.2026 19:33.');
  }
  return { filas, problemas };
}

/**
 * El tipo es el primer renglón con letras después del importe.
 * Se quita el número "#" de la fila siguiente si quedó pegado al final.
 */
function leerTipo(texto: string): string {
  const renglones = texto.split(/\r?\n/);
  for (const renglon of renglones) {
    const limpio = renglon
      .replace(/[\t    ]+/g, ' ')
      .replace(/\s+\d+\s*$/, '')
      .trim();
    if (/\p{L}/u.test(limpio)) return limpio.replace(/\s{2,}/g, ' ');
  }
  return '';
}
