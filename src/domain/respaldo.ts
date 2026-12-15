import { esFechaHora } from './fechas';
import {
  AJUSTES_INICIALES,
  type Ajustes,
  CUENTAS,
  type FilaGuardada,
  type Importacion,
  type Movimiento,
  NOMBRE_CATEGORIA,
} from './types';

/** Copia de seguridad: un archivo JSON con todo lo guardado. */
export interface Respaldo {
  app: 'mi-moto-maxim';
  version: 1;
  creado: string;
  ajustes: Ajustes;
  movimientos: Movimiento[];
  filas: FilaGuardada[];
  importaciones: Importacion[];
}

export function crearRespaldo(datos: Omit<Respaldo, 'app' | 'version'>): Respaldo {
  return { app: 'mi-moto-maxim', version: 1, ...datos };
}

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const esEntero = (x: unknown): x is number => Number.isSafeInteger(x);

function movimientoValido(m: unknown): m is Movimiento {
  if (!esObjeto(m)) return false;
  return (
    typeof m.id === 'string' &&
    typeof m.fecha === 'string' &&
    esFechaHora(m.fecha) &&
    esEntero(m.monto) &&
    m.monto >= 0 &&
    typeof m.categoria === 'string' &&
    m.categoria in NOMBRE_CATEGORIA &&
    typeof m.cuenta === 'string' &&
    (CUENTAS as readonly string[]).includes(m.cuenta)
  );
}

/** Revisa que el archivo sea una copia de seguridad de esta app antes de restaurarla. */
export function leerRespaldo(
  texto: string,
): { ok: true; respaldo: Respaldo } | { ok: false; error: string } {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return { ok: false, error: 'El archivo no es una copia de seguridad válida.' };
  }
  if (!esObjeto(datos) || datos.app !== 'mi-moto-maxim') {
    return { ok: false, error: 'Este archivo no es una copia de seguridad de Mi Moto Maxim.' };
  }
  if (datos.version !== 1) {
    return { ok: false, error: 'La copia es de una versión de la app que no se reconoce.' };
  }
  const { movimientos, filas, importaciones, ajustes } = datos;
  if (!Array.isArray(movimientos) || !Array.isArray(filas) || !Array.isArray(importaciones)) {
    return { ok: false, error: 'A la copia le faltan datos.' };
  }
  const malo = movimientos.findIndex((m) => !movimientoValido(m));
  if (malo >= 0) return { ok: false, error: `El movimiento número ${malo + 1} está dañado.` };
  return {
    ok: true,
    respaldo: {
      app: 'mi-moto-maxim',
      version: 1,
      creado: typeof datos.creado === 'string' ? datos.creado : '',
      ajustes: {
        ...AJUSTES_INICIALES,
        ...(esObjeto(ajustes) ? (ajustes as Partial<Ajustes>) : {}),
      },
      movimientos: movimientos as Movimiento[],
      filas: filas as FilaGuardada[],
      importaciones: importaciones as Importacion[],
    },
  };
}
