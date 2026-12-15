import { useState } from 'react';
import { db, guardarImportacion, nuevoId } from '../db';
import { clasificarFilas, deducirViajes, type FilaConCategoria } from '../domain/clasificar';
import { formatoPesos, leerMonto, montoParaEditar } from '../domain/dinero';
import {
  type GuardadasParaComparar,
  prepararGuardadas,
  separarRepetidas,
} from '../domain/duplicados';
import { ahoraColombia, esFechaHora, formatoFecha } from '../domain/fechas';
import { categoriasPermitidas, construirImportacion } from '../domain/importar';
import { leerTablaPegada } from '../domain/leerTabla';
import {
  type Ajustes,
  type Categoria,
  type FilaMaxim,
  type Movimiento,
  NOMBRE_CATEGORIA,
} from '../domain/types';
import { buscarViajeManual } from '../domain/viajes';
import { Capturas } from './Capturas';
import { Aviso, Pesos, Tarjeta } from './comunes';

interface FilaRevision {
  /** Identificador fijo de la fila durante la revisión. */
  uid: string;
  fila: FilaMaxim;
  categoria: Categoria;
  /** La persona eligió la categoría: no se recalcula sola. */
  categoriaManual: boolean;
  aviso?: string;
  yaImportada: boolean;
  /** Ya estaba guardada pero «Por clasificar»: al guardar, reemplaza al movimiento viejo. */
  reemplaza?: { filaId: string; movimientoId: string };
  incluir: boolean;
}

/** Vuelve a clasificar y a buscar repetidas, respetando lo que la persona cambió a mano. */
function recalcular(
  filas: FilaRevision[],
  ajustes: Ajustes,
  guardadas: GuardadasParaComparar,
): { filas: FilaRevision[]; avisos: string[] } {
  const clasif = clasificarFilas(
    filas.map((f) => f.fila),
    ajustes,
  );
  const sep = separarRepetidas(
    filas.map((f) => f.fila),
    guardadas.buenas,
  );
  // Las que no estaban (bien) guardadas: ¿son alguna que quedó «Por clasificar»?
  const restantes = filas.map((_, i) => i).filter((i) => !sep.yaImportada[i]);
  const arreglo = separarRepetidas(
    restantes.map((i) => filas[i]?.fila).filter((f) => f !== undefined),
    guardadas.porArreglar.map((x) => x.fila),
  );
  const reemplazos = new Map<number, { filaId: string; movimientoId: string }>();
  restantes.forEach((i, k) => {
    const j = arreglo.coincide[k];
    const viejo = j === null || j === undefined ? undefined : guardadas.porArreglar[j];
    if (viejo) reemplazos.set(i, { filaId: viejo.fila.id, movimientoId: viejo.movimientoId });
  });
  return {
    avisos: sep.avisos,
    filas: filas.map((f, i) => {
      const c = clasif[i];
      const yaImportada = sep.yaImportada[i] ?? false;
      const reemplaza = reemplazos.get(i);
      return {
        ...f,
        reemplaza,
        categoria: f.categoriaManual ? f.categoria : (c?.categoria ?? 'por_clasificar'),
        ...(c?.aviso && !f.categoriaManual ? { aviso: c.aviso } : { aviso: undefined }),
        // Las ya guardadas se apagan; si una corrección la vuelve nueva, se vuelve a encender.
        incluir: yaImportada ? false : f.yaImportada ? true : f.incluir,
        yaImportada,
      };
    }),
  };
}

export function Importar({
  ajustes,
  movimientos,
}: {
  ajustes: Ajustes;
  movimientos: Movimiento[];
}) {
  const [texto, setTexto] = useState('');
  const [filas, setFilas] = useState<FilaRevision[] | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [guardadas, setGuardadas] = useState<GuardadasParaComparar>({
    buenas: [],
    porArreglar: [],
  });
  const [resultado, setResultado] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [leyendoArchivo, setLeyendoArchivo] = useState(false);
  const [revisandoCapturas, setRevisandoCapturas] = useState(false);

  async function abrirArchivo(archivo: File) {
    setErrorArchivo(null);
    setLeyendoArchivo(true);
    try {
      const esPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
      const contenido = esPdf
        ? await (await import('./pdf')).leerTextoPdf(archivo)
        : await leerArchivoTexto(archivo);
      setTexto(contenido);
      await leer(contenido);
    } catch (e) {
      setErrorArchivo(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setLeyendoArchivo(false);
    }
  }

  async function leer(contenido: string = texto) {
    setResultado(null);
    const lectura = leerTablaPegada(contenido);
    const filasGuardadas = prepararGuardadas(await db.filas.toArray(), movimientos);
    setGuardadas(filasGuardadas);
    setProblemas(lectura.problemas);
    const r = recalcular(
      lectura.filas.map((fila, i) => ({
        uid: `fila-${i}`,
        fila,
        categoria: 'por_clasificar',
        categoriaManual: false,
        yaImportada: false,
        incluir: true,
      })),
      ajustes,
      filasGuardadas,
    );
    setFilas(r.filas);
    setAvisos(r.avisos);
  }

  function cambiar(i: number, cambio: Partial<FilaRevision>, reclasificar = false) {
    if (!filas) return;
    const nuevas = filas.map((f, j) => (j === i ? { ...f, ...cambio } : f));
    if (reclasificar) {
      const r = recalcular(nuevas, ajustes, guardadas);
      setFilas(r.filas);
      setAvisos(r.avisos);
    } else {
      setFilas(nuevas);
    }
  }

  const aGuardar: FilaConCategoria[] = (filas ?? [])
    .filter((f) => f.incluir)
    .map((f) => ({ ...f.fila, categoria: f.categoria }));
  const viajes = deducirViajes(aGuardar, ajustes);
  const usados = new Set<string>();
  const unidos = viajes.filter((v) => {
    const m = buscarViajeManual(movimientos, v.precio, v.fecha, ajustes, usados);
    if (m) usados.add(m.id);
    return Boolean(m);
  }).length;
  const repetidas = (filas ?? []).filter((f) => f.yaImportada).length;
  const porClasificar = aGuardar.filter((f) => f.categoria === 'por_clasificar').length;

  async function guardar() {
    setGuardando(true);
    try {
      const r = construirImportacion(aGuardar, movimientos, ajustes, nuevoId, ahoraColombia());
      const reemplazados = (filas ?? []).flatMap((f) =>
        f.incluir && f.reemplaza ? [f.reemplaza] : [],
      );
      await guardarImportacion(r, repetidas, reemplazados);
      setResultado(
        `Listo: se guardaron ${aGuardar.length} filas nuevas y ${r.viajesCalculados} viajes calculados` +
          (r.viajesUnidos
            ? `; ${r.viajesUnidos} se unieron con viajes que ya habías escrito`
            : '') +
          (r.recargasUnidas
            ? r.recargasUnidas === 1
              ? '; 1 recarga escrita a mano se cambió por la de Maxim'
              : `; ${r.recargasUnidas} recargas escritas a mano se cambiaron por las de Maxim`
            : '') +
          (reemplazados.length
            ? `; ${reemplazados.length} que estaban «Por clasificar» se volvieron a clasificar`
            : '') +
          (repetidas ? `. ${repetidas} filas ya estaban guardadas y no se repitieron.` : '.'),
      );
      setFilas(null);
      setTexto('');
      setAvisos([]);
      setProblemas([]);
    } finally {
      setGuardando(false);
    }
  }

  if (!filas) {
    return (
      <>
        {resultado && !revisandoCapturas && <Aviso tono="ok">{resultado}</Aviso>}
        <Tarjeta titulo="Importar de Maxim" oculta={revisandoCapturas}>
          <ol className="pasos">
            <li>
              Entra a <b>driver-latam.taxsee.com</b> desde el navegador.
            </li>
            <li>
              Abre <b>Historia de movimientos en la cuenta</b>.
            </li>
            <li>
              Selecciona toda la tabla (#, Fecha, Importe, Tipo, Comentarios), cópiala y pégala
              aquí. O, si la guardaste como archivo <b>PDF</b> o <b>CSV</b>, ábrelo con el botón de
              abajo.
            </li>
          </ol>
          <p className="sub">
            La app no te pide la contraseña ni se conecta a Maxim: solo lee lo que pegas o el
            archivo que abres, aquí mismo en tu celular.
          </p>
          {errorArchivo && <Aviso tono="error">{errorArchivo}</Aviso>}
          <label className="campo">
            <span>Tabla copiada</span>
            <textarea
              rows={8}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={
                '#\tFecha\tImporte\tTipo\tComentarios\n1\t14.12.2026 15:52\t-588,00\tPedido\tIntereses sobre el pedido ID …'
              }
            />
          </label>
          <div className="acciones columna">
            <button
              type="button"
              className="boton principal"
              disabled={!texto.trim()}
              onClick={() => leer()}
            >
              Leer tabla
            </button>
            <label className="boton" aria-disabled={leyendoArchivo}>
              {leyendoArchivo ? 'Leyendo archivo…' : 'Abrir archivo PDF o CSV'}
              <input
                type="file"
                accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain"
                hidden
                disabled={leyendoArchivo}
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  e.target.value = '';
                  if (archivo) void abrirArchivo(archivo);
                }}
              />
            </label>
          </div>
        </Tarjeta>
        <Capturas ajustes={ajustes} movimientos={movimientos} alRevisar={setRevisandoCapturas} />
      </>
    );
  }

  return (
    <>
      <Tarjeta titulo="Revisa antes de guardar">
        <p>
          Se leyeron <b>{filas.length}</b> filas. Nuevas: <b>{aGuardar.length}</b>
          {repetidas > 0 && <> · Ya guardadas antes: {repetidas} (no se repiten)</>}.
        </p>
        <p>
          Se calcularán <b>{viajes.length - unidos}</b> viajes en Efectivo con precio «Calculado»
          {unidos > 0 && <> y {unidos} se unirán con viajes que ya escribiste</>}.
        </p>
        {porClasificar > 0 && (
          <Aviso tono="alerta">
            {porClasificar} filas quedarán «Por clasificar». Puedes elegir su categoría aquí o
            después.
          </Aviso>
        )}
        {problemas.map((p) => (
          <Aviso key={p} tono="error">
            {p}
          </Aviso>
        ))}
        {avisos.map((a) => (
          <Aviso key={a} tono="alerta">
            {a}
          </Aviso>
        ))}
        <div className="acciones">
          <button type="button" className="boton" onClick={() => setFilas(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="boton principal"
            disabled={guardando || aGuardar.length === 0}
            onClick={guardar}
          >
            Guardar {aGuardar.length} filas
          </button>
        </div>
      </Tarjeta>

      <ul className="lista revision">
        {filas.map((f, i) => (
          <FilaEditable
            key={f.uid}
            f={f}
            onCambiar={(cambio, reclasificar) => cambiar(i, cambio, reclasificar)}
          />
        ))}
      </ul>
    </>
  );
}

function FilaEditable({
  f,
  onCambiar,
}: {
  f: FilaRevision;
  onCambiar: (cambio: Partial<FilaRevision>, reclasificar?: boolean) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [importeTexto, setImporteTexto] = useState(montoParaEditar(f.fila.importe));
  const opciones = categoriasPermitidas(f.fila.importe);

  return (
    <li className={`item ${f.incluir ? '' : 'apagado'}`}>
      <div className="item-linea">
        <span>{formatoFecha(f.fila.fecha)}</span>
        <Pesos valor={f.fila.importe} signo />
      </div>
      <div className="item-sub">{f.fila.tipo || '(sin tipo)'}</div>
      {f.fila.comentario && <div className="item-sub">{f.fila.comentario}</div>}
      {f.yaImportada && <div className="etiqueta">Ya estaba guardada</div>}
      {f.reemplaza && (
        <div className="etiqueta">Estaba «Por clasificar»: se vuelve a clasificar</div>
      )}
      {f.aviso && <div className="item-aviso">⚠️ {f.aviso}</div>}

      <div className="item-controles">
        <select
          aria-label="Categoría"
          value={f.categoria}
          onChange={(e) =>
            onCambiar({ categoria: e.target.value as Categoria, categoriaManual: true })
          }
        >
          {opciones.map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CATEGORIA[c]}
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
        <div className="item-edicion">
          <label className="campo">
            <span>Fecha y hora</span>
            <input
              type="datetime-local"
              value={f.fila.fecha}
              onChange={(e) =>
                esFechaHora(e.target.value) &&
                onCambiar({ fila: { ...f.fila, fecha: e.target.value } }, true)
              }
            />
          </label>
          <label className="campo">
            <span>Importe (negativo si es descuento)</span>
            <input
              inputMode="decimal"
              value={importeTexto}
              onChange={(e) => {
                setImporteTexto(e.target.value);
                const v = leerMonto(e.target.value);
                if (v !== null) onCambiar({ fila: { ...f.fila, importe: v } }, true);
              }}
            />
            <small>Leído: {formatoPesos(f.fila.importe)}</small>
          </label>
          <label className="campo">
            <span>Tipo</span>
            <input
              value={f.fila.tipo}
              onChange={(e) => onCambiar({ fila: { ...f.fila, tipo: e.target.value } }, true)}
            />
          </label>
          <label className="campo">
            <span>Comentarios</span>
            <input
              value={f.fila.comentario ?? ''}
              onChange={(e) => onCambiar({ fila: { ...f.fila, comentario: e.target.value } }, true)}
            />
          </label>
        </div>
      )}
    </li>
  );
}

/**
 * Lee un archivo de texto. Los CSV de Maxim vienen en UTF-8; si al guardarlo con Excel quedó en
 * otra codificación (Windows-1252), se lee con esa para no dañar las tildes.
 */
async function leerArchivoTexto(archivo: File): Promise<string> {
  const bytes = await archivo.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
