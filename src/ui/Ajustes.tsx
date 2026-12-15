import { useState } from 'react';
import { datosParaRespaldo, guardarAjustes, restaurarRespaldo } from '../db';
import { formatoPesos, leerMonto } from '../domain/dinero';
import { ahoraColombia, esFechaHora, formatoFecha } from '../domain/fechas';
import { crearRespaldo, leerRespaldo } from '../domain/respaldo';
import {
  type Ajustes,
  CUENTAS,
  type Movimiento,
  NOMBRE_CUENTA,
  type Tarifa,
} from '../domain/types';
import { Aviso, CampoFecha, CampoMonto, Segmentado, Tarjeta } from './comunes';
import { descargar } from './datos';
import { exportarExcel } from './excel';

export function PantallaAjustes({
  ajustes,
  movimientos,
}: {
  ajustes: Ajustes;
  movimientos: Movimiento[];
}) {
  const [borrador, setBorrador] = useState<Ajustes>(ajustes);
  // Identificadores fijos para cada tarifa en pantalla (no se guardan).
  const [clavesTarifas, setClavesTarifas] = useState<number[]>(() =>
    ajustes.tarifas.map((_, i) => i),
  );
  const [mensaje, setMensaje] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const cambiado = JSON.stringify(borrador) !== JSON.stringify(ajustes);

  async function guardar() {
    const fechas = [
      ...borrador.tarifas.map((t) => t.desde),
      ...CUENTAS.map((c) => borrador.saldosIniciales[c].fecha),
      borrador.deudaChaqueta.fecha,
      borrador.chaqueta.desde,
    ];
    if (!fechas.every(esFechaHora)) {
      setMensaje({ tono: 'error', texto: 'Hay una fecha incompleta. Revisa fecha y hora.' });
      return;
    }
    const porcentajes = [
      ...borrador.tarifas.flatMap((t) => [t.porcentajeBp, t.porcentajeSinChaquetaBp ?? 2000]),
      borrador.chaqueta.abonoBp,
    ];
    if (porcentajes.some((bp) => bp <= 0 || bp >= 10000)) {
      setMensaje({ tono: 'error', texto: 'El porcentaje debe estar entre 0 y 100.' });
      return;
    }
    await guardarAjustes(borrador);
    setMensaje({ tono: 'ok', texto: 'Ajustes guardados.' });
  }

  return (
    <>
      <Tarjeta titulo="Saldos iniciales">
        <p className="sub">
          Cuánto tenías en cada cuenta en una fecha. Los movimientos desde esa fecha se suman o
          restan.
        </p>
        {CUENTAS.map((c) => (
          <fieldset key={c} className="grupo">
            <legend>{NOMBRE_CUENTA[c]}</legend>
            <CampoMonto
              etiqueta="Saldo"
              valor={borrador.saldosIniciales[c].monto}
              onCambio={(v) =>
                v !== null &&
                setBorrador({
                  ...borrador,
                  saldosIniciales: {
                    ...borrador.saldosIniciales,
                    [c]: { ...borrador.saldosIniciales[c], monto: v },
                  },
                })
              }
            />
            <CampoFecha
              etiqueta="Desde"
              valor={borrador.saldosIniciales[c].fecha}
              onCambio={(f) =>
                setBorrador({
                  ...borrador,
                  saldosIniciales: {
                    ...borrador.saldosIniciales,
                    [c]: { ...borrador.saldosIniciales[c], fecha: f },
                  },
                })
              }
            />
          </fieldset>
        ))}
      </Tarjeta>

      <Tarjeta titulo="Comisión y cargo fijo de Maxim">
        <p className="sub">
          Si Maxim cambia el porcentaje o el cargo fijo, agrega una tarifa nueva con la fecha desde
          la que aplica. Los viajes anteriores conservan la tarifa vieja.
        </p>
        {borrador.tarifas.map((t, i) => (
          <EditorTarifa
            key={clavesTarifas[i]}
            tarifa={t}
            puedeBorrar={borrador.tarifas.length > 1}
            onCambio={(nueva) =>
              setBorrador({
                ...borrador,
                tarifas: borrador.tarifas.map((x, j) => (j === i ? nueva : x)),
              })
            }
            onBorrar={() => {
              setBorrador({ ...borrador, tarifas: borrador.tarifas.filter((_, j) => j !== i) });
              setClavesTarifas(clavesTarifas.filter((_, j) => j !== i));
            }}
          />
        ))}
        <button
          type="button"
          className="boton"
          onClick={() => {
            const ultima = borrador.tarifas.at(-1);
            setClavesTarifas([...clavesTarifas, Math.max(-1, ...clavesTarifas) + 1]);
            setBorrador({
              ...borrador,
              tarifas: [
                ...borrador.tarifas,
                {
                  desde: ahoraColombia(),
                  porcentajeBp: ultima?.porcentajeBp ?? 1200,
                  porcentajeSinChaquetaBp: ultima?.porcentajeSinChaquetaBp ?? 2000,
                  cargoFijo: ultima?.cargoFijo ?? 20000,
                },
              ],
            });
          }}
        >
          Agregar tarifa nueva
        </button>
      </Tarjeta>

      <Tarjeta titulo="Chaqueta">
        <p className="sub">
          Con chaqueta (pasando fotocontrol con ella) Maxim cobra la comisión normal (12 %) y cada
          día descuenta un abono para pagarla (5 % del valor de los viajes). Sin chaqueta cobra la
          comisión sin chaqueta (20 %). Cuando terminas de pagarla deja de cobrar el abono.
        </p>
        <Segmentado
          etiqueta="¿Tienes chaqueta?"
          valor={borrador.chaqueta.tiene ? 'si' : 'no'}
          onCambio={(v) =>
            setBorrador({ ...borrador, chaqueta: { ...borrador.chaqueta, tiene: v === 'si' } })
          }
          opciones={[
            { valor: 'si', texto: 'Sí' },
            { valor: 'no', texto: 'No' },
          ]}
        />
        {borrador.chaqueta.tiene && (
          <>
            <CampoFecha
              etiqueta="La tengo desde"
              valor={borrador.chaqueta.desde}
              onCambio={(f) =>
                setBorrador({ ...borrador, chaqueta: { ...borrador.chaqueta, desde: f } })
              }
            />
            <CampoPorcentaje
              etiqueta="Abono diario a la chaqueta (%)"
              valorBp={borrador.chaqueta.abonoBp}
              ayuda="Porcentaje del valor de los viajes del día. Ejemplo: 5"
              onCambio={(abonoBp) =>
                setBorrador({ ...borrador, chaqueta: { ...borrador.chaqueta, abonoBp } })
              }
            />
            <CampoMonto
              etiqueta="Valor inicial de la deuda"
              valor={borrador.deudaChaqueta.monto}
              onCambio={(v) =>
                v !== null &&
                setBorrador({ ...borrador, deudaChaqueta: { ...borrador.deudaChaqueta, monto: v } })
              }
            />
            <CampoFecha
              etiqueta="Desde esta fecha y hora"
              valor={borrador.deudaChaqueta.fecha}
              onCambio={(f) =>
                setBorrador({ ...borrador, deudaChaqueta: { ...borrador.deudaChaqueta, fecha: f } })
              }
            />
            <p className="sub">
              Los abonos («Compensación de la cuenta adicional») posteriores a esa fecha y hora
              reducen la deuda, por su valor real. Ejemplo: 80.000 desde el 03/12/2026.
            </p>
          </>
        )}
        <p className="sub">
          Lo que ya está importado no se recalcula: si cambias esto, revisa los precios de esos
          viajes.
        </p>
      </Tarjeta>

      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
      <button
        type="button"
        className="boton principal ancho"
        disabled={!cambiado}
        onClick={guardar}
      >
        Guardar ajustes
      </button>

      <CopiaSeguridad movimientos={movimientos} />

      <Tarjeta titulo="Privacidad">
        <p className="sub">
          Todo se guarda solo en este celular. La app no pide tu contraseña de Maxim, no se conecta
          a sus servidores y no guarda direcciones ni teléfonos. Si borras los datos del navegador o
          desinstalas la app, se pierde todo: haz copias de seguridad seguido.
        </p>
      </Tarjeta>
    </>
  );
}

function EditorTarifa({
  tarifa,
  puedeBorrar,
  onCambio,
  onBorrar,
}: {
  tarifa: Tarifa;
  puedeBorrar: boolean;
  onCambio: (t: Tarifa) => void;
  onBorrar: () => void;
}) {
  return (
    <fieldset className="grupo">
      <legend>Desde {formatoFecha(tarifa.desde)}</legend>
      <CampoFecha
        etiqueta="Vigente desde"
        valor={tarifa.desde}
        onCambio={(f) => onCambio({ ...tarifa, desde: f })}
      />
      <CampoPorcentaje
        etiqueta="Comisión con chaqueta (%)"
        valorBp={tarifa.porcentajeBp}
        ayuda="Ejemplo: 12"
        onCambio={(porcentajeBp) => onCambio({ ...tarifa, porcentajeBp })}
      />
      <CampoPorcentaje
        etiqueta="Comisión sin chaqueta (%)"
        valorBp={tarifa.porcentajeSinChaquetaBp ?? 2000}
        ayuda="Ejemplo: 20"
        onCambio={(porcentajeSinChaquetaBp) => onCambio({ ...tarifa, porcentajeSinChaquetaBp })}
      />
      <CampoMonto
        etiqueta="Cargo fijo por viaje"
        valor={tarifa.cargoFijo}
        onCambio={(v) => v !== null && onCambio({ ...tarifa, cargoFijo: v })}
        ayuda={`Actual: ${formatoPesos(tarifa.cargoFijo)}`}
      />
      {puedeBorrar && (
        <button type="button" className="mini peligro" onClick={onBorrar}>
          Quitar esta tarifa
        </button>
      )}
    </fieldset>
  );
}

/** Campo de porcentaje: se escribe "12" o "12,5" y se guarda en puntos básicos (1200). */
function CampoPorcentaje({
  etiqueta,
  valorBp,
  ayuda,
  onCambio,
}: {
  etiqueta: string;
  valorBp: number;
  ayuda: string;
  onCambio: (bp: number) => void;
}) {
  const [texto, setTexto] = useState(String(valorBp / 100).replace('.', ','));
  return (
    <label className="campo">
      <span>{etiqueta}</span>
      <input
        inputMode="decimal"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          const bp = leerMonto(e.target.value);
          if (bp !== null && bp > 0) onCambio(bp);
        }}
      />
      <small>{ayuda}</small>
    </label>
  );
}

function CopiaSeguridad({ movimientos }: { movimientos: Movimiento[] }) {
  const [mensaje, setMensaje] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);

  async function crear() {
    const datos = await datosParaRespaldo();
    const respaldo = crearRespaldo({ ...datos, creado: new Date().toISOString() });
    descargar(
      new Blob([JSON.stringify(respaldo)], { type: 'application/json' }),
      `mi-moto-maxim-respaldo-${ahoraColombia().slice(0, 10)}.json`,
    );
    setMensaje({
      tono: 'ok',
      texto: 'Copia descargada. Guárdala en Drive, en tu correo o en otro lugar seguro.',
    });
  }

  async function restaurar(archivo: File) {
    const r = leerRespaldo(await archivo.text());
    if (!r.ok) {
      setMensaje({ tono: 'error', texto: r.error });
      return;
    }
    const ok = window.confirm(
      `La copia tiene ${r.respaldo.movimientos.length} movimientos. Se BORRARÁ lo que hay ahora en la app (${movimientos.length} movimientos) y se reemplazará por la copia. ¿Continuar?`,
    );
    if (!ok) return;
    await restaurarRespaldo(r.respaldo);
    setMensaje({ tono: 'ok', texto: 'Copia restaurada.' });
  }

  return (
    <Tarjeta titulo="Copia de seguridad y Excel">
      <div className="acciones columna">
        <button type="button" className="boton" onClick={crear}>
          Descargar copia de seguridad
        </button>
        <label className="boton">
          Restaurar una copia
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              e.target.value = '';
              if (archivo) void restaurar(archivo);
            }}
          />
        </label>
        <button
          type="button"
          className="boton"
          disabled={movimientos.length === 0}
          onClick={() => exportarExcel(movimientos)}
        >
          Exportar todo a Excel
        </button>
      </div>
      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
    </Tarjeta>
  );
}
