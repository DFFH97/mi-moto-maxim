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

/** Ancho máximo con que se lee una captura: basta para el texto y gasta menos memoria. */
const ANCHO_MAXIMO = 1440;

/**
 * Abre la imagen con el navegador (que entiende cualquier foto que el celular pueda mostrar) y la
 * entrega al lector como PNG, que siempre sabe leer. Algunos celulares guardan las capturas en
 * variantes de JPG que el lector no logra abrir por sí solo.
 */
async function imagenParaLeer(archivo: File): Promise<Blob> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const escala = Math.min(1, ANCHO_MAXIMO / img.naturalWidth);
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.naturalWidth * escala);
    lienzo.height = Math.round(img.naturalHeight * escala);
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('el navegador no permitió dibujar la imagen');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return await new Promise<Blob>((listo, falla) =>
      lienzo.toBlob(
        (b) => (b ? listo(b) : falla(new Error('no se pudo convertir la imagen'))),
        'image/png',
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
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
      const cual = `la captura ${i + 1} (${imagen.type || 'sin tipo'}, ${Math.round(imagen.size / 1024)} KB)`;
      let png: Blob;
      try {
        png = await imagenParaLeer(imagen);
      } catch (e) {
        throw new ErrorOcr(`Abriendo ${cual}`, e);
      }
      try {
        const { data } = await lector.recognize(png);
        textos.push(data.text);
      } catch (e) {
        throw new ErrorOcr(`Leyendo ${cual}`, e);
      }
    }
    return textos;
  } finally {
    await lector.terminate();
  }
}
