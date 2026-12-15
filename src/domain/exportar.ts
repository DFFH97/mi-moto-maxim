import { efecto } from './cuentas';
import { formatoFecha } from './fechas';
import { claseDe, type Movimiento, NOMBRE_CATEGORIA, NOMBRE_CUENTA } from './types';

const NOMBRE_CLASE = {
  ingreso: 'Ingreso',
  egreso: 'Egreso',
  traslado: 'Traslado',
  por_clasificar: 'Por clasificar',
} as const;

export const ENCABEZADOS_EXCEL = [
  'Fecha',
  'Clase',
  'Categoría',
  'Cuenta',
  'Cuenta destino',
  'Monto (COP)',
  'Efecto Banco',
  'Efecto Efectivo',
  'Efecto Saldo Maxim',
  'Estado del viaje',
  'Origen',
  'Tipo en Maxim',
  'Comentarios de Maxim',
  'Pedido',
  'Nota',
] as const;

/** Filas para la hoja de Excel. Montos en pesos (número con decimales), listos para sumar. */
export function filasExcel(movs: readonly Movimiento[]): Array<Array<string | number>> {
  return [...movs]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((m) => {
      const e = efecto(m);
      const pesos = (c: number | undefined) => (c ?? 0) / 100;
      const clase = claseDe(m.categoria);
      return [
        formatoFecha(m.fecha),
        NOMBRE_CLASE[clase],
        NOMBRE_CATEGORIA[m.categoria],
        NOMBRE_CUENTA[m.cuenta],
        m.cuentaDestino ? NOMBRE_CUENTA[m.cuentaDestino] : '',
        clase === 'por_clasificar' ? pesos(m.importeOriginal) : pesos(m.monto),
        pesos(e.banco),
        pesos(e.efectivo),
        pesos(e.maxim),
        m.estadoViaje === 'calculado'
          ? 'Calculado'
          : m.estadoViaje === 'confirmado'
            ? 'Confirmado'
            : '',
        m.origen === 'importado'
          ? 'Importado'
          : m.origen === 'calculado'
            ? 'Calculado'
            : m.deCalle
              ? 'Manual (calle)'
              : 'Manual',
        m.tipoMaxim ?? '',
        m.comentarioMaxim ?? '',
        m.pedidoId ?? '',
        m.nota ?? '',
      ];
    });
}
