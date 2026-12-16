import Dexie, { type Table } from 'dexie';
import { confirmarViajesCompletos, type ResultadoImportacion } from './domain/importar';
import type { Respaldo } from './domain/respaldo';
import {
  AJUSTES_INICIALES,
  type Ajustes,
  type FilaGuardada,
  type Importacion,
  type Movimiento,
} from './domain/types';

/**
 * Base de datos dentro del celular (IndexedDB). Nada sale del dispositivo.
 */
class BaseDatos extends Dexie {
  movimientos!: Table<Movimiento, string>;
  filas!: Table<FilaGuardada, string>;
  importaciones!: Table<Importacion, string>;
  config!: Table<{ clave: string; valor: unknown }, string>;

  constructor() {
    super('mi-moto-maxim');
    this.version(1).stores({
      movimientos: 'id, fecha, categoria, cuenta, viajeId, importacionId',
      filas: 'id, clave, importacionId',
      importaciones: 'id, fecha',
      config: 'clave',
    });
  }
}

export const db = new BaseDatos();

export function nuevoId(): string {
  return crypto.randomUUID();
}

/** Pide al navegador que no borre los datos si falta espacio. */
export async function pedirAlmacenamientoPersistente(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Algunos navegadores no lo permiten; los datos se guardan igual.
  }
}

export async function leerAjustes(): Promise<Ajustes> {
  const fila = await db.config.get('ajustes');
  const ajustes = {
    ...AJUSTES_INICIALES,
    ...((fila?.valor as Partial<Ajustes> | undefined) ?? {}),
  };
  // La primera versión guardaba la chaqueta como "66.945 pendientes al 14/12/2026 21:53".
  // Es la misma deuda que "80.000 desde el 03/12/2026"; se pasa a la forma nueva para que se
  // vean los abonos desde el comienzo.
  const { monto, fecha } = ajustes.deudaChaqueta;
  if (monto === 6694500 && fecha === '2026-12-14T21:53') {
    ajustes.deudaChaqueta = { ...AJUSTES_INICIALES.deudaChaqueta };
  }
  return ajustes;
}

export async function guardarAjustes(ajustes: Ajustes): Promise<void> {
  await db.config.put({ clave: 'ajustes', valor: ajustes });
}

export async function guardarImportacion(
  r: ResultadoImportacion,
  repetidas: number,
  /** Movimientos «Por clasificar» viejos (y su fila) que se reemplazan por los de esta importación. */
  reemplazados: readonly { filaId: string; movimientoId: string }[] = [],
): Promise<void> {
  await db.transaction('rw', db.movimientos, db.filas, db.importaciones, async () => {
    await db.movimientos.bulkDelete(reemplazados.map((x) => x.movimientoId));
    await db.filas.bulkDelete(reemplazados.map((x) => x.filaId));
    await db.movimientos.bulkDelete(r.borrados);
    await db.importaciones.add({ ...r.importacion, filasRepetidas: repetidas });
    await db.filas.bulkAdd(r.filas);
    await db.movimientos.bulkAdd(r.nuevos);
    await db.movimientos.bulkPut(r.actualizados);
  });
}

export async function guardarMovimiento(m: Movimiento): Promise<void> {
  await db.movimientos.put(m);
}

/**
 * Borra un movimiento. Si es un viaje, sus descuentos quedan sin viaje (no se borran,
 * porque Maxim sí los cobró). La fila importada se conserva para no volver a importarla.
 */
export async function eliminarMovimiento(id: string): Promise<void> {
  await db.transaction('rw', db.movimientos, async () => {
    const hijos = await db.movimientos.where('viajeId').equals(id).toArray();
    for (const h of hijos) {
      const { viajeId: _quitar, ...resto } = h;
      await db.movimientos.put(resto);
    }
    // Una recarga escrita a mano se lleva su costo de recarga.
    const costos = await db.movimientos.filter((m) => m.recargaId === id).primaryKeys();
    await db.movimientos.bulkDelete(costos);
    await db.movimientos.delete(id);
  });
}

export async function datosParaRespaldo(): Promise<Omit<Respaldo, 'app' | 'version' | 'creado'>> {
  const [ajustes, movimientos, filas, importaciones] = await Promise.all([
    leerAjustes(),
    db.movimientos.toArray(),
    db.filas.toArray(),
    db.importaciones.toArray(),
  ]);
  return { ajustes, movimientos, filas, importaciones };
}

/** Reemplaza TODO lo guardado por el contenido de la copia de seguridad. */
export async function restaurarRespaldo(r: Respaldo): Promise<void> {
  await db.transaction('rw', db.movimientos, db.filas, db.importaciones, db.config, async () => {
    await Promise.all([db.movimientos.clear(), db.filas.clear(), db.importaciones.clear()]);
    await db.movimientos.bulkAdd(r.movimientos);
    await db.filas.bulkAdd(r.filas);
    await db.importaciones.bulkAdd(r.importaciones);
    await db.config.put({ clave: 'ajustes', valor: r.ajustes });
  });
}

/** Confirma solos los viajes calculados que la tabla de Maxim ya trae completos. */
export async function confirmarViajesGuardados(): Promise<void> {
  await db.transaction('rw', db.movimientos, async () => {
    const listos = confirmarViajesCompletos(await db.movimientos.toArray());
    if (listos.length) await db.movimientos.bulkPut(listos);
  });
}
