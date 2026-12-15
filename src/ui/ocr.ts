/**
 * Lee el texto de las capturas con Tesseract (OCR), dentro del celular. Las imágenes no se envían
 * a ningún lado ni se guardan. Los archivos del lector se sirven desde la misma página de la app
 * (carpeta ocr/), nunca desde otro servidor. Se carga solo cuando se usa.
 */
import { createWorker, OEM } from 'tesseract.js';

type Lector = Awaited<ReturnType<typeof createWorker>>;

/** Error con la etapa en que pasó, para mostrar un detalle útil en la pantalla. */
export class ErrorOcr extends Error {
  constructor(
    readonly etapa: string,
    causa: unknown,
  ) {
    super(`${etapa}: ${causa instanceof Error ? causa.message : String(causa)}`);
  }
}

/**
 * Prepara el lector. Primero deja que Tesseract elija la versión más rápida del motor para este
 * celular; si no arranca (algunos celulares dicen soportar funciones que luego fallan), vuelve a
 * intentar con la versión sencilla, que funciona en todos.
 */
async function prepararLector(base: string): Promise<Lector> {
  const opciones = {
    workerPath: `${base}worker.min.js`,
    langPath: base,
    gzip: true,
    // El idioma ya queda guardado por la app para usarlo sin internet.
    cacheMethod: 'none',
  };
  try {
    return await createWorker('spa', OEM.LSTM_ONLY, { ...opciones, corePath: base });
  } catch (primero) {
    try {
      return await createWorker('spa', OEM.LSTM_ONLY, {
        ...opciones,
        corePath: `${base}tesseract-core-lstm.wasm.js`,
      });
    } catch (segundo) {
      throw new ErrorOcr(
        'Preparando el lector',
        `${String(segundo instanceof Error ? segundo.message : segundo)} (antes: ${String(primero instanceof Error ? primero.message : primero)})`,
      );
    }
  }
}

export async function leerTextoCapturas(
  imagenes: readonly File[],
  alAvanzar: (mensaje: string) => void,
): Promise<string[]> {
  const base = new URL('ocr/', document.baseURI).href;
  alAvanzar('Preparando el lector (la primera vez puede tardar un poco)…');
  const lector = await prepararLector(base);
  try {
    const textos: string[] = [];
    for (const [i, imagen] of imagenes.entries()) {
      alAvanzar(`Leyendo captura ${i + 1} de ${imagenes.length}…`);
      try {
        const { data } = await lector.recognize(imagen);
        textos.push(data.text);
      } catch (e) {
        throw new ErrorOcr(`Leyendo la captura ${i + 1} (${imagen.type || 'sin tipo'})`, e);
      }
    }
    return textos;
  } finally {
    await lector.terminate();
  }
}
