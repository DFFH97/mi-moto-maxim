import { porcentajeDe } from './dinero';
import { minutosEntre } from './fechas';
import { precioDesdeComision, tarifaVigente, tieneChaquetaEn } from './tarifas';
import type { Ajustes, Categoria, Centavos, FechaHora, FilaMaxim } from './types';

/**
 * Clasificación automática de las filas de Maxim, según las reglas acordadas.
 * Si una fila no encaja en ninguna regla queda "Por clasificar": nunca se adivina.
 */

/** Minúsculas y sin tildes, para comparar el texto del tipo sin importar cómo se escribió. */
export function normalizarTipo(tipo: string): string {
  return tipo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Número de pedido de Maxim en los comentarios ("… pedido ID 11573001490988409"). */
export function pedidoDe(comentario: string | undefined): string | undefined {
  return comentario ? /\d{8,}/.exec(comentario)?.[0] : undefined;
}

/**
 * Reglas por la columna Comentarios. Tienen prioridad sobre el Tipo.
 * Devuelve null si el comentario no dice nada conocido.
 */
export function clasificarPorComentario(fila: FilaMaxim): Clasificacion | null {
  const c = normalizarTipo(fila.comentario ?? '');
  if (!c) return null;
  const negativo = fila.importe < 0;
  const reglas: Array<[string, Categoria, 'negativo' | 'positivo']> = [
    ['intereses sobre el pedido', 'comision', 'negativo'],
    ['iva a la comision', 'iva', 'negativo'],
    ['deduccion del cliente', 'cargo_fijo', 'negativo'],
    ['cashback al cliente', 'cashback', 'negativo'],
    ['pago sin efectivo del pedido', 'pago_sin_efectivo', 'positivo'],
    ['abono de la deuda de la cuenta personal del cliente', 'abono_deuda_cliente', 'negativo'],
  ];
  for (const [texto, categoria, signo] of reglas) {
    if (!c.includes(texto)) continue;
    if ((signo === 'negativo') !== negativo) {
      return porClasificar(`El comentario dice "${texto}" pero el valor tiene el signo contrario.`);
    }
    return { categoria };
  }
  return null;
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
  const porComentario = filas.map((f) => clasificarPorComentario(f));
  porComentario.forEach((c, i) => {
    if (c) resultado[i] = c;
  });

  // Respaldo para filas sin número de pedido en los comentarios: se agrupan por minuto.
  const sinPedido = filas.map((_, i) => i).filter((i) => !pedidoDe(filas[i]?.comentario));
  const grupos = new Map<string, number[]>();
  for (const [fecha, indices] of agruparPorMinuto(filas)) {
    const libres = indices.filter((i) => sinPedido.includes(i) && !porComentario[i]);
    if (libres.length) grupos.set(fecha, libres);
  }

  for (const indices of grupos.values()) {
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
  /** Otras filas del mismo pedido (cashback, pago sin efectivo, abono de deuda…). */
  otros: number[];
}

/**
 * Deduce los viajes a partir de las comisiones (ya revisadas por la persona).
 * - Si la comisión trae número de pedido, se le unen TODAS las filas con ese mismo número.
 * - Si no (filas sin comentarios), se le une su IVA (mismo minuto) y un cargo fijo (mismo minuto;
 *   si no hay, el más cercano a 1 minuto o menos), sin tocar filas que sí tienen pedido.
 */
export function deducirViajes(
  filas: readonly FilaConCategoria[],
  ajustes: Ajustes,
): ViajeDeducido[] {
  const usados = new Set<number>();
  const viajes: ViajeDeducido[] = [];
  filas.forEach((f, i) => {
    if (pedidoDe(f.comentario)) usados.add(i);
  });
  const conPedido = deducirPorPedido(filas, ajustes);
  const buscar = (cat: Categoria, cumple: (i: number) => boolean) =>
    filas.findIndex((f, i) => f.categoria === cat && !usados.has(i) && cumple(i));

  filas.forEach((f, i) => {
    if (f.categoria !== 'comision' || pedidoDe(f.comentario)) return;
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
      precio: precioDesdeComision(f.importe, tarifa, tieneChaquetaEn(ajustes, f.fecha)),
      comision: i,
      ...(iva >= 0 ? { iva } : {}),
      ...(cargo >= 0 ? { cargoFijo: cargo } : {}),
      otros: [],
    });
  });
  return [...conPedido, ...viajes].sort((a, b) => a.comision - b.comision);
}

/** Viajes de las comisiones que traen número de pedido. */
function deducirPorPedido(filas: readonly FilaConCategoria[], ajustes: Ajustes): ViajeDeducido[] {
  const porPedido = new Map<string, number[]>();
  filas.forEach((f, i) => {
    const id = pedidoDe(f.comentario);
    if (id) porPedido.set(id, [...(porPedido.get(id) ?? []), i]);
  });
  const viajes: ViajeDeducido[] = [];
  for (const indices of porPedido.values()) {
    const comision = indices.find((i) => filas[i]?.categoria === 'comision');
    const f = comision === undefined ? undefined : filas[comision];
    if (comision === undefined || !f) continue;
    const iva = indices.find((i) => filas[i]?.categoria === 'iva');
    const cargo = indices.find((i) => filas[i]?.categoria === 'cargo_fijo');
    viajes.push({
      fecha: f.fecha,
      precio: precioDesdeComision(
        f.importe,
        tarifaVigente(ajustes.tarifas, f.fecha),
        tieneChaquetaEn(ajustes, f.fecha),
      ),
      comision,
      ...(iva !== undefined ? { iva } : {}),
      ...(cargo !== undefined ? { cargoFijo: cargo } : {}),
      otros: indices.filter((i) => i !== comision && i !== iva && i !== cargo),
    });
  }
  return viajes;
}
