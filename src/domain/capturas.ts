import { leerImporteApp } from './dinero';
import { minutosEntre } from './fechas';
import type { Ajustes, Centavos, Cuenta, FechaHora, Movimiento } from './types';
import { calculadoSinUnir, TOLERANCIA_PRECIO } from './viajes';

/**
 * Capturas de pantalla de "Mis pedidos" en la app de Maxim, ya pasadas por OCR (texto).
 *
 * Cada tarjeta trae, en este orden: "Maxim Colombia, Moto Viajes", el precio ("$5100", a veces con
 * una flecha o estrella al lado), las direcciones y al final "Pedido cumplido / 14 diciembre 2026,
 * 15:52". Solo se sacan la fecha y el precio: las direcciones se ignoran y nunca se guardan.
 */

export interface TarjetaPedido {
  fecha: FechaHora;
  precio: Centavos;
}

/** Tarjeta que no se puede usar (cortada, cancelada), explicada en palabras simples. */
export interface Omitida {
  /** Fecha del pedido, si se alcanzó a leer. */
  fecha?: FechaHora;
  /** Tarjeta cortada abajo: su precio y la fecha del pedido anterior en la misma captura. */
  cortadaAbajo?: { precio: Centavos; despuesDe?: FechaHora };
  texto: string;
}

export interface LecturaCaptura {
  tarjetas: TarjetaPedido[];
  omitidas: Omitida[];
}

const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

/** "Pedido cumplido / 14 diciembre 2026, 15:52". El OCR a veces lee la barra como l, I o 1. */
const LINEA_FECHA =
  /Pedido\s+(\p{L}+)\s*[/|lI1]?\s*(\d{1,2})\s+(?:de\s+)?(\p{L}+)\s+(?:de\s+)?(\d{4}),?\s+(\d{1,2})[:.](\d{2})/iu;

/**
 * Renglón que es solo un precio: "$5100", "$5333.6". Puede traer al lado un ícono que el OCR lee
 * como 1 o 2 letras ("$5100 1", "$4800 *"). El OCR a veces confunde el signo $ con S, o con una
 * imagen borrosa mete una letra suelta justo después del $ ("$a4800"); solo se acepta después del
 * $ de verdad, para no confundir direcciones.
 */
const LINEA_PRECIO = /^(?:\$\s?[a-zA-Z]?|[S§])\s?(\d+(?:[.,]\d{1,3})?)(?:\s+\S{1,2})?$/;

const quitarTildes = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '');
const dos = (n: number) => String(n).padStart(2, '0');

function leerPrecio(texto: string): Centavos | null {
  // "12.000" sería doce mil (separador de miles); "5333.6" y "5333,6" llevan decimales.
  if (/^\d{1,3}\.\d{3}$/.test(texto)) return leerImporteApp(texto.replace('.', ''));
  return leerImporteApp(texto.replace(',', '.'));
}

export function leerTextoCaptura(texto: string): LecturaCaptura {
  const tarjetas: TarjetaPedido[] = [];
  const omitidas: Omitida[] = [];
  let precio: Centavos | null = null;

  for (const renglon of texto.split(/\r?\n/)) {
    const limpio = renglon.trim();
    const mPrecio = LINEA_PRECIO.exec(limpio);
    if (mPrecio) {
      precio = leerPrecio(mPrecio[1] ?? '');
      continue;
    }
    const m = LINEA_FECHA.exec(limpio);
    if (!m) continue;
    const [, estado = '', d = '', nombreMes = '', anio = '', h = '', min = ''] = m;
    const mes = MESES[quitarTildes(nombreMes.toLowerCase())];
    const fecha: FechaHora | null =
      mes && Number(h) < 24 && Number(min) < 60 && Number(d) >= 1 && Number(d) <= 31
        ? `${anio}-${dos(mes)}-${dos(Number(d))}T${dos(Number(h))}:${min}`
        : null;
    const cuando = `${d} ${nombreMes} ${h}:${min}`;
    if (!fecha) {
      omitidas.push({ texto: `No se entendió la fecha "${cuando}".` });
    } else if (!/^cumplid/i.test(estado)) {
      omitidas.push({
        fecha,
        texto: `Pedido del ${cuando}: no está cumplido (${estado.toLowerCase()}), no cuenta.`,
      });
    } else if (precio === null) {
      omitidas.push({
        fecha,
        texto: `Pedido del ${cuando}: el precio no se ve completo en la captura.`,
      });
    } else {
      tarjetas.push({ fecha, precio });
    }
    precio = null;
  }
  if (precio !== null) {
    const anterior = tarjetas.at(-1)?.fecha;
    omitidas.push({
      cortadaAbajo: { precio, ...(anterior ? { despuesDe: anterior } : {}) },
      texto:
        'Una tarjeta quedó cortada abajo: se ve el precio, pero no la fecha. Si no sale en otra captura, toma una más abajo.',
    });
  }
  return { tarjetas, omitidas };
}

/**
 * Avisos para mostrar al leer varias capturas, sin repetidos y sin los que otra captura resolvió:
 * - un pedido con el precio cortado que sí se leyó completo en otra captura;
 * - una tarjeta cortada abajo cuyo pedido sale completo en otra captura (mismo precio, después
 *   del último pedido leído en la captura cortada).
 */
export function avisosDeCapturas(lecturas: readonly LecturaCaptura[]): string[] {
  const todas = lecturas.flatMap((l) => l.tarjetas);
  const leidas = new Set(todas.map((t) => t.fecha));
  const resuelta = (o: Omitida): boolean => {
    if (o.fecha) return leidas.has(o.fecha);
    const c = o.cortadaAbajo;
    if (!c) return false;
    return todas.some(
      (t) =>
        Math.abs(t.precio - c.precio) <= TOLERANCIA_PRECIO &&
        (!c.despuesDe || t.fecha > c.despuesDe),
    );
  };
  const avisos = lecturas.flatMap((l) =>
    l.omitidas.filter((o) => !resuelta(o)).map((o) => o.texto),
  );
  return [...new Set(avisos)];
}

export type AccionCaptura =
  /** Ya se leyó en una captura anterior, o ya estaba anotado: no se vuelve a contar. */
  | { tipo: 'ya_registrado'; viaje: Movimiento }
  /** Aparece dos veces en estas mismas capturas. */
  | { tipo: 'repetido' }
  /** Hay un viaje "Calculado" de la importación a esa hora: se confirma con el precio real. */
  | {
      tipo: 'confirmar';
      viaje: Movimiento;
      /**
       * Deuda del cliente pagada en efectivo junto con el viaje («Abono de la deuda de la cuenta
       * personal del cliente»). La captura muestra precio + abono; el viaje vale el precio.
       */
      abonoCliente?: Centavos;
    }
  /** Todavía no se importó: queda anotado y se une con la comisión cuando importes. */
  | { tipo: 'nuevo' };

export interface PedidoLeido extends TarjetaPedido {
  accion: AccionCaptura;
}

/**
 * Decide qué hacer con cada tarjeta leída, sin contar dos veces el mismo viaje:
 * 1. Si ya hay un viaje leído de captura a esa misma hora, o un viaje ya confirmado con el mismo
 *    precio a 5 minutos o menos, es un viaje ya registrado (las capturas a veces muestran pedidos
 *    viejos).
 * 2. Si hay un viaje "Calculado" a 5 minutos o menos, se confirma (mejor si el precio es igual).
 * 3. Si no, es un viaje nuevo.
 */
export function planificarCapturas(
  tarjetas: readonly TarjetaPedido[],
  movimientos: readonly Movimiento[],
  ajustes: Ajustes,
): PedidoLeido[] {
  const viajes = movimientos.filter((m) => m.categoria === 'viaje' && !m.deCalle);
  const vistas = new Set<string>();
  const calculadosUsados = new Set<string>();
  const cerca = (m: Movimiento, t: TarjetaPedido) =>
    minutosEntre(m.fecha, t.fecha) <= ajustes.minutosVinculo;
  // Abonos de deuda de clientes unidos a cada viaje: la captura muestra precio + abono.
  const abonos = new Map<string, Centavos>();
  for (const m of movimientos) {
    if (m.categoria === 'abono_deuda_cliente' && m.viajeId) {
      abonos.set(m.viajeId, (abonos.get(m.viajeId) ?? 0) + m.monto);
    }
  }
  const mismoPrecio = (m: Movimiento, t: TarjetaPedido) =>
    Math.abs(m.monto - t.precio) <= TOLERANCIA_PRECIO ||
    Math.abs(m.monto + (abonos.get(m.id) ?? 0) - t.precio) <= TOLERANCIA_PRECIO;

  return [...tarjetas]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((t): PedidoLeido => {
      if (vistas.has(t.fecha)) return { ...t, accion: { tipo: 'repetido' } };
      vistas.add(t.fecha);

      const registrado =
        viajes.find((m) => m.deCaptura && m.fecha === t.fecha) ??
        viajes.find((m) => m.estadoViaje === 'confirmado' && cerca(m, t) && mismoPrecio(m, t));
      if (registrado) return { ...t, accion: { tipo: 'ya_registrado', viaje: registrado } };

      const calculado = viajes
        .filter((m) => calculadoSinUnir(m) && !calculadosUsados.has(m.id) && cerca(m, t))
        .sort(
          (a, b) =>
            Number(mismoPrecio(b, t)) - Number(mismoPrecio(a, t)) ||
            minutosEntre(a.fecha, t.fecha) - minutosEntre(b.fecha, t.fecha),
        )[0];
      if (calculado) {
        calculadosUsados.add(calculado.id);
        const abonoCliente = abonos.get(calculado.id);
        return {
          ...t,
          accion: {
            tipo: 'confirmar',
            viaje: calculado,
            ...(abonoCliente ? { abonoCliente } : {}),
          },
        };
      }
      return { ...t, accion: { tipo: 'nuevo' } };
    });
}

export interface PedidoElegido {
  pedido: PedidoLeido;
  /** Precio final (la persona puede corregir lo que leyó el OCR). */
  precio: Centavos;
  cuenta: Cuenta;
}

/** Los viajes que hay que guardar: los calculados confirmados y los nuevos. */
export function viajesDeCapturas(
  elegidos: readonly PedidoElegido[],
  nuevoId: () => string,
  ahora: string,
): Movimiento[] {
  return elegidos.flatMap(({ pedido, precio, cuenta }): Movimiento[] => {
    const { accion } = pedido;
    if (accion.tipo === 'confirmar') {
      const { confirmadoPorTabla: _quitar, ...viaje } = accion.viaje;
      // Si el cliente pagó también una deuda, esa parte ya está como traslado: el viaje vale el resto.
      const monto = Math.max(0, precio - (accion.abonoCliente ?? 0));
      return [{ ...viaje, monto, cuenta, estadoViaje: 'confirmado', deCaptura: true }];
    }
    if (accion.tipo === 'nuevo') {
      return [
        {
          id: nuevoId(),
          fecha: pedido.fecha,
          monto: precio,
          categoria: 'viaje',
          cuenta,
          origen: 'manual',
          estadoViaje: 'confirmado',
          deCaptura: true,
          creadoEn: ahora,
        },
      ];
    }
    return [];
  });
}
