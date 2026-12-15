import { useEffect, useState } from 'react';
import { db, nuevoId } from '../db';
import {
  avisosDeCapturas,
  leerTextoCaptura,
  type PedidoLeido,
  planificarCapturas,
  viajesDeCapturas,
} from '../domain/capturas';
import { formatoPesos, leerMonto, montoParaEditar } from '../domain/dinero';
import { formatoFecha } from '../domain/fechas';
import {
  type Ajustes,
  type Centavos,
  CUENTAS,
  type Cuenta,
  type Movimiento,
  NOMBRE_CUENTA,
} from '../domain/types';
import { Aviso, Tarjeta } from './comunes';

interface FilaPedido {
  uid: string;
  pedido: PedidoLeido;
  incluir: boolean;
  precio: Centavos;
  cuenta: Cuenta;
}

interface Revision {
  filas: FilaPedido[];
  yaRegistrados: number;
  repetidos: number;
  omitidas: string[];
}

/** Leer capturas de "Mis pedidos" de la app de Maxim con OCR, revisar y guardar. */
export function Capturas({
  ajustes,
  movimientos,
  alRevisar,
}: {
  ajustes: Ajustes;
  movimientos: Movimiento[];
  /** Avisa cuando empieza o termina la revisión, para dejar la pantalla solo con ella. */
  alRevisar: (revisando: boolean) => void;
}) {
  const [avance, setAvance] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Detalle técnico del error, para que la persona lo pueda enviar si algo falla. */
  const [detalle, setDetalle] = useState<string | null>(null);
  const [resultado, setResultado] = useState<string | null>(null);
  const [revision, setRevision] = useState<Revision | null>(null);
  const [guardando, setGuardando] = useState(false);
  const revisando = revision !== null;

  useEffect(() => {
    alRevisar(revisando);
    window.scrollTo(0, 0);
  }, [revisando, alRevisar]);

  async function leer(imagenes: File[]) {
    setError(null);
    setDetalle(null);
    setResultado(null);
    try {
      const { leerTextoCapturas } = await import('./ocr');
      const textos = await leerTextoCapturas(imagenes, setAvance);
      // Del texto solo se sacan fecha y precio; el resto (direcciones) se descarta aquí mismo.
      const lecturas = textos.map(leerTextoCaptura);
      const tarjetas = lecturas.flatMap((l) => l.tarjetas);
      const omitidas = avisosDeCapturas(lecturas);
      if (tarjetas.length === 0 && omitidas.length === 0) {
        setError(
          'No se encontraron pedidos. Usa capturas de «Mis pedidos» de la app de Maxim, donde se vea el precio y «Pedido cumplido / fecha».',
        );
        return;
      }
      const plan = planificarCapturas(tarjetas, movimientos, ajustes);
      setRevision({
        filas: plan
          .filter((p) => p.accion.tipo === 'confirmar' || p.accion.tipo === 'nuevo')
          .map((pedido, i) => ({
            uid: `pedido-${i}`,
            pedido,
            incluir: true,
            precio: pedido.precio,
            cuenta: pedido.accion.tipo === 'confirmar' ? pedido.accion.viaje.cuenta : 'efectivo',
          })),
        yaRegistrados: plan.filter((p) => p.accion.tipo === 'ya_registrado').length,
        repetidos: plan.filter((p) => p.accion.tipo === 'repetido').length,
        omitidas,
      });
    } catch (e) {
      setError(
        'No se pudieron leer las capturas. Si es la primera vez, abre la app con internet para que descargue el lector. Si el celular tiene poca batería o el ahorro de batería activado, desactívalo y vuelve a intentar.',
      );
      setDetalle(e instanceof Error ? e.message : String(e));
    } finally {
      setAvance(null);
    }
  }

  function cambiar(uid: string, cambio: Partial<FilaPedido>) {
    setRevision((r) =>
      r ? { ...r, filas: r.filas.map((f) => (f.uid === uid ? { ...f, ...cambio } : f)) } : r,
    );
  }

  async function guardar() {
    if (!revision) return;
    setGuardando(true);
    try {
      const elegidos = revision.filas.filter((f) => f.incluir);
      const viajes = viajesDeCapturas(elegidos, nuevoId, new Date().toISOString());
      await db.movimientos.bulkPut(viajes);
      const confirmados = elegidos.filter((f) => f.pedido.accion.tipo === 'confirmar').length;
      setResultado(
        `Listo: ${confirmados} viajes confirmados con su precio real y ${viajes.length - confirmados} viajes nuevos.`,
      );
      setRevision(null);
    } finally {
      setGuardando(false);
    }
  }

  if (!revision) {
    return (
      <Tarjeta titulo="Leer capturas de pedidos">
        {resultado && <Aviso tono="ok">{resultado}</Aviso>}
        <p>
          En la app de Maxim abre <b>Mis pedidos</b> y toma capturas de pantalla. Aquí se lee el
          precio y la hora de cada viaje para confirmar los precios «Calculados».
        </p>
        <p className="sub">
          Se lee dentro de tu celular. Solo se guardan la fecha y el precio: las direcciones y la
          imagen no se guardan. Los viajes que ya leíste antes no se vuelven a contar.
        </p>
        {error && (
          <Aviso tono="error">
            {error}
            {detalle && <small className="detalle-tecnico">Detalle técnico: {detalle}</small>}
          </Aviso>
        )}
        {avance ? (
          <Aviso>{avance}</Aviso>
        ) : (
          <label className="boton">
            Elegir capturas
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const imagenes = [...(e.target.files ?? [])];
                e.target.value = '';
                if (imagenes.length) void leer(imagenes);
              }}
            />
          </label>
        )}
      </Tarjeta>
    );
  }

  const aGuardar = revision.filas.filter((f) => f.incluir).length;
  return (
    <>
      <Tarjeta titulo="Revisa los viajes de las capturas">
        <p>
          Viajes para guardar: <b>{revision.filas.length}</b>
          {revision.yaRegistrados > 0 && (
            <> · Ya leídos o anotados antes: {revision.yaRegistrados} (no se repiten)</>
          )}
          {revision.repetidos > 0 && <> · Repetidos en estas capturas: {revision.repetidos}</>}.
        </p>
        {revision.omitidas.map((o) => (
          <Aviso key={o} tono="alerta">
            {o}
          </Aviso>
        ))}
        <div className="acciones">
          <button type="button" className="boton" onClick={() => setRevision(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="boton principal"
            disabled={guardando || aGuardar === 0}
            onClick={guardar}
          >
            Guardar {aGuardar} viajes
          </button>
        </div>
      </Tarjeta>
      <ul className="lista revision">
        {revision.filas.map((f) => (
          <FilaCaptura key={f.uid} f={f} onCambiar={(c) => cambiar(f.uid, c)} />
        ))}
      </ul>
    </>
  );
}

function FilaCaptura({
  f,
  onCambiar,
}: {
  f: FilaPedido;
  onCambiar: (cambio: Partial<FilaPedido>) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(montoParaEditar(f.precio));
  const { accion } = f.pedido;
  const calculado = accion.tipo === 'confirmar' ? accion.viaje.monto : null;

  return (
    <li className={`item ${f.incluir ? '' : 'apagado'}`}>
      <div className="item-linea">
        <span>{formatoFecha(f.pedido.fecha)}</span>
        <b>{formatoPesos(f.precio)}</b>
      </div>
      <div className="item-sub">
        {accion.tipo === 'confirmar'
          ? 'Confirma el viaje «Calculado» de la importación.'
          : 'Viaje nuevo de la App Maxim. Se unirá con la comisión cuando importes.'}
      </div>
      {calculado !== null && calculado !== f.precio && (
        <div className="item-aviso">
          ⚠️ El precio calculado era {formatoPesos(calculado)}; se usará el de la captura.
        </div>
      )}
      <div className="item-controles">
        <select
          aria-label="Cómo te pagaron"
          value={f.cuenta}
          onChange={(e) => onCambiar({ cuenta: e.target.value as Cuenta })}
        >
          {CUENTAS.map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CUENTA[c]}
            </option>
          ))}
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={f.incluir}
            onChange={(e) => onCambiar({ incluir: e.target.checked })}
          />
          Guardar
        </label>
        <button type="button" className="mini" onClick={() => setEditando(!editando)}>
          {editando ? 'Listo' : 'Corregir'}
        </button>
      </div>
      {editando && (
        <label className="campo">
          <span>Precio</span>
          <input
            inputMode="decimal"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              const valor = leerMonto(e.target.value);
              if (valor !== null && valor > 0) onCambiar({ precio: valor });
            }}
          />
        </label>
      )}
    </li>
  );
}
