import { leerTablaPegada } from './leerTabla';

/**
 * Convierte el texto de un PDF (pedazos de texto con su posición en la página) en el mismo
 * formato que se obtiene al pegar la tabla: una fila por renglón y las celdas separadas por
 * tabuladores. Después se lee con `leerTablaPegada`, igual que el texto pegado o el CSV.
 *
 * Un PDF no guarda "tablas", solo letras puestas en coordenadas. Por eso:
 * 1. Se juntan en un renglón los pedazos que están a la misma altura.
 * 2. Dentro de un renglón, un espacio grande entre pedazos separa dos celdas.
 * 3. Si una celda no cupo y siguió en el renglón de abajo (por ejemplo, un comentario largo
 *    o la hora debajo de la fecha), ese pedazo se pega a su celda según la posición
 *    horizontal. Así no se pierde el número de pedido. Funciona con las celdas alineadas
 *    arriba o centradas.
 */

export interface TextoPosicionado {
  texto: string;
  /** Borde izquierdo. */
  x: number;
  /** Distancia desde arriba de la página (crece hacia abajo). */
  y: number;
  ancho: number;
  /** Tamaño de la letra. */
  alto: number;
}

/** Lo poco que se usa de un documento abierto con pdf.js (así esta parte no depende de él). */
export interface DocumentoPdf {
  numPages: number;
  getPage(numero: number): Promise<{
    getTextContent(): Promise<{ items: readonly object[] }>;
  }>;
}

/** Saca de cada página los pedazos de texto con su posición. */
export async function pedazosDelPdf(doc: DocumentoPdf): Promise<TextoPosicionado[][]> {
  const paginas: TextoPosicionado[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const contenido = await (await doc.getPage(n)).getTextContent();
    const pedazos: TextoPosicionado[] = [];
    for (const item of contenido.items) {
      // Los "items" sin texto (marcas de contenido) no traen `str`.
      if (!('str' in item) || !('transform' in item)) continue;
      const { str, transform, width, height } = item as {
        str: string;
        transform: number[];
        width: number;
        height: number;
      };
      const [, , , escalaY = 0, x = 0, base = 0] = transform;
      // En el PDF la altura crece hacia arriba; aquí se mide desde arriba.
      pedazos.push({ texto: str, x, y: -base, ancho: width, alto: height || Math.abs(escalaY) });
    }
    paginas.push(pedazos);
  }
  return paginas;
}

interface Celda {
  x: number;
  fin: number;
  texto: string;
}

interface Renglon {
  y: number;
  alto: number;
  celdas: Celda[];
}

/**
 * Las filas se reconocen por la celda que empieza con una fecha como 14.12.2026. Un pedazo de
 * comentario que siguió abajo ("…por los pedidos por 07.12.2026") no cuenta: en la lectura por
 * renglones, la fila necesita varias celdas; en la de bloques, ese pedazo ya es parte del
 * comentario.
 */
const FECHA_SOLA = /^\d{1,2}\.\d{1,2}\.\d{4}/;

export function textoDePaginas(paginas: TextoPosicionado[][]): string {
  return paginas
    .map(textoDePagina)
    .filter((t) => t !== '')
    .join('\n');
}

/**
 * Cada página se lee de dos formas y se queda la que reconoce más filas completas:
 * - "por renglones": sirve cuando las celdas están alineadas arriba (la fecha va en el primer
 *   renglón de la fila).
 * - "por bloques": sirve también cuando están centradas (la fecha queda en la mitad de la fila).
 * Si empatan, se usa la de bloques.
 */
function textoDePagina(pedazos: TextoPosicionado[]): string {
  const renglones = agruparRenglones(pedazos);
  const porBloques = textoPorBloques(renglones);
  const porRenglones = textoPorRenglones(renglones);
  return puntaje(porRenglones) > puntaje(porBloques) ? porRenglones : porBloques;
}

function puntaje(texto: string): number {
  const { filas, problemas } = leerTablaPegada(texto);
  const completas = filas.filter((f) => f.tipo && f.comentario).length;
  return (filas.length - problemas.length) * 1000 + completas;
}

/** Celdas alineadas arriba: un renglón sin fecha justo debajo de una fila la continúa. */
function textoPorRenglones(renglones: Renglon[]): string {
  const salida: Renglon[] = [];
  let fila: Renglon | null = null;

  for (const renglon of renglones) {
    const empiezaFila =
      renglon.celdas.length >= 3 &&
      renglon.celdas.slice(0, 3).some((c) => FECHA_SOLA.test(c.texto));
    if (empiezaFila) {
      fila = { ...renglon, celdas: renglon.celdas.map((c) => ({ ...c })) };
      salida.push(fila);
      continue;
    }
    // Si está lejos (encabezado, pie de página), se deja aparte.
    if (fila && renglon.y - fila.y <= fila.alto * 1.9) {
      pegarContinuacion(fila, renglon);
      fila.y = renglon.y;
      continue;
    }
    fila = null;
    salida.push(renglon);
  }
  return salida.map((r) => r.celdas.map((c) => c.texto).join('\t')).join('\n');
}

interface Bloque extends Celda {
  /** Primer y último renglón del bloque. */
  arriba: number;
  abajo: number;
  alto: number;
}

/**
 * 1. Los renglones de una misma celda están más juntos que los de filas distintas (entre filas
 *    hay margen): se juntan en un bloque los pedazos que siguen justo debajo en la misma columna.
 * 2. Los bloques que empiezan con una fecha, en la columna de fechas, marcan las filas.
 * 3. Cada bloque va a la fila cuya fecha le queda más cerca: por arriba, por el centro o por
 *    abajo. Lo que queda lejos de toda fecha (títulos, pie de página) se deja aparte.
 */
function textoPorBloques(renglones: Renglon[]): string {
  const bloques: Bloque[] = [];
  for (const r of renglones) {
    for (const c of r.celdas) {
      const anterior = bloques
        .filter((b) => {
          const salto = r.y - b.abajo;
          const cruce = Math.min(b.fin, c.fin) - Math.max(b.x, c.x);
          return cruce > 0 && salto > r.alto * 0.3 && salto <= Math.max(r.alto, b.alto) * 1.5;
        })
        .sort((a, b) => b.abajo - a.abajo)[0];
      if (anterior) {
        anterior.texto = `${anterior.texto} ${c.texto}`;
        anterior.abajo = r.y;
        anterior.x = Math.min(anterior.x, c.x);
        anterior.fin = Math.max(anterior.fin, c.fin);
      } else {
        bloques.push({ ...c, arriba: r.y, abajo: r.y, alto: r.alto });
      }
    }
  }

  const conFecha = bloques.filter((b) => FECHA_SOLA.test(b.texto));
  const columnaFecha = masRepetido(conFecha.map((b) => Math.round(b.x / b.alto)));
  const anclas = conFecha.filter((b) => Math.abs(Math.round(b.x / b.alto) - columnaFecha) <= 1);
  const filas = new Map(anclas.map((a) => [a, [a]]));
  const sueltos: Bloque[] = [];

  for (const b of bloques) {
    if (filas.has(b)) continue;
    let mejor: Bloque | undefined;
    let menor = Number.POSITIVE_INFINITY;
    for (const a of anclas) {
      const d = Math.min(
        Math.abs(b.arriba - a.arriba),
        Math.abs(b.abajo - a.abajo),
        Math.abs((b.arriba + b.abajo) / 2 - (a.arriba + a.abajo) / 2),
      );
      if (d < menor) {
        menor = d;
        mejor = a;
      }
    }
    if (mejor && menor <= mejor.alto * 0.75) filas.get(mejor)?.push(b);
    else sueltos.push(b);
  }

  const lineas: { y: number; texto: string }[] = [...filas.values()].map((celdas) => ({
    y: celdas[0]?.arriba ?? 0,
    texto: [...celdas]
      .sort((a, b) => a.x - b.x)
      .map((c) => c.texto)
      .join('\t'),
  }));
  for (const r of renglones) {
    const deEste = sueltos.filter((b) => b.arriba === r.y).sort((a, b) => a.x - b.x);
    if (deEste.length) lineas.push({ y: r.y, texto: deEste.map((b) => b.texto).join('\t') });
  }
  return lineas
    .sort((a, b) => a.y - b.y)
    .map((l) => l.texto)
    .join('\n');
}

function masRepetido(valores: number[]): number {
  const cuenta = new Map<number, number>();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

function agruparRenglones(pedazos: TextoPosicionado[]): Renglon[] {
  const utiles = pedazos
    .filter((p) => p.texto.trim() !== '')
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const grupos: { y: number; alto: number; pedazos: TextoPosicionado[] }[] = [];
  for (const p of utiles) {
    const ultimo = grupos.at(-1);
    if (ultimo && Math.abs(p.y - ultimo.y) <= Math.max(p.alto, ultimo.alto) * 0.5) {
      ultimo.pedazos.push(p);
      ultimo.alto = Math.max(ultimo.alto, p.alto);
    } else {
      grupos.push({ y: p.y, alto: p.alto, pedazos: [p] });
    }
  }
  return grupos.map((g) => ({ y: g.y, alto: g.alto, celdas: celdasDe(g.pedazos) }));
}

function celdasDe(pedazos: TextoPosicionado[]): Celda[] {
  const celdas: Celda[] = [];
  for (const p of [...pedazos].sort((a, b) => a.x - b.x)) {
    const texto = p.texto.replace(/\s+/g, ' ');
    const ultima = celdas.at(-1);
    const hueco = ultima ? p.x - ultima.fin : Number.POSITIVE_INFINITY;
    if (ultima && hueco <= p.alto * 0.6) {
      // Mismo contenido: se separa con un espacio solo si había un hueco visible.
      const espacio = hueco > p.alto * 0.1 && !/\s$/.test(ultima.texto) && !/^\s/.test(texto);
      ultima.texto += (espacio ? ' ' : '') + texto;
      ultima.fin = Math.max(ultima.fin, p.x + p.ancho);
    } else {
      celdas.push({ x: p.x, fin: p.x + p.ancho, texto });
    }
  }
  return celdas.map((c) => ({ ...c, texto: c.texto.trim() })).filter((c) => c.texto !== '');
}

/** Pega cada celda del renglón de continuación a la celda de la fila que está en su columna. */
function pegarContinuacion(fila: Renglon, renglon: Renglon): void {
  const margen = fila.alto * 0.6;
  for (const c of renglon.celdas) {
    const columna = fila.celdas.filter((f) => f.x <= c.x + margen).at(-1) ?? fila.celdas[0];
    if (!columna) {
      fila.celdas.push({ ...c });
      continue;
    }
    columna.texto = `${columna.texto} ${c.texto}`;
    columna.fin = Math.max(columna.fin, c.fin);
  }
}
