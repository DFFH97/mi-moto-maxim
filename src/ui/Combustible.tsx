import { useState } from 'react';
import { guardarAjustes, guardarMovimiento, nuevoId } from '../db';
import { combustibleDelDia, diasSinCombustible } from '../domain/combustible';
import { formatoPesos } from '../domain/dinero';
import { ahoraColombia, dia, formatoFecha, sumarMinutos } from '../domain/fechas';
import type { Ajustes, Cuenta, Movimiento } from '../domain/types';
import { Aviso, CampoMonto, SelectorCuenta, Tarjeta } from './comunes';

/** Se recuerdan los "no tanqueé" de los últimos 60 días; los más viejos ya no hacen falta. */
function marcarSinTanquear(ajustes: Ajustes, d: string, ahora: string): Promise<void> {
  const limite = dia(sumarMinutos(ahora, -60 * 24 * 60));
  const dias = [...new Set([...ajustes.diasSinTanquear, d])].filter((x) => x >= limite);
  return guardarAjustes({ ...ajustes, diasSinTanquear: dias });
}

function desmarcar(ajustes: Ajustes, d: string): Promise<void> {
  return guardarAjustes({
    ...ajustes,
    diasSinTanquear: ajustes.diasSinTanquear.filter((x) => x !== d),
  });
}

async function guardarGasolina(monto: number, fecha: string, cuenta: Cuenta): Promise<void> {
  await guardarMovimiento({
    id: nuevoId(),
    fecha,
    monto,
    categoria: 'gasolina',
    cuenta,
    origen: 'manual',
    creadoEn: new Date().toISOString(),
  });
}

/** Formulario corto: valor + con qué pagó + Guardar (+ "No tanqueé"). */
function FormularioCombustible({
  pregunta,
  onGuardar,
  onSinTanquear,
}: {
  pregunta: string;
  onGuardar: (monto: number, cuenta: Cuenta) => Promise<void>;
  onSinTanquear?: () => Promise<void>;
}) {
  const [monto, setMonto] = useState<number | null>(null);
  const [cuenta, setCuenta] = useState<Cuenta>('efectivo');
  const [clave, setClave] = useState(0);
  const [error, setError] = useState(false);

  return (
    <div className="formulario-corto">
      <CampoMonto key={clave} etiqueta={pregunta} valor={null} onCambio={setMonto} />
      <SelectorCuenta etiqueta="¿Con qué pagaste?" valor={cuenta} onCambio={setCuenta} />
      {error && <Aviso tono="error">Escribe un valor mayor que cero.</Aviso>}
      <div className="acciones">
        {onSinTanquear && (
          <button type="button" className="boton" onClick={onSinTanquear}>
            No tanqueé
          </button>
        )}
        <button
          type="button"
          className="boton principal"
          onClick={async () => {
            if (monto === null || monto <= 0) return setError(true);
            setError(false);
            await onGuardar(monto, cuenta);
            setMonto(null);
            setClave((k) => k + 1);
          }}
        >
          Guardar combustible
        </button>
      </div>
    </div>
  );
}

/** Pide el combustible de hoy y el de días recientes con viajes en los que no se anotó. */
export function PreguntaCombustible({
  movimientos,
  ajustes,
}: {
  movimientos: Movimiento[];
  ajustes: Ajustes;
}) {
  const ahora = ahoraColombia();
  const hoy = dia(ahora);
  const totalHoy = combustibleDelDia(movimientos, hoy);
  const hoySinTanquear = ajustes.diasSinTanquear.includes(hoy);
  const pendientes = diasSinCombustible(movimientos, ahora, ajustes.diasSinTanquear);

  return (
    <>
      {pendientes.map((p) => (
        <Tarjeta key={p.dia} titulo={`⛽ Combustible del ${formatoFecha(`${p.dia}T00:00`, false)}`}>
          <p className="sub">
            Ese día hiciste {p.viajes} viaje{p.viajes === 1 ? '' : 's'} y no anotaste combustible.
          </p>
          <FormularioCombustible
            pregunta="¿Cuánto gastaste ese día?"
            onGuardar={(monto, cuenta) => guardarGasolina(monto, `${p.dia}T12:00`, cuenta)}
            onSinTanquear={() => marcarSinTanquear(ajustes, p.dia, ahora)}
          />
        </Tarjeta>
      ))}

      <Tarjeta titulo="⛽ Combustible de hoy">
        {totalHoy > 0 && (
          <p>
            Hoy llevas <b>{formatoPesos(totalHoy)}</b> en combustible.
          </p>
        )}
        {hoySinTanquear && totalHoy === 0 ? (
          <div className="item-linea">
            <span className="sub">Marcaste que hoy no tanqueaste.</span>
            <button type="button" className="mini" onClick={() => desmarcar(ajustes, hoy)}>
              Deshacer
            </button>
          </div>
        ) : totalHoy > 0 ? (
          <details className="cuadre">
            <summary>¿Volviste a tanquear? Agrégalo</summary>
            <FormularioCombustible
              pregunta="Valor de esta tanqueada"
              onGuardar={(monto, cuenta) => guardarGasolina(monto, ahoraColombia(), cuenta)}
            />
          </details>
        ) : (
          <FormularioCombustible
            pregunta="¿Cuánto gastaste hoy?"
            onGuardar={(monto, cuenta) => guardarGasolina(monto, ahoraColombia(), cuenta)}
            onSinTanquear={() => marcarSinTanquear(ajustes, hoy, ahora)}
          />
        )}
      </Tarjeta>
    </>
  );
}
