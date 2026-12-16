/**
 * Tipos básicos de la app.
 *
 * Reglas de oro:
 * - Todo monto se guarda en CENTAVOS enteros ($4.028,84 → 402884).
 * - Toda fecha se guarda como texto en hora de Colombia: "2026-12-14T19:33".
 *   Colombia no cambia de hora en el año, así que comparar textos sirve para ordenar.
 */

export type Centavos = number;
/** "AAAA-MM-DDTHH:mm" en hora de Colombia. */
export type FechaHora = string;

export type Cuenta = 'banco' | 'efectivo' | 'maxim';

export const CUENTAS: readonly Cuenta[] = ['banco', 'efectivo', 'maxim'];

export const NOMBRE_CUENTA: Record<Cuenta, string> = {
  banco: 'Banco',
  efectivo: 'Efectivo',
  maxim: 'Saldo Maxim',
};

export type CategoriaIngreso = 'viaje' | 'propina' | 'otro_ingreso';
export type CategoriaEgreso =
  | 'comision'
  | 'iva'
  | 'cargo_fijo'
  | 'costo_recarga'
  | 'dotacion'
  | 'compra_turno'
  | 'gasolina'
  | 'mantenimiento'
  | 'peajes'
  | 'comida'
  | 'cashback'
  | 'otro_gasto';
export type CategoriaTraslado =
  'recarga' | 'pago_sin_efectivo' | 'abono_deuda_cliente' | 'traslado';

export const CATEGORIAS_TRASLADO: readonly CategoriaTraslado[] = [
  'recarga',
  'pago_sin_efectivo',
  'abono_deuda_cliente',
  'traslado',
];
export type Categoria = CategoriaIngreso | CategoriaEgreso | CategoriaTraslado | 'por_clasificar';

export type Clase = 'ingreso' | 'egreso' | 'traslado' | 'por_clasificar';

export const CATEGORIAS_INGRESO: readonly CategoriaIngreso[] = ['viaje', 'propina', 'otro_ingreso'];
export const CATEGORIAS_EGRESO: readonly CategoriaEgreso[] = [
  'comision',
  'iva',
  'cargo_fijo',
  'costo_recarga',
  'dotacion',
  'compra_turno',
  'gasolina',
  'mantenimiento',
  'peajes',
  'comida',
  'cashback',
  'otro_gasto',
];
/** Gastos que el conductor registra a mano. */
export const GASTOS_MANUALES: readonly CategoriaEgreso[] = [
  'gasolina',
  'mantenimiento',
  'peajes',
  'comida',
  'otro_gasto',
];

export const NOMBRE_CATEGORIA: Record<Categoria, string> = {
  viaje: 'Viaje',
  propina: 'Propina',
  otro_ingreso: 'Otro ingreso',
  comision: 'Comisión',
  iva: 'IVA',
  cargo_fijo: 'Cargo fijo por viaje',
  costo_recarga: 'Costo de recarga',
  dotacion: 'Dotación (chaqueta)',
  compra_turno: 'Compra de turno',
  gasolina: 'Gasolina',
  mantenimiento: 'Mantenimiento',
  peajes: 'Peajes',
  comida: 'Comida',
  cashback: 'Cashback al cliente',
  otro_gasto: 'Otro gasto',
  recarga: 'Recarga (Banco → Maxim)',
  pago_sin_efectivo: 'Pago sin efectivo (Efectivo → Maxim)',
  abono_deuda_cliente: 'Abono de deuda del cliente (Maxim → Efectivo)',
  traslado: 'Traslado entre cuentas',
  por_clasificar: 'Por clasificar',
};

export function claseDe(categoria: Categoria): Clase {
  if (categoria === 'por_clasificar') return 'por_clasificar';
  if ((CATEGORIAS_TRASLADO as readonly string[]).includes(categoria)) return 'traslado';
  if ((CATEGORIAS_INGRESO as readonly string[]).includes(categoria)) return 'ingreso';
  return 'egreso';
}

export type EstadoViaje = 'calculado' | 'confirmado';

/**
 * Un movimiento de dinero.
 *
 * - ingreso: suma `monto` a `cuenta`.
 * - egreso: resta `monto` de `cuenta`.
 * - traslado: resta de `cuenta` y suma a `cuentaDestino`. No es ingreso ni egreso.
 * - por_clasificar: mueve `importeOriginal` (con su signo) en `cuenta`, para que el saldo cuadre,
 *   pero no cuenta en la ganancia hasta que lo clasifiques.
 */
export interface Movimiento {
  id: string;
  fecha: FechaHora;
  /** Siempre positivo. */
  monto: Centavos;
  categoria: Categoria;
  cuenta: Cuenta;
  cuentaDestino?: Cuenta;
  origen: 'importado' | 'manual' | 'calculado';
  /** Importe con signo tal como lo mostró Maxim (solo importados). */
  importeOriginal?: Centavos;
  /** Texto "Tipo" de Maxim (solo importados). */
  tipoMaxim?: string;
  /** Texto "Comentarios" de Maxim (solo importados). */
  comentarioMaxim?: string;
  /** Número de pedido de Maxim, sacado de los comentarios. Une los movimientos de un viaje. */
  pedidoId?: string;
  /** Fila importada de donde salió. */
  filaId?: string;
  importacionId?: string;
  /** Solo viajes: calculado (precio estimado) o confirmado por ti. */
  estadoViaje?: EstadoViaje;
  /**
   * Solo viajes: tomado en la calle, por fuera de la app de Maxim. No tiene comisión ni
   * descuentos y nunca se une con un viaje importado.
   */
  deCalle?: true;
  /**
   * Solo viajes: el precio salió de una captura de "Mis pedidos" (OCR). Sirve para no volver a
   * leer el mismo viaje cuando otra captura lo muestra de nuevo.
   */
  deCaptura?: true;
  /**
   * Solo viajes calculados: la tabla de Maxim trae completos su comisión (con número de pedido),
   * su IVA y su cargo fijo, así que quedó confirmado solo. Todavía se puede unir con el mismo viaje
   * escrito a mano o leído de una captura (y entonces se quita esta marca).
   */
  confirmadoPorTabla?: true;
  /**
   * Solo viajes: pedido cancelado, no te pagaron (por ejemplo, un pedido de estafa que tuviste que
   * abandonar). El ingreso queda en 0; los descuentos que Maxim sí cobró siguen siendo gastos.
   * `precioAntesDeCancelar` guarda el precio para poder deshacerlo.
   */
  cancelado?: true;
  precioAntesDeCancelar?: Centavos;
  /** En descuentos (comisión, IVA, cargo fijo): el viaje al que pertenecen. */
  viajeId?: string;
  /** En un costo de recarga escrito a mano: la recarga a la que pertenece. */
  recargaId?: string;
  nota?: string;
  creadoEn: string;
}

/** Fila tal como vino de Maxim (se guarda para detectar duplicados). */
export interface FilaMaxim {
  fecha: FechaHora;
  importe: Centavos;
  tipo: string;
  /** Columna "Comentarios" de Maxim, por ejemplo "Intereses sobre el pedido ID 1157…". */
  comentario?: string;
}

export interface FilaGuardada extends FilaMaxim {
  id: string;
  clave: string;
  importacionId: string;
}

export interface Importacion {
  id: string;
  fecha: string;
  filasNuevas: number;
  filasRepetidas: number;
  desde?: FechaHora;
  hasta?: FechaHora;
}

/** Porcentaje de comisión y cargo fijo vigentes desde una fecha. */
export interface Tarifa {
  desde: FechaHora;
  /** Comisión con chaqueta (pasando fotocontrol), en puntos básicos: 12 % = 1200. */
  porcentajeBp: number;
  /** Comisión sin chaqueta: 20 % = 2000. Si falta (ajustes viejos) se usa 20 %. */
  porcentajeSinChaquetaBp?: number;
  cargoFijo: Centavos;
}

export interface SaldoInicial {
  monto: Centavos;
  /** Los movimientos desde esta fecha (inclusive) se suman al saldo. */
  fecha: FechaHora;
}

export interface Ajustes {
  tarifas: Tarifa[];
  /** IVA en puntos básicos: 19 % = 1900. */
  ivaBp: number;
  saldosIniciales: Record<Cuenta, SaldoInicial>;
  deudaChaqueta: { monto: Centavos; fecha: FechaHora };
  /**
   * Si la persona tiene la chaqueta (y pasa fotocontrol con ella) desde una fecha. Con chaqueta la
   * comisión es la normal (12 %) y Maxim descuenta un abono por la chaqueta (5 % del valor de los
   * viajes del día) hasta terminar de pagarla. Sin chaqueta la comisión es la de "sin chaqueta".
   */
  chaqueta: { tiene: boolean; desde: FechaHora; abonoBp: number };
  /** Minutos de diferencia permitidos al unir un viaje manual con uno importado. */
  minutosVinculo: number;
  /** Días ("AAAA-MM-DD") en que la persona dijo que no tanqueó: la app deja de preguntar. */
  diasSinTanquear: string[];
}

export const AJUSTES_INICIALES: Ajustes = {
  tarifas: [
    {
      desde: '2000-01-01T00:00',
      porcentajeBp: 1200,
      porcentajeSinChaquetaBp: 2000,
      cargoFijo: 20000,
    },
  ],
  ivaBp: 1900,
  saldosIniciales: {
    banco: { monto: 0, fecha: '2000-01-01T00:00' },
    efectivo: { monto: 0, fecha: '2000-01-01T00:00' },
    maxim: { monto: 0, fecha: '2000-01-01T00:00' },
  },
  // Chaqueta: valor inicial 80.000. Los abonos desde el 03/12/2026 la reducen
  // (al 14/12/2026 iban 13.055 abonados y quedaban 66.945 pendientes).
  deudaChaqueta: { monto: 8000000, fecha: '2026-12-03T00:00' },
  chaqueta: { tiene: true, desde: '2000-01-01T00:00', abonoBp: 500 },
  minutosVinculo: 5,
  diasSinTanquear: [],
};
