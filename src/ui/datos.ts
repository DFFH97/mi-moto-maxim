import { useLiveQuery } from 'dexie-react-hooks';
import { db, leerAjustes } from '../db';
import type { Ajustes, Importacion, Movimiento } from '../domain/types';

/** Todos los movimientos, del más reciente al más antiguo. Se actualiza solo al guardar. */
export function useMovimientos(): Movimiento[] | undefined {
  return useLiveQuery(() => db.movimientos.orderBy('fecha').reverse().toArray(), []);
}

export function useAjustes(): Ajustes | undefined {
  return useLiveQuery(() => leerAjustes(), []);
}

export function useUltimaImportacion(): Importacion | null | undefined {
  return useLiveQuery(async () => (await db.importaciones.orderBy('fecha').last()) ?? null, []);
}

/** Descarga un archivo en el celular. */
export function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
