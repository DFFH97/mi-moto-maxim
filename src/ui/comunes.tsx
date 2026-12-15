import { type ReactNode, useId, useState } from 'react';
import { formatoPesos, leerMonto, montoParaEditar } from '../domain/dinero';
import {
  type Centavos,
  CUENTAS,
  type Cuenta,
  claseDe,
  type Movimiento,
  NOMBRE_CUENTA,
} from '../domain/types';

export function Tarjeta({
  titulo,
  oculta = false,
  children,
}: {
  titulo?: string;
  /** Se oculta sin perder lo que tenga escrito. */
  oculta?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="tarjeta" hidden={oculta}>
      {titulo && <h2>{titulo}</h2>}
      {children}
    </section>
  );
}

export function Aviso({
  tono = 'info',
  children,
}: {
  tono?: 'info' | 'alerta' | 'ok' | 'error';
  children: ReactNode;
}) {
  return (
    <div className={`aviso aviso-${tono}`} role={tono === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Pesos({ valor, signo = false }: { valor: Centavos; signo?: boolean }) {
  const clase = valor > 0 ? 'positivo' : valor < 0 ? 'negativo' : '';
  return (
    <span className={`pesos ${signo ? clase : ''}`}>
      {signo && valor > 0 ? '+' : ''}
      {formatoPesos(valor)}
    </span>
  );
}

/** Campo para escribir pesos. Acepta 4900, 4.900, 4900,50 o 4900.5. */
export function CampoMonto({
  etiqueta,
  valor,
  onCambio,
  ayuda,
}: {
  etiqueta: string;
  valor: Centavos | null;
  onCambio: (c: Centavos | null) => void;
  ayuda?: string;
}) {
  const id = useId();
  const [texto, setTexto] = useState(valor === null ? '' : montoParaEditar(valor));
  const invalido = texto.trim() !== '' && leerMonto(texto) === null;
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={texto}
        aria-invalid={invalido}
        onChange={(e) => {
          setTexto(e.target.value);
          onCambio(leerMonto(e.target.value));
        }}
      />
      {invalido ? (
        <small className="error">Escribe solo números, por ejemplo 4900 o 4.900,50</small>
      ) : (
        ayuda && <small>{ayuda}</small>
      )}
    </div>
  );
}

export function CampoFecha({
  etiqueta,
  valor,
  onCambio,
}: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        type="datetime-local"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
      />
    </div>
  );
}

export function SelectorCuenta({
  etiqueta,
  valor,
  onCambio,
  opciones = CUENTAS,
}: {
  etiqueta: string;
  valor: Cuenta;
  onCambio: (c: Cuenta) => void;
  opciones?: readonly Cuenta[];
}) {
  return (
    <fieldset className="campo segmentado">
      <legend>{etiqueta}</legend>
      <div>
        {opciones.map((c) => (
          <button
            key={c}
            type="button"
            className={valor === c ? 'activo' : ''}
            aria-pressed={valor === c}
            onClick={() => onCambio(c)}
          >
            {NOMBRE_CUENTA[c]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Segmentado<T extends string>({
  etiqueta,
  valor,
  opciones,
  onCambio,
}: {
  etiqueta: string;
  valor: T;
  opciones: ReadonlyArray<{ valor: T; texto: string }>;
  onCambio: (v: T) => void;
}) {
  return (
    <fieldset className="campo segmentado">
      <legend>{etiqueta}</legend>
      <div>
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            className={valor === o.valor ? 'activo' : ''}
            aria-pressed={valor === o.valor}
            onClick={() => onCambio(o.valor)}
          >
            {o.texto}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Valor con signo para mostrar en listas: + ingreso, - egreso, sin signo traslado. */
export function valorVisible(m: Movimiento): Centavos {
  switch (claseDe(m.categoria)) {
    case 'ingreso':
      return m.monto;
    case 'egreso':
      return -m.monto;
    case 'traslado':
      return 0;
    case 'por_clasificar':
      return m.importeOriginal ?? 0;
  }
}

export const AVISO_PRIVACIDAD = 'No escribas direcciones ni teléfonos.';
