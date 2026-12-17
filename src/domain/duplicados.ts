import { normalizarTipo } from './clasificar';
import { formatoPesos } from './dinero';
import { formatoFecha } from './fechas';
import { separarTipoPegado } from './leerTabla';
import type { FilaGuardada, FilaMaxim, Movimiento } from './types';

/**
 * Comentario para comparar: sin tildes, en minúsculas y sin espacios. Así da igual si vino de un
 * CSV, de un PDF (donde los comentarios largos se parten en renglones) o pegado.
 */
function comentarioParaComparar(c: string | undefined): string {
  return normalizarTipo(c ?? '').replace(/\s+/g, '');
}

/** Huella básica: fecha + hora + importe + tipo (sin comentario). */
function claveBasica(f: FilaMaxim): string {
  return `${f.fecha}|${f.importe}|${normalizarTipo(f.tipo)}`;
}

/**
 * Huella de una fila: Fecha, Importe, Tipo y Comentarios. NO usa la columna # ni el orden de las
 * filas, porque Maxim los cambia en cada consulta.
 */
export function claveFila(fila: FilaMaxim): string {
  // Filas guardadas antes con el Tipo y el Comentario juntos se comparan ya separadas.
  const f = separarTipoPegado(fila);
  return `${claveBasica(f)}|${comentarioParaComparar(f.comentario)}`;
}

export interface Separacion {
  /** true = ya estaba guardada de una importación anterior. */
  yaImportada: boolean[];
  /** Para cada fila nueva, la posición en `guardadas` de la fila igual (o null si no hay). */
  coincide: (number | null)[];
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
  guardadas: readonly FilaMaxim[],
): Separacion {
  const coincide: (number | null)[] = nuevas.map(() => null);
  // Paso 1: iguales en Fecha, Importe, Tipo y Comentarios.
  const porClave = new Map<string, number[]>();
  guardadas.forEach((g, j) => {
    const c = claveFila(g);
    porClave.set(c, [...(porClave.get(c) ?? []), j]);
  });
  nuevas.forEach((f, i) => {
    coincide[i] = porClave.get(claveFila(f))?.shift() ?? null;
  });

  // Paso 2: si una de las dos no tiene comentario (por ejemplo, copiada de la app del celular,
  // que no lo muestra), se compara solo por Fecha, Importe y Tipo.
  const sinUsar = new Map<string, number[]>();
  for (const lista of porClave.values()) {
    for (const j of lista) {
      const g = guardadas[j];
      if (!g) continue;
      const c = claveBasica(g);
      sinUsar.set(c, [...(sinUsar.get(c) ?? []), j]);
    }
  }
  nuevas.forEach((f, i) => {
    if (coincide[i] !== null) return;
    const lista = sinUsar.get(claveBasica(f)) ?? [];
    const k = lista.findIndex((j) => !guardadas[j]?.comentario?.trim() || !f.comentario?.trim());
    if (k < 0) return;
    coincide[i] = lista[k] ?? null;
    lista.splice(k, 1);
  });
  const yaImportada = coincide.map((j) => j !== null);

  const vistas = new Map<string, number>();
  for (const f of nuevas) vistas.set(claveFila(f), (vistas.get(claveFila(f)) ?? 0) + 1);

  const avisos: string[] = [];
  for (const [clave, veces] of vistas) {
    if (veces < 2) continue;
    const f = nuevas.find((x) => claveFila(x) === clave);
    if (!f) continue;
    avisos.push(
      `Esta importación trae ${veces} filas iguales (${formatoFecha(f.fecha)}, ${formatoPesos(f.importe)}, ${f.tipo}). Se conservan todas: revisa que sean reales.`,
    );
  }
  return { yaImportada, coincide, avisos };
}

export interface GuardadasParaComparar {
  /** Filas ya guardadas y clasificadas: si vuelven a venir, no se repiten. */
  buenas: FilaGuardada[];
  /**
   * Filas guardadas que siguen «Por clasificar» (por ejemplo, de antes de una regla nueva). Si
   * vuelven a venir, se clasifican otra vez y reemplazan al movimiento viejo.
   */
  porArreglar: { fila: FilaGuardada; movimientoId: string }[];
}

/**
 * Prepara las filas guardadas para comparar. Las filas guardadas por versiones viejas no tienen
 * el comentario: se toma del movimiento que salió de ellas.
 */
export function prepararGuardadas(
  filas: readonly FilaGuardada[],
  movimientos: readonly Movimiento[],
): GuardadasParaComparar {
  const porFila = new Map<string, Movimiento>();
  for (const m of movimientos) if (m.filaId) porFila.set(m.filaId, m);
  const r: GuardadasParaComparar = { buenas: [], porArreglar: [] };
  for (const f of filas) {
    const m = porFila.get(f.id);
    const comentario = f.comentario ?? m?.comentarioMaxim;
    const fila = comentario ? { ...f, comentario } : f;
    if (m?.categoria === 'por_clasificar') r.porArreglar.push({ fila, movimientoId: m.id });
    else r.buenas.push(fila);
  }
  return r;
}
