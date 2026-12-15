// Copia el lector OCR (Tesseract) y el idioma español a public/ocr/, para que la app los sirva
// desde su propia página y nunca los pida a otro servidor. Corre solo antes de `dev` y `build`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const modulos = join(raiz, 'node_modules');
const destino = join(raiz, 'public', 'ocr');
mkdirSync(destino, { recursive: true });

const archivos = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // Solo el motor LSTM (el que se usa), en sus tres variantes según el celular.
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  [
    'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
    'tesseract-core-relaxedsimd-lstm.wasm.js',
  ],
  // Español, modelo liviano (2 MB).
  ['@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz', 'spa.traineddata.gz'],
];
for (const [origen, nombre] of archivos) copyFileSync(join(modulos, origen), join(destino, nombre));
console.log(`OCR listo en public/ocr (${archivos.length} archivos).`);
