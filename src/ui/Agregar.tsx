import { useState } from 'react';
import { guardarMovimiento, nuevoId } from '../db';
import { formatoPesos } from '../domain/dinero';
import { ahoraColombia, esFechaHora, formatoFecha } from '../domain/fechas';
import {
  type Ajustes,
  type CategoriaEgreso,
  type Cuenta,
  GASTOS_MANUALES,
  type Movimiento,
  NOMBRE_CATEGORIA,
  NOMBRE_CUENTA,
} from '../domain/types';
import { registrarViajeManual } from '../domain/viajes';
import {
  AVISO_PRIVACIDAD,
  Aviso,
  CampoFecha,
  CampoMonto,
  Segmentado,
  SelectorCuenta,
  Tarjeta,
} from './comunes';

type Que = 'viaje' | 'propina' | 'gasto' | 'traslado';

export function Agregar({ ajustes, movimientos }: { ajustes: Ajustes; movimientos: Movimiento[] }) {
  const [que, setQue] = useState<Que>('viaje');
  const [monto, setMonto] = useState<number | null>(null);
  const [fecha, setFecha] = useState(ahoraColombia());
  const [cuenta, setCuenta] = useState<Cuenta>('efectivo');
  const [deCalle, setDeCalle] = useState(false);
  const [destino, setDestino] = useState<Cuenta>('banco');
  const [gasto, setGasto] = useState<CategoriaEgreso>('gasolina');
  const [nota, setNota] = useState('');
  const [mensaje, setMensaje] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const [clave, setClave] = useState(0);

  function limpiar(texto: string) {
    setMensaje({ tono: 'ok', texto });
    setMonto(null);
    setNota('');
    setFecha(ahoraColombia());
    setClave((k) => k + 1);
  }

  async function guardar() {
    if (monto === null || monto <= 0) {
      setMensaje({ tono: 'error', texto: 'Escribe un valor mayor que cero.' });
      return;
    }
    if (!esFechaHora(fecha)) {
      setMensaje({ tono: 'error', texto: 'Revisa la fecha y la hora.' });
      return;
    }
    if (que === 'traslado' && cuenta === destino) {
      setMensaje({
        tono: 'error',
        texto: 'La cuenta de origen y la de destino deben ser distintas.',
      });
      return;
    }
    const ahora = new Date().toISOString();
    const notaLimpia = nota.trim();

    if (que === 'viaje') {
      const r = registrarViajeManual(
        { precio: monto, fecha, cuenta, deCalle, ...(notaLimpia ? { nota: notaLimpia } : {}) },
        movimientos,
        ajustes,
        nuevoId,
        ahora,
      );
      await guardarMovimiento(r.viaje);
      limpiar(
        r.tipo === 'unido'
          ? `Viaje de ${formatoPesos(monto)} unido con el viaje importado de las ${formatoFecha(r.viaje.fecha).slice(11)}. Quedó confirmado y no se contó dos veces.`
          : `Viaje${deCalle ? ' de calle' : ''} de ${formatoPesos(monto)} guardado en ${NOMBRE_CUENTA[cuenta]}.`,
      );
      return;
    }

    const categoria = que === 'propina' ? 'propina' : que === 'gasto' ? gasto : 'traslado';
    await guardarMovimiento({
      id: nuevoId(),
      fecha,
      monto,
      categoria,
      cuenta,
      ...(que === 'traslado' ? { cuentaDestino: destino } : {}),
      origen: 'manual',
      ...(notaLimpia ? { nota: notaLimpia } : {}),
      creadoEn: ahora,
    });
    limpiar(`${NOMBRE_CATEGORIA[categoria]} de ${formatoPesos(monto)} guardado.`);
  }

  return (
    <Tarjeta titulo="Agregar a mano">
      <Segmentado
        etiqueta="¿Qué quieres registrar?"
        valor={que}
        onCambio={(v) => {
          setQue(v);
          setMonto(null);
          setMensaje(null);
        }}
        opciones={[
          { valor: 'viaje', texto: 'Viaje' },
          { valor: 'propina', texto: 'Propina' },
          { valor: 'gasto', texto: 'Gasto' },
          { valor: 'traslado', texto: 'Traslado' },
        ]}
      />

      {que === 'viaje' && (
        <Segmentado
          etiqueta="¿De dónde salió el viaje?"
          valor={deCalle ? 'calle' : 'app'}
          onCambio={(v) => setDeCalle(v === 'calle')}
          opciones={[
            { valor: 'app', texto: 'App Maxim' },
            { valor: 'calle', texto: 'Calle' },
          ]}
        />
      )}

      {que === 'gasto' && (
        <Segmentado
          etiqueta="Tipo de gasto"
          valor={gasto}
          onCambio={setGasto}
          opciones={GASTOS_MANUALES.map((g) => ({ valor: g, texto: NOMBRE_CATEGORIA[g] }))}
        />
      )}

      <CampoMonto
        key={`${que}-${clave}`}
        etiqueta={que === 'viaje' ? 'Precio del viaje' : 'Valor'}
        valor={monto}
        onCambio={setMonto}
        {...(que === 'viaje'
          ? {
              ayuda: deCalle
                ? 'Viaje por fuera de la app: no tiene comisión de Maxim y no cambia tu saldo Maxim.'
                : 'Si ya importaste este viaje, se une con él (mismo precio, 5 minutos o menos).',
            }
          : {})}
      />
      <CampoFecha etiqueta="Fecha y hora" valor={fecha} onCambio={setFecha} />

      <SelectorCuenta
        etiqueta={
          que === 'viaje'
            ? '¿Cómo te pagaron?'
            : que === 'traslado'
              ? 'Sale de'
              : que === 'gasto'
                ? '¿Con qué pagaste?'
                : '¿Dónde la recibiste?'
        }
        valor={cuenta}
        onCambio={setCuenta}
      />
      {que === 'traslado' && (
        <SelectorCuenta etiqueta="Entra a" valor={destino} onCambio={setDestino} />
      )}

      <label className="campo">
        <span>Nota (opcional)</span>
        <input value={nota} maxLength={120} onChange={(e) => setNota(e.target.value)} />
        <small>{AVISO_PRIVACIDAD}</small>
      </label>

      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
      <button type="button" className="boton principal" onClick={guardar}>
        Guardar
      </button>
    </Tarjeta>
  );
}
