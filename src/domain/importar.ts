import { deducirViajes, type FilaConCategoria, pedidoDe, type ViajeDeducido } from './clasificar';
import { claveFila } from './duplicados';
import { buscarRecargaManual, idsDeRecargaManual } from './recargas';
import {
  type Ajustes,
  type Categoria,
  type Centavos,
  type Cuenta,
  claseDe,
  type FilaGuardada,
  type Importacion,
  type Movimiento,
} from './types';
import { buscarViajeManual } from './viajes';

/** Categorías que tienen sentido según el signo del importe de Maxim. */
export function categoriasPermitidas(importe: Centavos): Categoria[] {
  const comunes: Categoria[] = ['por_clasificar', 'traslado'];
  if (importe > 0) {
    return ['recarga', 'pago_sin_efectivo', 'viaje', 'propina', 'otro_ingreso', ...comunes];
  }
  return [
    'comision',
    'iva',
    'cargo_fijo',
    'costo_recarga',
    'dotacion',
    'cashback',
    'compra_turno',
    'abono_deuda_cliente',
    'otro_gasto',
    ...comunes,
  ];
}

/**
 * De qué cuenta sale y a cuál entra un traslado que vino de Maxim.
 * - Recarga: del Banco al Saldo Maxim.
 * - Pago sin efectivo: el cliente pagó con tarjeta, así que esa parte del precio del viaje no llegó
 *   en efectivo sino al Saldo Maxim.
 * - Abono de deuda del cliente: el cliente lo pagó en efectivo y Maxim lo descontó del saldo.
 * - Traslado genérico: según el signo, entre el Banco y el Saldo Maxim.
 */
export function cuentasDeTraslado(
  categoria: Categoria,
  importe: Centavos,
): { cuenta: Cuenta; cuentaDestino: Cuenta } {
  if (categoria === 'pago_sin_efectivo') return { cuenta: 'efectivo', cuentaDestino: 'maxim' };
  if (categoria === 'abono_deuda_cliente') return { cuenta: 'maxim', cuentaDestino: 'efectivo' };
  return importe > 0
    ? { cuenta: 'banco', cuentaDestino: 'maxim' }
    : { cuenta: 'maxim', cuentaDestino: 'banco' };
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
      return { ...sinDestino, categoria, ...cuentasDeTraslado(categoria, importe) };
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
  /** Recargas escritas a mano que se cambiaron por la importada (y su costo). Se borran. */
  borrados: string[];
  recargasUnidas: number;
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
    ...(fila.comentario ? { comentarioMaxim: fila.comentario } : {}),
    ...(pedidoDe(fila.comentario) ? { pedidoId: pedidoDe(fila.comentario) } : {}),
    filaId: ids.fila,
    importacionId: ids.importacion,
    creadoEn: ahora,
  };
  if (claseDe(categoria) === 'traslado') {
    return { ...base, ...cuentasDeTraslado(categoria, fila.importe) };
  }
  return base;
}

/**
 * Un viaje está completo cuando la tabla trae su comisión con número de pedido, su IVA y su cargo
 * fijo: el precio sale exacto y no hace falta confirmarlo a mano.
 */
function viajeCompleto(v: ViajeDeducido, movs: readonly Movimiento[]): boolean {
  const comision = movs[v.comision];
  return Boolean(comision?.pedidoId) && v.iva !== undefined && v.cargoFijo !== undefined;
}

/**
 * Viajes calculados guardados por versiones anteriores que ya están completos (comisión con
 * número de pedido, IVA y cargo fijo unidos al viaje): se confirman solos.
 */
export function confirmarViajesCompletos(movs: readonly Movimiento[]): Movimiento[] {
  const partes = new Map<string, Set<string>>();
  for (const m of movs) {
    if (!m.viajeId) continue;
    if (m.categoria === 'comision' && !m.pedidoId) continue;
    const s = partes.get(m.viajeId) ?? new Set<string>();
    s.add(m.categoria);
    partes.set(m.viajeId, s);
  }
  return movs
    .filter(
      (m) => m.categoria === 'viaje' && m.origen === 'calculado' && m.estadoViaje === 'calculado',
    )
    .filter((m) => {
      const s = partes.get(m.id);
      return Boolean(s?.has('comision') && s.has('iva') && s.has('cargo_fijo'));
    })
    .map((m) => ({ ...m, estadoViaje: 'confirmado', confirmadoPorTabla: true }));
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
    ...(f.comentario ? { comentario: f.comentario } : {}),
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
    // Si el cliente pagó también una deuda suya, el viaje escrito a mano (o de captura) puede
    // tener el precio + ese abono: se une igual y queda con el precio del viaje, porque el abono
    // ya entra a Efectivo como traslado.
    const abonoCliente = [...v.otros]
      .map((i) => nuevos[i])
      .filter((m) => m?.categoria === 'abono_deuda_cliente')
      .reduce((s, m) => s + (m?.monto ?? 0), 0);
    const exacto = buscarViajeManual(existentes, v.precio, v.fecha, ajustes, usados);
    const conAbono =
      !exacto && abonoCliente > 0
        ? buscarViajeManual(existentes, v.precio + abonoCliente, v.fecha, ajustes, usados)
        : undefined;
    const manual = exacto ?? conAbono;
    let viajeId: string;
    if (manual) {
      usados.add(manual.id);
      viajeId = manual.id;
      actualizados.push(
        conAbono
          ? { ...manual, monto: v.precio, estadoViaje: 'confirmado' }
          : { ...manual, estadoViaje: 'confirmado' },
      );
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
        ...(viajeCompleto(v, nuevos)
          ? { estadoViaje: 'confirmado' as const, confirmadoPorTabla: true as const }
          : { estadoViaje: 'calculado' as const }),
        importacionId,
        creadoEn: ahora,
      });
    }
    for (const indice of [v.comision, v.iva, v.cargoFijo, ...v.otros]) {
      const mov = indice === undefined ? undefined : nuevos[indice];
      if (mov) mov.viajeId = viajeId;
    }
  }

  // Recargas escritas a mano: se cambian por la importada, conservando la cuenta de origen que
  // eligió la persona (Banco o Efectivo).
  const borrados: string[] = [];
  const recargasUsadas = new Set<string>();
  for (const mov of nuevos) {
    if (mov.categoria !== 'recarga' || mov.origen !== 'importado') continue;
    const manual = buscarRecargaManual(existentes, mov.monto, mov.fecha, recargasUsadas);
    if (!manual) continue;
    recargasUsadas.add(manual.id);
    borrados.push(...idsDeRecargaManual(existentes, manual));
    mov.cuenta = manual.cuenta;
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
    borrados,
    recargasUnidas: recargasUsadas.size,
  };
}
