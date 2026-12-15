import { normalizarTipo } from './clasificar';
import { formatoPesos } from './dinero';
import { formatoFecha } from './fechas';
import type { FilaMaxim } from './types';

/** Huella de una fila: fecha + hora + importe + tipo. */
export function claveFila(f: FilaMaxim): string {
  return `${f.fecha}|${f.importe}|${normalizarTipo(f.tipo)}`;
}

export interface Separacion {
  /** true = ya estaba guardada de una importación anterior. */
  yaImportada: boolean[];
  avisos: string[];
}

/**
 * Compara la importación nueva con las filas ya guardadas.
 *
 * Se cuentan las repeticiones: si antes se guardaron 2 filas iguales y ahora vienen 3,
 * solo la tercera es nueva. Así dos cobros iguales del mismo minuto no se pierden, y volver a
 * pegar la misma semana no duplica nada.
 *
 * Si la misma importación trae filas iguales, se conservan todas y se avisa.
 */
export function separarRepetidas(
  nuevas: readonly FilaMaxim[],
  clavesGuardadas: readonly string[],
): Separacion {
  const guardadas = new Map<string, number>();
  for (const c of clavesGuardadas) guardadas.set(c, (guardadas.get(c) ?? 0) + 1);

  const vistas = new Map<string, number>();
  const yaImportada = nuevas.map((f) => {
    const c = claveFila(f);
    const n = (vistas.get(c) ?? 0) + 1;
    vistas.set(c, n);
    return n <= (guardadas.get(c) ?? 0);
  });

  const avisos: string[] = [];
  for (const [clave, veces] of vistas) {
    if (veces < 2) continue;
    const f = nuevas.find((x) => claveFila(x) === clave);
    if (!f) continue;
    avisos.push(
      `Esta importación trae ${veces} filas iguales (${formatoFecha(f.fecha)}, ${formatoPesos(f.importe)}, ${f.tipo}). Se conservan todas: revisa que sean reales.`,
    );
  }
  return { yaImportada, avisos };
}
