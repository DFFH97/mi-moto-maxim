import { deducirViajes, type FilaConCategoria } from './clasificar';
import { claveFila } from './duplicados';
import {
  type Ajustes,
  type Categoria,
  type Centavos,
  claseDe,
  type FilaGuardada,
  type Importacion,
  type Movimiento,
} from './types';
import { buscarViajeManual } from './viajes';

/** Categorías que tienen sentido según el signo del importe de Maxim. */
export function categoriasPermitidas(importe: Centavos): Categoria[] {
  const comunes: Categoria[] = ['por_clasificar', 'traslado'];
  if (importe > 0) return ['recarga', 'viaje', 'propina', 'otro_ingreso', ...comunes];
  return [
    'comision',
    'iva',
    'cargo_fijo',
    'costo_recarga',
    'dotacion',
    'compra_turno',
    'otro_gasto',
    ...comunes,
  ];
}

/**
 * Cambia la categoría de un movimiento ya guardado, ajustando las cuentas si pasa a ser
 * o deja de ser un traslado.
 */
export function cambiarCategoria(m: Movimiento, categoria: Categoria): Movimiento {
  const { cuentaDestino: _anterior, ...sinDestino } = m;
  if (m.origen === 'importado') {
    const importe = m.importeOriginal ?? -m.monto;
    if (!categoriasPermitidas(importe).includes(categoria)) return m;
    if (claseDe(categoria) === 'traslado') {
      return importe > 0
        ? { ...sinDestino, categoria, cuenta: 'banco', cuentaDestino: 'maxim' }
        : { ...sinDestino, categoria, cuenta: 'maxim', cuentaDestino: 'banco' };
    }
    return { ...sinDestino, categoria, cuenta: 'maxim' };
  }
  if (claseDe(categoria) === 'traslado') {
    const destino = m.cuentaDestino ?? (m.cuenta === 'maxim' ? 'banco' : 'maxim');
    return { ...sinDestino, categoria, cuentaDestino: destino };
  }
  return { ...sinDestino, categoria };
}

export interface ResultadoImportacion {
  importacion: Importacion;
  filas: FilaGuardada[];
  nuevos: Movimiento[];
  /** Viajes manuales que quedaron unidos a sus descuentos. */
  actualizados: Movimiento[];
  viajesCalculados: number;
  viajesUnidos: number;
}

function movimientoDeFila(
  fila: FilaConCategoria,
  ids: { mov: string; fila: string; importacion: string },
  ahora: string,
): Movimiento {
  let categoria = fila.categoria;
  if (!categoriasPermitidas(fila.importe).includes(categoria)) categoria = 'por_clasificar';
  const base: Movimiento = {
    id: ids.mov,
    fecha: fila.fecha,
    monto: Math.abs(fila.importe),
    categoria,
    cuenta: 'maxim',
    origen: 'importado',
    importeOriginal: fila.importe,
    tipoMaxim: fila.tipo,
    filaId: ids.fila,
    importacionId: ids.importacion,
    creadoEn: ahora,
  };
  if (claseDe(categoria) === 'traslado') {
    // Positivo: entra plata a Maxim desde el Banco. Negativo: sale de Maxim hacia el Banco.
    return fila.importe > 0
      ? { ...base, cuenta: 'banco', cuentaDestino: 'maxim' }
      : { ...base, cuenta: 'maxim', cuentaDestino: 'banco' };
  }
  return base;
}

/**
 * Convierte las filas revisadas (solo las nuevas) en movimientos.
 * - Cada fila es un movimiento en Saldo Maxim.
 * - Cada comisión produce un viaje "Calculado" pagado en Efectivo, salvo que ya exista el mismo viaje
 *   escrito a mano: en ese caso los descuentos se unen a ese viaje y no se crea otro ingreso.
 */
export function construirImportacion(
  filas: readonly FilaConCategoria[],
  existentes: readonly Movimiento[],
  ajustes: Ajustes,
  nuevoId: () => string,
  ahora: string,
): ResultadoImportacion {
  const importacionId = nuevoId();
  const filasGuardadas: FilaGuardada[] = filas.map((f) => ({
    id: nuevoId(),
    fecha: f.fecha,
    importe: f.importe,
    tipo: f.tipo,
    clave: claveFila(f),
    importacionId,
  }));
  const nuevos = filas.map((f, i) =>
    movimientoDeFila(
      f,
      { mov: nuevoId(), fila: filasGuardadas[i]?.id ?? '', importacion: importacionId },
      ahora,
    ),
  );

  const usados = new Set<string>();
  const actualizados: Movimiento[] = [];
  let viajesCalculados = 0;
  for (const v of deducirViajes(filas, ajustes)) {
    const manual = buscarViajeManual(existentes, v.precio, v.fecha, ajustes, usados);
    let viajeId: string;
    if (manual) {
      usados.add(manual.id);
      viajeId = manual.id;
      actualizados.push({ ...manual, estadoViaje: 'confirmado' });
    } else {
      viajeId = nuevoId();
      viajesCalculados++;
      nuevos.push({
        id: viajeId,
        fecha: v.fecha,
        monto: v.precio,
        categoria: 'viaje',
        cuenta: 'efectivo',
        origen: 'calculado',
        estadoViaje: 'calculado',
        importacionId,
        creadoEn: ahora,
      });
    }
    for (const indice of [v.comision, v.iva, v.cargoFijo]) {
      const mov = indice === undefined ? undefined : nuevos[indice];
      if (mov) mov.viajeId = viajeId;
    }
  }

  const fechas = filas.map((f) => f.fecha).sort();
  const importacion: Importacion = {
    id: importacionId,
    fecha: ahora,
    filasNuevas: filas.length,
    filasRepetidas: 0,
    ...(fechas.length ? { desde: fechas[0], hasta: fechas[fechas.length - 1] } : {}),
  };
  return {
    importacion,
    filas: filasGuardadas,
    nuevos,
    actualizados,
    viajesCalculados,
    viajesUnidos: actualizados.length,
  };
}
