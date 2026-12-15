import { useMemo, useState } from 'react';
import { calcularSaldos, deudaChaqueta, diferenciaCuadre, resumir } from '../domain/cuentas';
import { formatoPesos } from '../domain/dinero';
import { ahoraColombia, diasEntre, formatoFecha, rangoPeriodo } from '../domain/fechas';
import {
  type Ajustes,
  CUENTAS,
  type Cuenta,
  type Movimiento,
  NOMBRE_CUENTA,
} from '../domain/types';
import { PreguntaCombustible } from './Combustible';
import { Aviso, CampoMonto, Pesos, SelectorCuenta, Tarjeta } from './comunes';
import { useUltimaImportacion } from './datos';
import type { FiltroMovimientos } from './Movimientos';

export function Inicio({
  movimientos,
  ajustes,
  irA,
}: {
  movimientos: Movimiento[];
  ajustes: Ajustes;
  irA: (destino: 'importar' | 'movimientos', filtro?: Partial<FiltroMovimientos>) => void;
}) {
  const ahora = ahoraColombia();
  const hoy = rangoPeriodo(ahora, 'dia');
  const resumenHoy = useMemo(
    () => resumir(movimientos, hoy.desde, hoy.hasta),
    [movimientos, hoy.desde, hoy.hasta],
  );
  const saldos = useMemo(() => calcularSaldos(movimientos, ajustes), [movimientos, ajustes]);
  const chaqueta = useMemo(() => deudaChaqueta(movimientos, ajustes), [movimientos, ajustes]);
  const porClasificar = movimientos.filter((m) => m.categoria === 'por_clasificar').length;
  const calculados = movimientos.filter((m) => m.estadoViaje === 'calculado').length;

  return (
    <>
      <RecordatorioImportar irA={() => irA('importar')} ahora={ahora} />

      <Tarjeta titulo="Hoy">
        <p className="grande">
          <Pesos valor={resumenHoy.ganancia} signo />
        </p>
        <p className="sub">Ganancia de hoy (ingresos menos gastos)</p>
        <dl className="pares">
          <dt>Ingresos</dt>
          <dd>{formatoPesos(resumenHoy.ingresos)}</dd>
          <dt>Gastos y descuentos</dt>
          <dd>{formatoPesos(resumenHoy.egresos)}</dd>
          <dt>Combustible</dt>
          <dd>{formatoPesos(resumenHoy.egresosPorCategoria.gasolina ?? 0)}</dd>
          <dt>Viajes</dt>
          <dd>{resumenHoy.viajes}</dd>
        </dl>
      </Tarjeta>

      <PreguntaCombustible movimientos={movimientos} ajustes={ajustes} />

      {(porClasificar > 0 || calculados > 0) && (
        <Tarjeta titulo="Pendientes">
          {porClasificar > 0 && (
            <button
              type="button"
              className="enlace"
              onClick={() => irA('movimientos', { categoria: 'por_clasificar' })}
            >
              ⚠️ {porClasificar} movimiento{porClasificar === 1 ? '' : 's'} por clasificar
            </button>
          )}
          {calculados > 0 && (
            <button
              type="button"
              className="enlace"
              onClick={() => irA('movimientos', { soloCalculados: true })}
            >
              🧮 {calculados} viaje{calculados === 1 ? '' : 's'} con precio calculado sin confirmar
            </button>
          )}
        </Tarjeta>
      )}

      <Tarjeta titulo="Saldos">
        <dl className="pares">
          {CUENTAS.map((c) => (
            <div key={c} className="par">
              <dt>{NOMBRE_CUENTA[c]}</dt>
              <dd>
                <Pesos valor={saldos[c]} />
              </dd>
            </div>
          ))}
        </dl>
        <Cuadre saldos={saldos} />
      </Tarjeta>

      <Tarjeta titulo="Deuda de la chaqueta">
        <p className="grande">{formatoPesos(chaqueta.pendiente)}</p>
        <p className="sub">
          Pendiente de {formatoPesos(ajustes.deudaChaqueta.monto)}. Abonado desde el{' '}
          {formatoFecha(ajustes.deudaChaqueta.fecha)}: {formatoPesos(chaqueta.abonado)}. En la
          ganancia solo se resta lo que Maxim ya descontó.
        </p>
      </Tarjeta>
    </>
  );
}

function RecordatorioImportar({ irA, ahora }: { irA: () => void; ahora: string }) {
  const ultima = useUltimaImportacion();
  if (ultima === undefined) return null;
  const dias = ultima ? diasEntre(ultima.fecha, ahora) : null;
  if (dias !== null && dias < 7) return null;
  return (
    <Aviso tono="alerta">
      <p>
        {dias === null
          ? 'Todavía no has importado tus movimientos de Maxim.'
          : `Hace ${dias} días que no importas tus movimientos.`}{' '}
        Maxim solo muestra los últimos 3 meses: impórtalos cada semana.
      </p>
      <button type="button" className="boton" onClick={irA}>
        Importar ahora
      </button>
    </Aviso>
  );
}

/** Compara el saldo calculado con el saldo real que la persona ve. */
function Cuadre({ saldos }: { saldos: Record<Cuenta, number> }) {
  const [cuenta, setCuenta] = useState<Cuenta>('maxim');
  const [real, setReal] = useState<number | null>(null);
  const [clave, setClave] = useState(0);
  const diferencia = real === null ? null : diferenciaCuadre(saldos[cuenta], real);

  return (
    <details className="cuadre">
      <summary>Comparar con el saldo real</summary>
      <SelectorCuenta
        etiqueta="Cuenta"
        valor={cuenta}
        onCambio={(c) => {
          setCuenta(c);
          setReal(null);
          setClave((k) => k + 1);
        }}
      />
      <CampoMonto
        key={clave}
        etiqueta={`Saldo real en ${NOMBRE_CUENTA[cuenta]}`}
        valor={null}
        onCambio={setReal}
        ayuda='Puedes escribirlo como lo muestra la app de Maxim, por ejemplo "$5333.6".'
      />
      {diferencia !== null &&
        (diferencia === 0 ? (
          <Aviso tono="ok">✅ Cuadra: el saldo calculado es {formatoPesos(saldos[cuenta])}.</Aviso>
        ) : (
          <Aviso tono="error">
            ❌ No cuadra. Calculado: {formatoPesos(saldos[cuenta])}. Real: {formatoPesos(real ?? 0)}
            . {diferencia > 0 ? 'Sobran' : 'Faltan'} {formatoPesos(Math.abs(diferencia))}. Revisa si
            falta importar algo, si hay movimientos por clasificar o si el saldo inicial está bien
            en Ajustes.
            {diferencia > 0 && cuenta !== 'maxim' && (
              <>
                {' '}
                ¿Hiciste viajes en la calle, por fuera de la app? Anótalos en Agregar → Viaje →
                Calle.
              </>
            )}
            {cuenta === 'maxim' && (
              <> Los viajes de calle no cambian el saldo Maxim: van en Efectivo o Banco.</>
            )}
          </Aviso>
        ))}
    </details>
  );
}
