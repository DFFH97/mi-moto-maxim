import type { Centavos } from './types';

/**
 * Lectura y escritura de montos en pesos colombianos.
 * Todo se convierte a CENTAVOS enteros para no tener errores de redondeo.
 */

/** Cualquier tipo de espacio: normal, salto de línea, tabulador, espacio duro (NBSP), espacio fino… */
const ESPACIOS = /[\s    ]+/g;
/** Signos "menos" que pueden venir al copiar: guion, menos matemático, raya. */
const MENOS = /[−‒–—]/g;

function aCentavos(negativo: boolean, enteros: string, decimales: string): Centavos | null {
  if (!/^\d+$/.test(enteros) || !/^\d{0,2}$/.test(decimales)) return null;
  const valor = Number(enteros) * 100 + Number(decimales.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(valor)) return null;
  return negativo ? -valor : valor;
}

function separarSigno(texto: string): { negativo: boolean; resto: string } {
  const limpio = texto.replace(MENOS, '-').replace(ESPACIOS, ' ').trim();
  const negativo = limpio.startsWith('-');
  const resto = limpio.replace(/^[-+]\s*/, '').replace(/^\$\s*/, '');
  return { negativo, resto };
}

/**
 * Formato de la página web de Maxim: "-1 000,00".
 * Espacio (de cualquier tipo, incluso salto de línea) = miles. Coma = decimales.
 */
export function leerImporteWeb(texto: string): Centavos | null {
  const { negativo, resto } = separarSigno(texto);
  const m = /^(\d{1,3}(?: \d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(resto);
  if (!m) return null;
  return aCentavos(negativo, (m[1] ?? '').replace(/ /g, ''), m[2] ?? '');
}

/** Formato de la app de Maxim: "$5333.6". Punto = decimales. */
export function leerImporteApp(texto: string): Centavos | null {
  const { negativo, resto } = separarSigno(texto);
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(resto.replace(/ /g, ''));
  if (!m) return null;
  return aCentavos(negativo, m[1] ?? '', m[2] ?? '');
}

/**
 * Lo que escribe la persona a mano. Acepta todas estas formas:
 * "5333.6", "$5333.6", "5.333,60", "5 333,60", "5.333", "5333".
 *
 * - Si hay coma, la coma es el decimal (formato colombiano).
 * - Si solo hay punto: con exactamente 3 cifras después es separador de miles ("5.333" = cinco mil),
 *   con 1 o 2 cifras es decimal ("5333.6").
 */
export function leerMonto(texto: string): Centavos | null {
  const { negativo, resto } = separarSigno(texto);
  const sinEspacios = resto.replace(/ /g, '');
  if (sinEspacios === '') return null;
  if (sinEspacios.includes(',')) {
    const m = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{1,2})$/.exec(sinEspacios);
    if (!m) return null;
    return aCentavos(negativo, (m[1] ?? '').replace(/\./g, ''), m[2] ?? '');
  }
  if (/^\d{1,3}(?:\.\d{3})+$/.test(sinEspacios)) {
    return aCentavos(negativo, sinEspacios.replace(/\./g, ''), '');
  }
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(sinEspacios);
  if (!m) return null;
  return aCentavos(negativo, m[1] ?? '', m[2] ?? '');
}

/** $20.000 · $4.028,84 · -$200 (miles con punto, decimales con coma). */
export function formatoPesos(centavos: Centavos): string {
  const negativo = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const enteros = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dec = abs % 100;
  const texto = dec === 0 ? `$${enteros}` : `$${enteros},${dec.toString().padStart(2, '0')}`;
  return negativo ? `-${texto}` : texto;
}

/** Para un campo de texto editable: 4028.84 → "4028,84". */
export function montoParaEditar(centavos: Centavos): string {
  const abs = Math.abs(centavos);
  const dec = abs % 100;
  const base = `${centavos < 0 ? '-' : ''}${Math.floor(abs / 100)}`;
  return dec === 0 ? base : `${base},${dec.toString().padStart(2, '0')}`;
}

/** Porcentaje en puntos básicos (19 % = 1900), redondeado al centavo. */
export function porcentajeDe(centavos: Centavos, puntosBasicos: number): Centavos {
  return Math.round((centavos * puntosBasicos) / 10000);
}
