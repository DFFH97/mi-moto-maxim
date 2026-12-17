import { leerImporteWeb } from './dinero';
import { leerFechaWeb } from './fechas';
import type { FilaMaxim } from './types';

/**
 * Lee la tabla "Historia de movimientos en la cuenta" de driver-latam.taxsee.com.
 * Columnas: #, Fecha, Importe, Tipo, Comentarios (la última puede faltar o venir vacía).
 *
 * Sirve para el texto pegado y para el archivo CSV separado por punto y coma.
 *
 * Al copiar una tabla, cada navegador la pega distinto: con tabuladores, una celda por renglón,
 * con espacios duros o con el separador de miles convertido en salto de línea. Por eso no se lee
 * renglón por renglón: se buscan las FECHAS (con hora) como puntos de referencia y se lee lo que
 * sigue a cada una: primero el importe y luego las celdas Tipo y Comentarios.
 */

const FECHA = /(\d{1,2}\.\d{1,2}\.\d{4})[\s ]+(\d{1,2}:\d{2}(?::\d{2})?)/g;
/** Separadores de celda que puede haber antes del importe. */
const ANTES_IMPORTE = /^[\s    ;]*/;
/** Importe: signo, cifras con separador de miles de cualquier tipo, coma decimal. */
const IMPORTE =
  /^([-+−‒–—]?[\s ]*\d{1,3}(?:[\s    ]+\d{3}(?!\d))*(?:,\d{1,2})?|[-+−‒–—]?\d+(?:,\d{1,2})?)/;
/** Separadores de celda: tabulador, salto de línea o punto y coma (CSV). */
const SEPARADOR_CELDA = /[\t\r\n;]+/;

export interface ResultadoLectura {
  filas: FilaMaxim[];
  problemas: string[];
}

export function leerTablaPegada(textoOriginal: string): ResultadoLectura {
  // Se quitan la marca invisible del comienzo de algunos CSV (BOM) y las comillas de Excel.
  const texto = textoOriginal.replace(/^﻿/, '').replace(/"/g, '');
  const filas: FilaMaxim[] = [];
  const problemas: string[] = [];
  const coincidencias = [...texto.matchAll(FECHA)];

  coincidencias.forEach((m, i) => {
    const textoFecha = `${m[1]} ${m[2]}`;
    const fecha = leerFechaWeb(textoFecha);
    const inicio = (m.index ?? 0) + m[0].length;
    const fin = coincidencias[i + 1]?.index ?? texto.length;
    const resto = texto.slice(inicio, fin).replace(ANTES_IMPORTE, '');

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
    const [tipo = '', comentario = ''] = leerCeldas(resto.slice(mImporte[0].length));
    if (!tipo) problemas.push(`Falta el tipo en la fila del ${textoFecha}.`);
    filas.push(separarTipoPegado({ fecha, importe, tipo, ...(comentario ? { comentario } : {}) }));
  });

  if (coincidencias.length === 0 && texto.trim() !== '') {
    problemas.push('No se encontró ninguna fecha con el formato 14.12.2026 19:33.');
  }
  return { filas, problemas };
}

/**
 * Celdas con texto que siguen al importe: [Tipo, Comentarios].
 * - Si el Tipo viene en un renglón con tabuladores o punto y coma, las celdas se toman solo de ese
 *   renglón (así el pie de la tabla después de la última fila no se confunde con un comentario).
 * - Si viene una celda por renglón, se toman los dos primeros renglones con texto.
 * Se descartan las celdas vacías y las que son solo un número (el "#" de la fila siguiente).
 */
function leerCeldas(texto: string): string[] {
  const limpiar = (c: string) => c.replace(/[\u00a0\u2007\u2009\u202f]+/g, ' ').trim();
  const conTexto = (c: string) => c !== '' && /\p{L}/u.test(c);
  const renglones = texto.split(/\r?\n/);
  // El importe puede terminar en el mismo renglón que el Tipo: se mira el primero con letras.
  const primero = renglones.find((r) => /\p{L}/u.test(r)) ?? '';
  if (/[\t;]/.test(primero)) {
    return primero
      .split(/[\t;]+/)
      .map(limpiar)
      .filter(conTexto)
      .slice(0, 2);
  }
  return texto.split(SEPARADOR_CELDA).map(limpiar).filter(conTexto).slice(0, 2);
}

/** Tipos de la tabla de Maxim. Los más largos van primero. */
const TIPOS_MAXIM = [
  'Compensación de la cuenta adicional',
  'Cashback al cliente por el pedido',
  'Comisión del sistema de pago',
  'Pago con la tarjeta bancaria',
  'Cobro de IVA',
  'Pedido',
];

const sinTildes = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * A veces (por ejemplo en algunos PDF) el Tipo y el Comentario quedan juntos en una sola celda:
 * "Cobro de IVA IVA a la comisión por el pedido ID 115…" o "…por el pedidoCashback al cliente…".
 * Si la fila no trae comentario y el tipo empieza con un tipo conocido seguido de más texto, se
 * separan. Así la fila se compara bien con las ya guardadas y no se repite.
 */
export function separarTipoPegado(fila: FilaMaxim): FilaMaxim {
  if (fila.comentario) return fila;
  const tipo = fila.tipo.normalize('NFC');
  for (const conocido of TIPOS_MAXIM) {
    if (!sinTildes(tipo.slice(0, conocido.length)).startsWith(sinTildes(conocido))) continue;
    const resto = tipo.slice(conocido.length);
    // Debe empezar otra palabra: un espacio o una mayúscula pegada ("pedidoCashback").
    if (!/^(\s+\S|\p{Lu})/u.test(resto)) continue;
    return { ...fila, tipo: tipo.slice(0, conocido.length), comentario: resto.trim() };
  }
  return fila;
}
