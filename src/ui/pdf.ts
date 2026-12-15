/**
 * Lee el texto de un PDF dentro del celular con pdf.js (de Mozilla). No se envía a ningún lado.
 * Se carga solo cuando se abre un PDF, para que la app arranque rápido.
 * Se usa la versión "legacy" porque funciona también en celulares con navegador viejo.
 */
import {
  GlobalWorkerOptions,
  getDocument,
  PasswordException,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import urlTrabajador from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { pedazosDelPdf, textoDePaginas } from '../domain/textoPdf';

GlobalWorkerOptions.workerSrc = urlTrabajador;

export async function leerTextoPdf(archivo: File): Promise<string> {
  const datos = new Uint8Array(await archivo.arrayBuffer());
  const tarea = getDocument({ data: datos });
  let doc: Awaited<typeof tarea.promise>;
  try {
    doc = await tarea.promise;
  } catch (e) {
    if (e instanceof PasswordException) {
      throw new Error('Este PDF tiene contraseña. Guárdalo de nuevo sin contraseña.');
    }
    throw new Error('No se pudo abrir el PDF. Revisa que el archivo no esté dañado.');
  }
  try {
    const texto = textoDePaginas(await pedazosDelPdf(doc));
    if (texto.trim() === '') {
      throw new Error(
        'Este PDF no tiene texto (parece una foto o captura). Guarda la página como PDF desde el navegador, o copia y pega la tabla.',
      );
    }
    return texto;
  } finally {
    await tarea.destroy();
  }
}
