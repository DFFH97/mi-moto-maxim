import { porcentajeDe } from './dinero';
import { minutosEntre } from './fechas';
import { precioDesdeComision, tarifaVigente } from './tarifas';
import type { Ajustes, Categoria, Centavos, FechaHora, FilaMaxim } from './types';

/**
 * Clasificación automática de las filas de Maxim, según las reglas acordadas.
 * Si una fila no encaja en ninguna regla queda "Por clasificar": nunca se adivina.
 */

/** Minúsculas y sin tildes, para comparar el texto del tipo sin importar cómo se escribió. */
export function normalizarTipo(tipo: string): string {
  return tipo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

type TipoConocido =
  | 'recarga_tarjeta'
  | 'comision_sistema_pago'
  | 'iva'
  | 'compensacion'
  | 'compra_turno'
  | 'pedido'
  | 'otro';

export function tipoConocido(tipo: string): TipoConocido {
  const t = normalizarTipo(tipo);
  if (t.includes('pago con la tarjeta bancaria')) return 'recarga_tarjeta';
  if (t.includes('comision del sistema de pago')) return 'comision_sistema_pago';
  if (t.includes('cobro de iva')) return 'iva';
  if (t.includes('compensacion de la cuenta adicional')) return 'compensacion';
  if (t.includes('compra de turno')) return 'compra_turno';
  if (t === 'pedido') return 'pedido';
  return 'otro';
}

export interface Clasificacion {
  categoria: Categoria;
  aviso?: string;
}

/** ¿El IVA corresponde a esta comisión? (19 % de la comisión, con 1 centavo de tolerancia) */
export function ivaCorresponde(comision: Centavos, iva: Centavos, ivaBp: number): boolean {
  return Math.abs(porcentajeDe(Math.abs(comision), ivaBp) - Math.abs(iva)) <= 1;
}

function agruparPorMinuto<T extends { fecha: FechaHora }>(
  filas: readonly T[],
): Map<string, number[]> {
  const grupos = new Map<string, number[]>();
  filas.forEach((f, i) => {
    const g = grupos.get(f.fecha) ?? [];
    g.push(i);
    grupos.set(f.fecha, g);
  });
  return grupos;
}

/**
 * Empareja cada "Cobro de IVA" con un "Pedido" negativo del mismo minuto cuyo 19 % coincida.
 * No importa el orden en que vengan las filas. Devuelve pares [índicePedido, índiceIva].
 */
function emparejarComisiones(
  filas: readonly FilaMaxim[],
  indices: number[],
  ivaBp: number,
): Array<[number, number]> {
  const ivas = indices
    .filter((i) => tipoConocido(filas[i]?.tipo ?? '') === 'iva' && (filas[i]?.importe ?? 0) < 0)
    .sort((a, b) => (filas[a]?.importe ?? 0) - (filas[b]?.importe ?? 0));
  const pedidos = indices.filter(
    (i) => tipoConocido(filas[i]?.tipo ?? '') === 'pedido' && (filas[i]?.importe ?? 0) < 0,
  );
  const usados = new Set<number>();
  const pares: Array<[number, number]> = [];
  for (const iIva of ivas) {
    const iva = filas[iIva]?.importe ?? 0;
    const candidatos = pedidos
      .filter((p) => !usados.has(p) && ivaCorresponde(filas[p]?.importe ?? 0, iva, ivaBp))
      .sort((a, b) => {
        const da = Math.abs(porcentajeDe(Math.abs(filas[a]?.importe ?? 0), ivaBp) - Math.abs(iva));
        const db = Math.abs(porcentajeDe(Math.abs(filas[b]?.importe ?? 0), ivaBp) - Math.abs(iva));
        return da - db;
      });
    const elegido = candidatos[0];
    if (elegido !== undefined) {
      usados.add(elegido);
      pares.push([elegido, iIva]);
    }
  }
  return pares;
}

/** Clasifica todas las filas. Devuelve una clasificación por fila, en el mismo orden. */
export function clasificarFilas(filas: readonly FilaMaxim[], ajustes: Ajustes): Clasificacion[] {
  const resultado: Clasificacion[] = filas.map((f) => clasificarSola(f));

  for (const indices of agruparPorMinuto(filas).values()) {
    const pares = emparejarComisiones(filas, indices, ajustes.ivaBp);
    const comisiones = new Set(pares.map(([p]) => p));
    const ivasConPareja = new Set(pares.map(([, i]) => i));

    for (const i of indices) {
      const fila = filas[i];
      if (!fila) continue;
      const tipo = tipoConocido(fila.tipo);
      if (tipo === 'iva' && fila.importe < 0 && !ivasConPareja.has(i)) {
        resultado[i] = {
          categoria: 'iva',
          aviso: 'No se encontró la comisión de este IVA en el mismo minuto.',
        };
      }
      if (tipo !== 'pedido') continue;
      if (comisiones.has(i)) {
        resultado[i] = { categoria: 'comision' };
      } else if (fila.importe === -tarifaVigente(ajustes.tarifas, fila.fecha).cargoFijo) {
        resultado[i] = { categoria: 'cargo_fijo' };
      } else if (fila.importe > 0) {
        resultado[i] = {
          categoria: 'por_clasificar',
          aviso: '"Pedido" positivo: revisa qué es (puede ser un viaje pagado con tarjeta).',
        };
      } else {
        resultado[i] = {
          categoria: 'por_clasificar',
          aviso: '"Pedido" negativo sin IVA en el mismo minuto y distinto al cargo fijo.',
        };
      }
    }
  }
  return resultado;
}

/** Reglas que dependen de una sola fila (todo menos "Pedido"). */
function clasificarSola(fila: FilaMaxim): Clasificacion {
  const negativo = fila.importe < 0;
  switch (tipoConocido(fila.tipo)) {
    case 'recarga_tarjeta':
      return fila.importe > 0
        ? { categoria: 'recarga' }
        : { categoria: 'por_clasificar', aviso: 'Pago con tarjeta negativo: revisa qué es.' };
    case 'comision_sistema_pago':
      return negativo
        ? { categoria: 'costo_recarga' }
        : porClasificar('Valor positivo inesperado.');
    case 'iva':
      return negativo ? { categoria: 'iva' } : porClasificar('IVA positivo inesperado.');
    case 'compensacion':
      return negativo ? { categoria: 'dotacion' } : porClasificar('Valor positivo inesperado.');
    case 'compra_turno':
      return negativo ? { categoria: 'compra_turno' } : porClasificar('Valor positivo inesperado.');
    case 'pedido':
      return { categoria: 'por_clasificar' };
    default:
      return porClasificar('Tipo desconocido: clasifícalo tú.');
  }
}

function porClasificar(aviso: string): Clasificacion {
  return { categoria: 'por_clasificar', aviso };
}

export interface FilaConCategoria extends FilaMaxim {
  categoria: Categoria;
}

/** Un viaje deducido de sus descuentos. Los índices apuntan a las filas. */
export interface ViajeDeducido {
  fecha: FechaHora;
  precio: Centavos;
  comision: number;
  iva?: number;
  cargoFijo?: number;
}

/**
 * Deduce los viajes a partir de las comisiones (ya revisadas por la persona).
 * A cada comisión se le une su IVA (mismo minuto) y un cargo fijo (mismo minuto; si no hay,
 * el más cercano a 1 minuto o menos).
 */
export function deducirViajes(
  filas: readonly FilaConCategoria[],
  ajustes: Ajustes,
): ViajeDeducido[] {
  const usados = new Set<number>();
  const viajes: ViajeDeducido[] = [];
  const buscar = (cat: Categoria, cumple: (i: number) => boolean) =>
    filas.findIndex((f, i) => f.categoria === cat && !usados.has(i) && cumple(i));

  filas.forEach((f, i) => {
    if (f.categoria !== 'comision') return;
    usados.add(i);
    const tarifa = tarifaVigente(ajustes.tarifas, f.fecha);
    const iva = buscar(
      'iva',
      (j) =>
        filas[j]?.fecha === f.fecha &&
        ivaCorresponde(f.importe, filas[j]?.importe ?? 0, ajustes.ivaBp),
    );
    if (iva >= 0) usados.add(iva);
    let cargo = buscar('cargo_fijo', (j) => filas[j]?.fecha === f.fecha);
    if (cargo < 0)
      cargo = buscar('cargo_fijo', (j) => minutosEntre(filas[j]?.fecha ?? f.fecha, f.fecha) <= 1);
    if (cargo >= 0) usados.add(cargo);
    viajes.push({
      fecha: f.fecha,
      precio: precioDesdeComision(f.importe, tarifa),
      comision: i,
      ...(iva >= 0 ? { iva } : {}),
      ...(cargo >= 0 ? { cargoFijo: cargo } : {}),
    });
  });
  return viajes;
}
