import type { FechaHora } from './types';

/**
 * Fechas en hora de Colombia (UTC-5 todo el año, sin horario de verano).
 * Se guardan como texto "AAAA-MM-DDTHH:mm".
 */

const DESFASE_COLOMBIA_MS = -5 * 60 * 60 * 1000;

const dos = (n: number) => n.toString().padStart(2, '0');

/** "14.12.2026 19:33" (también acepta "14.12.2026 9:05:10") → "2026-12-14T19:33". */
export function leerFechaWeb(texto: string): FechaHora | null {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*$/.exec(texto);
  if (!m) return null;
  const [dia, mes, anio, hora, min] = [m[1], m[2], m[3], m[4], m[5]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (!esFechaValida(anio, mes, dia) || hora > 23 || min > 59) return null;
  return `${anio}-${dos(mes)}-${dos(dia)}T${dos(hora)}:${dos(min)}`;
}

function esFechaValida(anio: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1) return false;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Convierte la fecha a milisegundos (tratándola como UTC para hacer cuentas simples). */
function aMs(fecha: FechaHora): number {
  return Date.parse(`${fecha.slice(0, 16)}:00Z`);
}

function deMs(ms: number): FechaHora {
  return new Date(ms).toISOString().slice(0, 16);
}

export function esFechaHora(texto: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(texto) && !Number.isNaN(aMs(texto));
}

export function ahoraColombia(ahora: Date = new Date()): FechaHora {
  return deMs(ahora.getTime() + DESFASE_COLOMBIA_MS);
}

export function minutosEntre(a: FechaHora, b: FechaHora): number {
  return Math.abs(aMs(a) - aMs(b)) / 60000;
}

export function sumarMinutos(fecha: FechaHora, minutos: number): FechaHora {
  return deMs(aMs(fecha) + minutos * 60000);
}

export function diasEntre(a: FechaHora, b: FechaHora): number {
  return Math.floor(Math.abs(aMs(b) - aMs(a)) / 86400000);
}

export function dia(fecha: FechaHora): string {
  return fecha.slice(0, 10);
}

/** "2026-12-14T19:33" → "14/12/2026 19:33". */
export function formatoFecha(fecha: FechaHora, conHora = true): string {
  const t = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;
  return conHora ? `${t} ${fecha.slice(11, 16)}` : t;
}

export type Periodo = 'dia' | 'semana' | 'mes';

/** Rango [desde, hasta) del periodo que contiene `fecha`. La semana va de lunes a domingo. */
export function rangoPeriodo(
  fecha: FechaHora,
  periodo: Periodo,
): { desde: FechaHora; hasta: FechaHora } {
  const base = `${dia(fecha)}T00:00`;
  if (periodo === 'dia') return { desde: base, hasta: sumarMinutos(base, 24 * 60) };
  if (periodo === 'semana') {
    const diaSemana = new Date(aMs(base)).getUTCDay(); // 0 = domingo
    const atras = (diaSemana + 6) % 7;
    const lunes = sumarMinutos(base, -atras * 24 * 60);
    return { desde: lunes, hasta: sumarMinutos(lunes, 7 * 24 * 60) };
  }
  const anio = Number(fecha.slice(0, 4));
  const mes = Number(fecha.slice(5, 7));
  const desde = `${anio}-${dos(mes)}-01T00:00`;
  const hasta = mes === 12 ? `${anio + 1}-01-01T00:00` : `${anio}-${dos(mes + 1)}-01T00:00`;
  return { desde, hasta };
}

/** Mueve la fecha un periodo hacia adelante (+1) o hacia atrás (-1). */
export function moverPeriodo(fecha: FechaHora, periodo: Periodo, pasos: number): FechaHora {
  if (periodo === 'dia') return sumarMinutos(fecha, pasos * 24 * 60);
  if (periodo === 'semana') return sumarMinutos(fecha, pasos * 7 * 24 * 60);
  const anio = Number(fecha.slice(0, 4));
  const mes = Number(fecha.slice(5, 7)) - 1 + pasos;
  const nuevoAnio = anio + Math.floor(mes / 12);
  const nuevoMes = ((mes % 12) + 12) % 12;
  return `${nuevoAnio}-${dos(nuevoMes + 1)}-01T12:00`;
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function nombrePeriodo(fecha: FechaHora, periodo: Periodo): string {
  const { desde, hasta } = rangoPeriodo(fecha, periodo);
  if (periodo === 'dia') return formatoFecha(desde, false);
  if (periodo === 'semana') {
    return `${formatoFecha(desde, false)} al ${formatoFecha(sumarMinutos(hasta, -1), false)}`;
  }
  return `${MESES[Number(fecha.slice(5, 7)) - 1]} de ${fecha.slice(0, 4)}`;
}
