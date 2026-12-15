import { useMemo, useState } from 'react';
import { combustiblePorViaje, resumenPorDia } from '../domain/combustible';
import { resumir } from '../domain/cuentas';
import { formatoPesos } from '../domain/dinero';
import {
  ahoraColombia,
  moverPeriodo,
  nombrePeriodo,
  type Periodo,
  rangoPeriodo,
} from '../domain/fechas';
import { type Categoria, type Movimiento, NOMBRE_CATEGORIA } from '../domain/types';
import { Aviso, Pesos, Segmentado, Tarjeta } from './comunes';

function ListaCategorias({
  valores,
  total,
}: {
  valores: Partial<Record<Categoria, number>>;
  total: number;
}) {
  const filas = (Object.entries(valores) as [Categoria, number][]).sort((a, b) => b[1] - a[1]);
  if (filas.length === 0) return <p className="sub">Nada en este periodo.</p>;
  return (
    <ul className="barras">
      {filas.map(([cat, valor]) => (
        <li key={cat}>
          <div className="item-linea">
            <span>{NOMBRE_CATEGORIA[cat]}</span>
            <span>{formatoPesos(valor)}</span>
          </div>
          <div className="barra" aria-hidden="true">
            <div style={{ width: `${total ? Math.max(2, (valor / total) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Resumen({
  movimientos,
  diasSinTanquear,
}: {
  movimientos: Movimiento[];
  /** Días marcados como "no tanqueé": no se muestran como "Sin anotar". */
  diasSinTanquear: readonly string[];
}) {
  const [periodo, setPeriodo] = useState<Periodo>('dia');
  const [fecha, setFecha] = useState(ahoraColombia());
  const { desde, hasta } = rangoPeriodo(fecha, periodo);
  const r = useMemo(() => resumir(movimientos, desde, hasta), [movimientos, desde, hasta]);
  const porDia = useMemo(
    () => resumenPorDia(movimientos, desde, hasta),
    [movimientos, desde, hasta],
  );
  const combustible = r.egresosPorCategoria.gasolina ?? 0;

  return (
    <>
      <Tarjeta>
        <Segmentado
          etiqueta="Ver por"
          valor={periodo}
          onCambio={setPeriodo}
          opciones={[
            { valor: 'dia', texto: 'Día' },
            { valor: 'semana', texto: 'Semana' },
            { valor: 'mes', texto: 'Mes' },
          ]}
        />
        <div className="navegar">
          <button
            type="button"
            className="mini"
            aria-label="Periodo anterior"
            onClick={() => setFecha(moverPeriodo(fecha, periodo, -1))}
          >
            ‹
          </button>
          <strong>{nombrePeriodo(fecha, periodo)}</strong>
          <button
            type="button"
            className="mini"
            aria-label="Periodo siguiente"
            onClick={() => setFecha(moverPeriodo(fecha, periodo, 1))}
          >
            ›
          </button>
        </div>
        <button type="button" className="enlace centrado" onClick={() => setFecha(ahoraColombia())}>
          Ir a hoy
        </button>
      </Tarjeta>

      <Tarjeta titulo="Ganancia">
        <p className="grande">
          <Pesos valor={r.ganancia} signo />
        </p>
        <dl className="pares">
          <dt>Ingresos</dt>
          <dd>{formatoPesos(r.ingresos)}</dd>
          <dt>Egresos</dt>
          <dd>{formatoPesos(r.egresos)}</dd>
          <dt>Viajes</dt>
          <dd>
            {r.viajes}
            {r.viajesCalculados > 0 && ` (${r.viajesCalculados} con precio calculado)`}
          </dd>
          {r.viajesCalle.cantidad > 0 && (
            <>
              <dt>De calle (fuera de la app)</dt>
              <dd>
                {r.viajesCalle.cantidad} · {formatoPesos(r.viajesCalle.monto)}
              </dd>
            </>
          )}
          <dt>Descontado por Maxim</dt>
          <dd>{formatoPesos(r.descuentosMaxim)}</dd>
        </dl>
        {r.traslados > 0 && (
          <p className="sub">
            Recargas y traslados: {formatoPesos(r.traslados)}. No son ingreso ni gasto, solo cambian
            de cuenta.
          </p>
        )}
        {r.porClasificar.cantidad > 0 && (
          <Aviso tono="alerta">
            {r.porClasificar.cantidad} movimientos por clasificar (
            {formatoPesos(r.porClasificar.neto)}) no están en la ganancia.
          </Aviso>
        )}
      </Tarjeta>

      <Tarjeta titulo="⛽ Combustible">
        <p className="grande">{formatoPesos(combustible)}</p>
        <dl className="pares">
          <dt>Parte de los ingresos</dt>
          <dd>{r.ingresos > 0 ? `${Math.round((combustible / r.ingresos) * 100)} %` : '—'}</dd>
          <dt>Por viaje</dt>
          <dd>{formatoPesos(combustiblePorViaje(combustible, r.viajes))}</dd>
          <dt>Ganancia sin contar combustible</dt>
          <dd>{formatoPesos(r.ganancia + combustible)}</dd>
        </dl>
        {r.viajes > 0 && combustible === 0 && (
          <Aviso tono="alerta">Hay viajes, pero no anotaste combustible en este periodo.</Aviso>
        )}
      </Tarjeta>

      {periodo !== 'dia' && (
        <Tarjeta titulo="Día por día">
          {porDia.length === 0 ? (
            <p className="sub">Nada en este periodo.</p>
          ) : (
            <div className="tabla-dias">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Día</th>
                    <th scope="col">Viajes</th>
                    <th scope="col">Ingresos</th>
                    <th scope="col">Combustible</th>
                    <th scope="col">Ganancia</th>
                  </tr>
                </thead>
                <tbody>
                  {porDia.map((d) => (
                    <tr key={d.dia}>
                      <th scope="row">{`${d.dia.slice(8, 10)}/${d.dia.slice(5, 7)}`}</th>
                      <td>{d.viajes}</td>
                      <td>{formatoPesos(d.ingresos)}</td>
                      <td
                        className={
                          d.viajes > 0 && d.combustible === 0 && !diasSinTanquear.includes(d.dia)
                            ? 'falta'
                            : ''
                        }
                      >
                        {d.viajes > 0 && d.combustible === 0 && !diasSinTanquear.includes(d.dia)
                          ? 'Sin anotar'
                          : formatoPesos(d.combustible)}
                      </td>
                      <td>
                        <Pesos valor={d.ganancia} signo />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Tarjeta>
      )}

      <Tarjeta titulo="Ingresos">
        <ListaCategorias valores={r.ingresosPorCategoria} total={r.ingresos} />
      </Tarjeta>
      <Tarjeta titulo="Egresos por categoría">
        <ListaCategorias valores={r.egresosPorCategoria} total={r.egresos} />
      </Tarjeta>
    </>
  );
}
