/**
 * Lee el texto de las capturas con Tesseract (OCR), dentro del celular. Las imágenes no se envían
 * a ningún lado ni se guardan. Los archivos del lector se sirven desde la misma página de la app
 * (carpeta ocr/), nunca desde otro servidor. Se carga solo cuando se usa.
 */
import { createWorker, OEM } from 'tesseract.js';

export async function leerTextoCapturas(
  imagenes: readonly File[],
  alAvanzar: (mensaje: string) => void,
): Promise<string[]> {
  const base = new URL('ocr/', document.baseURI).href;
  alAvanzar('Preparando el lector (la primera vez puede tardar un poco)…');
  const lector = await createWorker('spa', OEM.LSTM_ONLY, {
    workerPath: `${base}worker.min.js`,
    corePath: base,
    langPath: base,
    gzip: true,
    // El idioma ya queda guardado por la app para usarlo sin internet.
    cacheMethod: 'none',
  });
  try {
    const textos: string[] = [];
    for (const [i, imagen] of imagenes.entries()) {
      alAvanzar(`Leyendo captura ${i + 1} de ${imagenes.length}…`);
      const { data } = await lector.recognize(imagen);
      textos.push(data.text);
    }
    return textos;
  } finally {
    await lector.terminate();
  }
}
