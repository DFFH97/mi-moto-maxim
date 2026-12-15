import { ENCABEZADOS_EXCEL, filasExcel } from '../domain/exportar';
import { ahoraColombia } from '../domain/fechas';
import type { Movimiento } from '../domain/types';

/** Crea un archivo .xlsx con los movimientos. La librería se carga solo cuando se necesita. */
export async function exportarExcel(movs: readonly Movimiento[]): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const encabezado = ENCABEZADOS_EXCEL.map((t) => ({ value: t, fontWeight: 'bold' as const }));
  const datos = [encabezado, ...filasExcel(movs)];
  await writeXlsxFile(datos, {
    sheet: 'Movimientos',
    columns: [18, 14, 24, 14, 14, 14, 14, 14, 16, 14, 12, 34, 44, 20, 30].map((width) => ({
      width,
    })),
  }).toFile(`mi-moto-maxim-${ahoraColombia().slice(0, 10)}.xlsx`);
}
