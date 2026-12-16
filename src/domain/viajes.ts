import { minutosEntre } from './fechas';
import type { Ajustes, Centavos, Cuenta, FechaHora, Movimiento } from './types';

/** Diferencia de precio aceptada al unir un viaje manual con uno importado (1 peso, por redondeo). */
export const TOLERANCIA_PRECIO: Centavos = 100;

function mejorCandidato(
  candidatos: Movimiento[],
  precio: Centavos,
  fecha: FechaHora,
  minutos: number,
): Movimiento | undefined {
  return candidatos
    .filter(
      (m) =>
        Math.abs(m.monto - precio) <= TOLERANCIA_PRECIO && minutosEntre(m.fecha, fecha) <= minutos,
    )
    .sort((a, b) => minutosEntre(a.fecha, fecha) - minutosEntre(b.fecha, fecha))[0];
}

/** Viajes que ya tienen descuentos de Maxim unidos (comisión, IVA o cargo fijo). */
function viajesConDescuentos(movs: readonly Movimiento[]): Set<string> {
  return new Set(movs.flatMap((m) => (m.viajeId ? [m.viajeId] : [])));
}

/**
 * Al importar: ¿hay un viaje que la persona ya escribió a mano y que corresponde a estos descuentos?
 * Solo sirven viajes manuales que todavía no tengan descuentos unidos.
 */
export function buscarViajeManual(
  existentes: readonly Movimiento[],
  precio: Centavos,
  fecha: FechaHora,
  ajustes: Ajustes,
  yaUsados: ReadonlySet<string> = new Set(),
): Movimiento | undefined {
  const conDescuentos = viajesConDescuentos(existentes);
  const candidatos = existentes.filter(
    (m) =>
      m.categoria === 'viaje' &&
      m.origen === 'manual' &&
      !m.deCalle &&
      !conDescuentos.has(m.id) &&
      !yaUsados.has(m.id),
  );
  return mejorCandidato(candidatos, precio, fecha, ajustes.minutosVinculo);
}

export type ResultadoViajeManual =
  { tipo: 'unido'; viaje: Movimiento } | { tipo: 'nuevo'; viaje: Movimiento };

/**
 * Registrar un viaje a mano. Si ya existe un viaje "Calculado" (deducido de la importación) con el
 * mismo precio y a 5 minutos o menos, se UNE con él: se confirma y se le pone la cuenta elegida.
 * Así el ingreso no se cuenta dos veces.
 *
 * Un viaje de calle (por fuera de la app) no pasa por Maxim: nunca se une, siempre es nuevo.
 */
/**
 * Viaje calculado de la tabla que todavía se puede unir con uno escrito a mano o leído de una
 * captura: sin confirmar, o confirmado solo por la tabla.
 */
export function calculadoSinUnir(m: Movimiento): boolean {
  return (
    m.categoria === 'viaje' &&
    m.origen === 'calculado' &&
    !m.cancelado &&
    (m.estadoViaje === 'calculado' || m.confirmadoPorTabla === true)
  );
}

export function registrarViajeManual(
  datos: { precio: Centavos; fecha: FechaHora; cuenta: Cuenta; nota?: string; deCalle?: boolean },
  existentes: readonly Movimiento[],
  ajustes: Ajustes,
  nuevoId: () => string,
  ahora: string,
): ResultadoViajeManual {
  const calculados = existentes.filter(calculadoSinUnir);
  const candidato = datos.deCalle
    ? undefined
    : mejorCandidato(calculados, datos.precio, datos.fecha, ajustes.minutosVinculo);
  if (candidato) {
    const { confirmadoPorTabla: _quitar, ...sinMarca } = candidato;
    return {
      tipo: 'unido',
      viaje: {
        ...sinMarca,
        monto: datos.precio,
        cuenta: datos.cuenta,
        estadoViaje: 'confirmado',
        nota: datos.nota ?? candidato.nota,
      },
    };
  }
  return {
    tipo: 'nuevo',
    viaje: {
      id: nuevoId(),
      fecha: datos.fecha,
      monto: datos.precio,
      categoria: 'viaje',
      cuenta: datos.cuenta,
      origen: 'manual',
      estadoViaje: 'confirmado',
      ...(datos.deCalle ? { deCalle: true as const } : {}),
      ...(datos.nota ? { nota: datos.nota } : {}),
      creadoEn: ahora,
    },
  };
}
