import { useMemo, useState } from 'react';
import { eliminarMovimiento, guardarMovimiento } from '../db';
import { formatoPesos } from '../domain/dinero';
import { esFechaHora, formatoFecha } from '../domain/fechas';
import { cambiarCategoria, categoriasPermitidas } from '../domain/importar';
import {
  CATEGORIAS_EGRESO,
  CATEGORIAS_INGRESO,
  type Categoria,
  CUENTAS,
  type Cuenta,
  claseDe,
  type Movimiento,
  NOMBRE_CATEGORIA,
  NOMBRE_CUENTA,
} from '../domain/types';
import {
  AVISO_PRIVACIDAD,
  Aviso,
  CampoFecha,
  CampoMonto,
  Pesos,
  Segmentado,
  SelectorCuenta,
  Tarjeta,
  valorVisible,
} from './comunes';
import { exportarExcel } from './excel';

export interface FiltroMovimientos {
  desde: string;
  hasta: string;
  cuenta: Cuenta | '';
  categoria: Categoria | '';
  soloCalculados: boolean;
}

export const FILTRO_VACIO: FiltroMovimientos = {
  desde: '',
  hasta: '',
  cuenta: '',
  categoria: '',
  soloCalculados: false,
};

const TODAS_CATEGORIAS = Object.keys(NOMBRE_CATEGORIA) as Categoria[];
const POR_PAGINA = 100;

export function filtrar(movs: readonly Movimiento[], f: FiltroMovimientos): Movimiento[] {
  return movs.filter(
    (m) =>
      (!f.desde || m.fecha.slice(0, 10) >= f.desde) &&
      (!f.hasta || m.fecha.slice(0, 10) <= f.hasta) &&
      (!f.cuenta || m.cuenta === f.cuenta || m.cuentaDestino === f.cuenta) &&
      (!f.categoria || m.categoria === f.categoria) &&
      (!f.soloCalculados || m.estadoViaje === 'calculado'),
  );
}

export function Movimientos({
  movimientos,
  filtro,
  setFiltro,
}: {
  movimientos: Movimiento[];
  filtro: FiltroMovimientos;
  setFiltro: (f: FiltroMovimientos) => void;
}) {
  const [cuantos, setCuantos] = useState(POR_PAGINA);
  const [abierto, setAbierto] = useState<Movimiento | null>(null);
  const [exportando, setExportando] = useState(false);
  const lista = useMemo(() => filtrar(movimientos, filtro), [movimientos, filtro]);
  const hayFiltro = JSON.stringify(filtro) !== JSON.stringify(FILTRO_VACIO);

  return (
    <>
      <Tarjeta titulo="Filtros">
        <div className="rejilla">
          <label className="campo">
            <span>Desde</span>
            <input
              type="date"
              value={filtro.desde}
              onChange={(e) => setFiltro({ ...filtro, desde: e.target.value })}
            />
          </label>
          <label className="campo">
            <span>Hasta</span>
            <input
              type="date"
              value={filtro.hasta}
              onChange={(e) => setFiltro({ ...filtro, hasta: e.target.value })}
            />
          </label>
          <label className="campo">
            <span>Cuenta</span>
            <select
              value={filtro.cuenta}
              onChange={(e) => setFiltro({ ...filtro, cuenta: e.target.value as Cuenta | '' })}
            >
              <option value="">Todas</option>
              {CUENTAS.map((c) => (
                <option key={c} value={c}>
                  {NOMBRE_CUENTA[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Categoría</span>
            <select
              value={filtro.categoria}
              onChange={(e) =>
                setFiltro({ ...filtro, categoria: e.target.value as Categoria | '' })
              }
            >
              <option value="">Todas</option>
              {TODAS_CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {NOMBRE_CATEGORIA[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={filtro.soloCalculados}
            onChange={(e) => setFiltro({ ...filtro, soloCalculados: e.target.checked })}
          />
          Solo viajes con precio calculado
        </label>
        <div className="acciones">
          {hayFiltro && (
            <button type="button" className="boton" onClick={() => setFiltro(FILTRO_VACIO)}>
              Quitar filtros
            </button>
          )}
          <button
            type="button"
            className="boton"
            disabled={exportando || lista.length === 0}
            onClick={async () => {
              setExportando(true);
              try {
                await exportarExcel(lista);
              } finally {
                setExportando(false);
              }
            }}
          >
            Exportar {lista.length} a Excel
          </button>
        </div>
      </Tarjeta>

      {lista.length === 0 ? (
        <p className="sub centrado">
          No hay movimientos{hayFiltro ? ' con estos filtros' : ' todavía'}.
        </p>
      ) : (
        <ul className="lista">
          {lista.slice(0, cuantos).map((m) => (
            <li key={m.id}>
              <button type="button" className="item tocable" onClick={() => setAbierto(m)}>
                <div className="item-linea">
                  <span>{NOMBRE_CATEGORIA[m.categoria]}</span>
                  {claseDe(m.categoria) === 'traslado' ? (
                    <span className="pesos">↔ {formatoPesos(m.monto)}</span>
                  ) : (
                    <Pesos valor={valorVisible(m)} signo />
                  )}
                </div>
                <div className="item-sub">
                  {formatoFecha(m.fecha)} · {NOMBRE_CUENTA[m.cuenta]}
                  {m.cuentaDestino && ` → ${NOMBRE_CUENTA[m.cuentaDestino]}`}
                  {m.estadoViaje === 'calculado' && <span className="etiqueta">Calculado</span>}
                  {m.deCalle && <span className="etiqueta">Calle</span>}
                  {m.cancelado && <span className="etiqueta alerta">Cancelado</span>}
                  {m.categoria === 'por_clasificar' && (
                    <span className="etiqueta alerta">Por clasificar</span>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {lista.length > cuantos && (
        <button
          type="button"
          className="boton ancho"
          onClick={() => setCuantos(cuantos + POR_PAGINA)}
        >
          Mostrar más ({lista.length - cuantos} restantes)
        </button>
      )}

      {abierto && (
        <EditarMovimiento
          key={abierto.id}
          mov={abierto}
          relacionados={movimientos.filter((x) => x.viajeId === abierto.id)}
          cerrar={() => setAbierto(null)}
        />
      )}
    </>
  );
}

function opcionesCategoria(m: Movimiento): Categoria[] {
  if (m.origen === 'importado') return categoriasPermitidas(m.importeOriginal ?? -m.monto);
  if (m.categoria === 'viaje') return ['viaje'];
  const clase = claseDe(m.categoria);
  if (clase === 'ingreso') return [...CATEGORIAS_INGRESO];
  if (clase === 'egreso') return [...CATEGORIAS_EGRESO];
  return [m.categoria];
}

function EditarMovimiento({
  mov,
  relacionados,
  cerrar,
}: {
  mov: Movimiento;
  relacionados: Movimiento[];
  cerrar: () => void;
}) {
  const [m, setM] = useState<Movimiento>(mov);
  const [error, setError] = useState<string | null>(null);
  const esViaje = m.categoria === 'viaje';
  const importado = m.origen === 'importado';
  // Solo los egresos (comisión, IVA, cargo fijo, cashback…) bajan el neto del viaje.
  // Los traslados (pago sin efectivo, abono de deuda del cliente) solo mueven plata de cuenta.
  const descuentos = relacionados
    .filter((r) => claseDe(r.categoria) === 'egreso')
    .reduce((s, r) => s + r.monto, 0);

  async function guardar(cambios: Partial<Movimiento> = {}) {
    const final = { ...m, ...cambios };
    if (final.monto <= 0 && !final.cancelado) return setError('El valor debe ser mayor que cero.');
    if (!esFechaHora(final.fecha)) return setError('Revisa la fecha.');
    await guardarMovimiento(final);
    cerrar();
  }

  async function borrar() {
    const texto = importado
      ? 'Este movimiento vino de Maxim. Si lo borras, el saldo calculado dejará de cuadrar. ¿Borrarlo de todas formas?'
      : '¿Borrar este movimiento?';
    if (window.confirm(texto)) {
      await eliminarMovimiento(m.id);
      cerrar();
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="titulo-editar">
      <div className="modal-caja">
        <h2 id="titulo-editar">{NOMBRE_CATEGORIA[m.categoria]}</h2>
        <p className="sub">
          {m.origen === 'importado'
            ? `Importado de Maxim: "${m.tipoMaxim}" ${formatoPesos(m.importeOriginal ?? 0)}`
            : null}
          {m.origen === 'calculado' ? 'Viaje deducido de la comisión de Maxim.' : null}
          {m.origen === 'manual'
            ? m.deCalle
              ? 'Viaje de calle, por fuera de la app. Registrado a mano.'
              : 'Registrado a mano.'
            : null}
          {m.comentarioMaxim ? ` · ${m.comentarioMaxim}` : null}
        </p>

        {esViaje && (
          <>
            {m.cancelado ? (
              <>
                <Aviso tono="alerta">
                  Viaje cancelado: no te pagaron. No cuenta como ingreso ni para la chaqueta. Los
                  descuentos que Maxim cobró siguen como gastos.
                </Aviso>
                <button
                  type="button"
                  className="boton"
                  onClick={async () => {
                    const { cancelado: _c, precioAntesDeCancelar: precio, ...resto } = m;
                    await guardarMovimiento({ ...resto, monto: precio ?? resto.monto });
                    cerrar();
                  }}
                >
                  Quitar «cancelado»
                </button>
              </>
            ) : (
              <button
                type="button"
                className="boton peligro"
                onClick={() =>
                  guardar({ cancelado: true, precioAntesDeCancelar: m.monto, monto: 0 })
                }
              >
                Viaje cancelado: no me pagaron
              </button>
            )}
            {!m.cancelado && m.origen === 'manual' && relacionados.length === 0 && (
              <Segmentado
                etiqueta="¿De dónde salió el viaje?"
                valor={m.deCalle ? 'calle' : 'app'}
                onCambio={(v) => {
                  const { deCalle: _d, ...resto } = m;
                  setM(v === 'calle' ? { ...resto, deCalle: true } : resto);
                }}
                opciones={[
                  { valor: 'app', texto: 'App Maxim' },
                  { valor: 'calle', texto: 'Calle' },
                ]}
              />
            )}
            {m.estadoViaje === 'calculado' && !m.cancelado && (
              <Aviso tono="alerta">
                Precio «Calculado» con la comisión. Revísalo y confírmalo. Se supuso pago en
                efectivo.
              </Aviso>
            )}
            {!m.cancelado && (
              <>
                <CampoMonto
                  etiqueta="Precio del viaje"
                  valor={m.monto}
                  onCambio={(v) => v !== null && setM({ ...m, monto: v })}
                />
                <SelectorCuenta
                  etiqueta="¿Cómo te pagaron?"
                  valor={m.cuenta}
                  onCambio={(c) => setM({ ...m, cuenta: c })}
                />
              </>
            )}
            {relacionados.length > 0 && (
              <dl className="pares">
                {relacionados.map((r) => (
                  <div key={r.id} className="par">
                    <dt>{NOMBRE_CATEGORIA[r.categoria]}</dt>
                    <dd>
                      {claseDe(r.categoria) === 'egreso' ? '-' : '↔ '}
                      {formatoPesos(r.monto)}
                    </dd>
                  </div>
                ))}
                <div className="par total">
                  <dt>Te queda (neto)</dt>
                  <dd>{formatoPesos(m.monto - descuentos)}</dd>
                </div>
              </dl>
            )}
          </>
        )}

        {!esViaje && (
          <label className="campo">
            <span>Categoría</span>
            <select
              value={m.categoria}
              onChange={(e) => setM(cambiarCategoria(m, e.target.value as Categoria))}
            >
              {opcionesCategoria(m).map((c) => (
                <option key={c} value={c}>
                  {NOMBRE_CATEGORIA[c]}
                </option>
              ))}
            </select>
          </label>
        )}

        {!importado && !esViaje && (
          <>
            <CampoMonto
              etiqueta="Valor"
              valor={m.monto}
              onCambio={(v) => v !== null && setM({ ...m, monto: v })}
            />
            <SelectorCuenta
              etiqueta={claseDe(m.categoria) === 'traslado' ? 'Sale de' : 'Cuenta'}
              valor={m.cuenta}
              onCambio={(c) => setM({ ...m, cuenta: c })}
            />
            {m.cuentaDestino && (
              <SelectorCuenta
                etiqueta="Entra a"
                valor={m.cuentaDestino}
                onCambio={(c) => setM({ ...m, cuentaDestino: c })}
              />
            )}
          </>
        )}
        {!importado && (
          <CampoFecha
            etiqueta="Fecha y hora"
            valor={m.fecha}
            onCambio={(f) => setM({ ...m, fecha: f })}
          />
        )}
        {importado && (
          <p className="sub">
            Fecha: {formatoFecha(m.fecha)} · Cuenta: {NOMBRE_CUENTA[m.cuenta]}
          </p>
        )}

        <label className="campo">
          <span>Nota</span>
          <input
            value={m.nota ?? ''}
            maxLength={120}
            onChange={(e) => setM({ ...m, nota: e.target.value })}
          />
          <small>{AVISO_PRIVACIDAD}</small>
        </label>

        {error && <Aviso tono="error">{error}</Aviso>}
        <div className="acciones">
          <button type="button" className="boton peligro" onClick={borrar}>
            Borrar
          </button>
          <button type="button" className="boton" onClick={cerrar}>
            Cancelar
          </button>
          {esViaje && m.estadoViaje === 'calculado' ? (
            <button
              type="button"
              className="boton principal"
              onClick={() => guardar({ estadoViaje: 'confirmado' })}
            >
              Confirmar
            </button>
          ) : (
            <button type="button" className="boton principal" onClick={() => guardar()}>
              Guardar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
