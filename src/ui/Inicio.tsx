import { useMemo, useState } from 'react';
import { descuentosEstimados, estadoChaqueta } from '../domain/chaqueta';
import { calcularSaldos, diferenciaCuadre, resumir } from '../domain/cuentas';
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
  const registrados = useMemo(() => calcularSaldos(movimientos, ajustes), [movimientos, ajustes]);
  // Lo que Maxim ya descontó (o descontará) por viajes que aún no están en lo importado.
  const porDescontar = useMemo(() => {
    const todo = descuentosEstimados(movimientos, ajustes);
    // El abono de la chaqueta de hoy se cobra a las 19:33: antes de esa hora no ha salido del saldo.
    const chaquetaHoy =
      ahora.slice(11, 16) < '19:33'
        ? descuentosEstimados(movimientos, ajustes, hoy.desde, hoy.hasta).chaqueta
        : 0;
    return {
      ...todo,
      chaqueta: todo.chaqueta - chaquetaHoy,
      total: todo.total - chaquetaHoy,
      chaquetaMasTarde: chaquetaHoy,
    };
  }, [movimientos, ajustes, ahora, hoy.desde, hoy.hasta]);
  const saldos = { ...registrados, maxim: registrados.maxim - porDescontar.total };
  const estimadoHoy = useMemo(
    () => descuentosEstimados(movimientos, ajustes, hoy.desde, hoy.hasta).total,
    [movimientos, ajustes, hoy.desde, hoy.hasta],
  );
  const chaqueta = useMemo(() => estadoChaqueta(movimientos, ajustes), [movimientos, ajustes]);
  const porClasificar = movimientos.filter((m) => m.categoria === 'por_clasificar').length;
  const calculados = movimientos.filter((m) => m.estadoViaje === 'calculado').length;

  return (
    <>
      <RecordatorioImportar irA={() => irA('importar')} ahora={ahora} />

      <Tarjeta titulo="Hoy">
        <p className="grande">
          <Pesos valor={resumenHoy.ganancia - estimadoHoy} signo />
        </p>
        <p className="sub">Ganancia de hoy (ingresos menos gastos)</p>
        <dl className="pares">
          <dt>Ingresos</dt>
          <dd>{formatoPesos(resumenHoy.ingresos)}</dd>
          <dt>Gastos y descuentos</dt>
          <dd>{formatoPesos(resumenHoy.egresos + estimadoHoy)}</dd>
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
        {porDescontar.total > 0 && (
          <p className="sub">
            El Saldo Maxim ya resta {formatoPesos(porDescontar.total)} que Maxim descuenta por{' '}
            {porDescontar.viajes === 0
              ? 'días'
              : porDescontar.viajes === 1
                ? '1 viaje'
                : `${porDescontar.viajes} viajes`}{' '}
            que aún no importas (comisión, IVA, cargo fijo
            {porDescontar.chaqueta > 0 ? ' y abono de la chaqueta' : ''}). Es un cálculo: al
            importar la tabla de Maxim se cambia por lo real. Sin eso serían{' '}
            {formatoPesos(registrados.maxim)}.
          </p>
        )}
        {porDescontar.chaquetaMasTarde > 0 && (
          <p className="sub">
            🦺 A las 19:33 Maxim descontará unos {formatoPesos(porDescontar.chaquetaMasTarde)} de la
            chaqueta (el {`${ajustes.chaqueta.abonoBp / 100}`.replace('.', ',')} % de los viajes de
            hoy). El Saldo Maxim lo restará a esa hora, como Maxim; la deuda de la chaqueta y la
            ganancia de hoy ya lo cuentan.
          </p>
        )}
        <Cuadre saldos={saldos} />
      </Tarjeta>

      <TarjetaChaqueta chaqueta={chaqueta} ajustes={ajustes} />
    </>
  );
}

function TarjetaChaqueta({
  chaqueta,
  ajustes,
}: {
  chaqueta: ReturnType<typeof estadoChaqueta>;
  ajustes: Ajustes;
}) {
  if (!chaqueta.tiene) {
    return (
      <Tarjeta titulo="Chaqueta">
        <p className="sub">
          Sin chaqueta Maxim cobra más comisión (20 % en vez de 12 %). Si ya la tienes, márcalo en
          Ajustes.
        </p>
      </Tarjeta>
    );
  }
  const abono = `${ajustes.chaqueta.abonoBp / 100}`.replace('.', ',');
  return (
    <Tarjeta titulo="Deuda de la chaqueta">
      <p className="grande">
        <Pesos valor={-chaqueta.pendienteEstimado} signo />
      </p>
      <p className="sub">
        Lo que debes en este momento. Baja con cada viaje por la app: el {abono} % de cada viaje va
        a la chaqueta.
      </p>
      <dl className="pares">
        <dt>Deuda inicial ({formatoFecha(ajustes.deudaChaqueta.fecha, false)})</dt>
        <dd>{formatoPesos(ajustes.deudaChaqueta.monto)}</dd>
        <dt>Ya descontado por Maxim</dt>
        <dd>{formatoPesos(chaqueta.abonado)}</dd>
        {chaqueta.porCobrar > 0 && (
          <>
            <dt>De viajes que Maxim aún no descuenta</dt>
            <dd>{formatoPesos(chaqueta.porCobrar)}</dd>
            <dt>Según lo ya descontado</dt>
            <dd>{formatoPesos(-chaqueta.pendiente)}</dd>
          </>
        )}
      </dl>
      {chaqueta.pendienteEstimado === 0 ? (
        <p className="sub">¡Chaqueta paga! Maxim ya no debe cobrar el abono.</p>
      ) : (
        chaqueta.diasParaTerminar !== null && (
          <p className="sub">
            Abonas en promedio {formatoPesos(chaqueta.promedioDiario)} por día trabajado: te faltan
            unos {chaqueta.diasParaTerminar} días de trabajo para terminar de pagarla.
          </p>
        )
      )}
      {chaqueta.diferencias.length > 0 && (
        <Aviso tono="alerta">
          <p>Días en que Maxim cobró distinto del {abono} % de los viajes:</p>
          <ul>
            {chaqueta.diferencias.map((d) => (
              <li key={d.dia}>
                {formatoFecha(d.dia, false)}: cobró {formatoPesos(d.cobrado ?? 0)}, se esperaba{' '}
                {formatoPesos(d.esperado)}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
    </Tarjeta>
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
