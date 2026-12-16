# Mi Moto Maxim

App para el celular (PWA) que lleva los ingresos y gastos de un conductor de moto de Maxim Colombia.
Funciona sin internet y **todo se guarda solo en tu celular**. No pide la contraseña de Maxim ni se
conecta a sus servidores.

## Qué hace (primera versión)

- **Importar**: pegas la tabla «Historia de movimientos en la cuenta» de driver-latam.taxsee.com, o abres
  el archivo **PDF** o **CSV** donde la guardaste; revisas lo que leyó la app y guardas. No repite lo que ya importaste.
- **Agregar a mano**: viajes, propinas, gastos (gasolina, mantenimiento, peajes, comida, otros) y traslados
  entre cuentas. Un viaje puede ser de la **App Maxim** o de la **Calle** (por fuera de la app): los de calle
  no tienen comisión, nunca se unen con viajes importados, no cambian el saldo Maxim y salen aparte en el
  Resumen.
- **Leer capturas de pedidos (OCR)**: en Importar eliges capturas de «Mis pedidos» de la app de Maxim y la
  app lee la fecha y el precio de cada viaje para confirmar los precios «Calculados».
- **Combustible diario**: en Inicio la app pregunta cuánto gastaste hoy en combustible (puedes sumar
  varias tanqueadas o marcar «No tanqueé»). Si en los últimos 7 días hubo un día con viajes y sin
  combustible anotado, también pregunta por ese día.
- **Resumen** por día, semana (de lunes a domingo) y mes, con la ganancia, el combustible (total, % de los
  ingresos y por viaje) y una tabla día por día.
- **Movimientos** con filtros, exportación a Excel y copia de seguridad.
- **Cuadre**: escribes el saldo real y te dice si coincide.

## Reglas de dinero

La tabla de Maxim tiene 5 columnas: #, Fecha, Importe, Tipo y Comentarios. Se puede pegar o abrir como
archivo CSV separado por punto y coma, o como **PDF** (por ejemplo, la página guardada con «Imprimir →
Guardar como PDF»). El PDF se lee dentro del celular con pdf.js, sin internet; sirve aunque los comentarios
largos se partan en varios renglones y aunque las celdas estén centradas. Un PDF que sea solo una foto o
captura no tiene texto: la app lo avisa. Los movimientos de cada viaje se agrupan por el **número de pedido**
que aparece en Comentarios. Si una fila llega sin comentario, se usa como respaldo la hora y el 19 % del IVA.

| Comentarios (o Tipo) | Qué hace la app |
|---|---|
| «Intereses sobre el pedido» | Egreso «Comisión». Con ella se calcula el viaje: comisión ÷ 12 % + 200 (÷ 20 % sin chaqueta), en Efectivo y marcado «Calculado». |
| «IVA a la comisión» | Egreso «IVA». |
| «Deducción del cliente» | Egreso «Cargo fijo por viaje». |
| «Cashback al cliente» | Egreso «Cashback al cliente». |
| «Pago sin efectivo del pedido» (+) | Traslado de Efectivo a Saldo Maxim. Ya está dentro del precio del viaje. |
| «Abono de la deuda de la cuenta personal del cliente» (−) | Neutro: se cobró en efectivo y Maxim lo descontó del saldo (traslado de Saldo Maxim a Efectivo). |
| Tipo «Pago con la tarjeta bancaria» (+) | Recarga: pasa de Banco a Saldo Maxim. No es ingreso. |
| Tipo «Comisión del sistema de pago» (−) | Egreso «Costo de recarga», por su valor real. |
| Tipo «Compensación de la cuenta adicional» (−) | Egreso «Dotación». Baja la deuda de la chaqueta (80.000 desde el 03/12/2026). |
| Tipo «Compra de turno» (−) | Egreso «Compra de turno». |
| Cualquier otra cosa | «Por clasificar». Nunca se adivina. |

**Viajes confirmados solos:** si la tabla trae completos la comisión (con número de pedido), el IVA y el
cargo fijo de un viaje, el viaje queda confirmado sin revisarlo. Si después lo escribes a mano o lo lees de una
captura, se une con él (no se duplica). Solo quedan «por confirmar» los que llegan incompletos.

**Viaje cancelado:** en Movimientos, al abrir un viaje, «Viaje cancelado: no me pagaron» deja su ingreso en 0
(no cuenta para la chaqueta) y los descuentos que Maxim cobró siguen como gastos. Se puede deshacer. En la misma
pantalla, un viaje escrito a mano sin descuentos se puede cambiar entre «App Maxim» y «Calle».

**Saldo Maxim al día:** los viajes por la app escritos a mano o leídos de capturas que todavía no están en lo
importado restan del Saldo Maxim (en Inicio) un cálculo de comisión, IVA, cargo fijo y abono de la chaqueta (este
desde las 19:33). Al importar la tabla de Maxim se cambian por los valores reales.

**Repetidos:** al importar no se usa la columna # ni el orden de las filas (Maxim los cambia en cada
consulta). Se compara Fecha, Importe, Tipo y Comentarios, y solo se agregan las filas nuevas. Si una fila
ya guardada sigue «Por clasificar» (por ejemplo, de antes de una regla nueva) y vuelve a venir, se clasifica
otra vez con las reglas actuales y reemplaza a la vieja.

Los montos se guardan en centavos enteros. El porcentaje y el cargo fijo se cambian en Ajustes con fecha de
vigencia.

### Recargas escritas a mano

En Agregar → «Recarga Maxim» se anota una recarga antes de importar: el valor pasa de Banco (o Efectivo) al
Saldo Maxim y se descuenta el costo de recarga (800 por defecto, se puede cambiar). Al importar después la
tabla de Maxim, si llega una recarga del mismo valor a menos de 12 horas, la escrita a mano se cambia por la
importada (conservando si salió de Banco o Efectivo) y no se cuenta dos veces.

### Chaqueta

- **Con chaqueta** (pasando fotocontrol con ella) la comisión es 12 %. Además, cada día a las 19:33 Maxim
  descuenta un abono a la chaqueta: **5 % del valor de los viajes por la app de ese día** (más los abonos de
  deuda de clientes). Viene como «Comisión adicional por los pedidos por DD.MM.AAAA». Cuando la chaqueta
  queda paga deja de cobrarse.
- **Sin chaqueta** la comisión es 20 % y no hay abono.
- En Ajustes → Chaqueta se indica si la tienes, desde cuándo, el porcentaje del abono y la deuda.
- En Inicio se ve la deuda pendiente, lo que falta por cobrar de días aún no importados, cuántos días de
  trabajo faltan al ritmo actual y los días en que Maxim cobró distinto del 5 %.
- En Resumen, los viajes que registraste a mano o por captura y que Maxim aún no descuenta muestran un
  **cálculo** de comisión, IVA, cargo fijo y abono de chaqueta, y la ganancia estimada.
- Los viajes de calle no pagan comisión ni chaqueta.

## Para programadores

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run check
```

`npm run check` revisa formato y errores con Biome, revisa los tipos con TypeScript y corre las pruebas de
las reglas contables (`src/domain/*.test.ts`). Las pruebas con los archivos reales del conductor solo corren si
existen en `src/domain/datos-privados/` (`movimientos_maxim.csv` y sus PDF); los PDF de prueba con datos
inventados están en `src/domain/fixtures/`. La carpeta de datos privados está en `.gitignore` para que los
datos reales nunca se suban al repositorio público. `npm run build` deja la app lista en `dist/`.

- `src/domain/`: reglas de dinero, sin pantallas. Ahí están las pruebas.
- `src/db.ts`: base de datos del celular (IndexedDB con Dexie).
- `src/ui/`: pantallas en React.

## Instalarla gratis en el celular

1. Sube este proyecto a un repositorio **público** de GitHub (GitHub Pages es gratis en repositorios
   públicos). El código queda visible, pero tus datos no: viven solo en tu celular.
2. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. En la pestaña **Actions**, espera a que «Publicar en GitHub Pages» termine en verde (2 a 3 minutos).
   La dirección queda así: `https://TU-USUARIO.github.io/mi-moto-maxim/`.
4. En el celular **Android**, abre esa dirección en **Chrome** → menú ⋮ → **Instalar app** (o «Agregar a
   pantalla principal»).
   En **iPhone**, ábrela en **Safari** → botón Compartir → **Agregar a inicio**.
5. Ábrela desde el ícono. Ya funciona sin internet. Cada vez que se suba un cambio, la app se actualiza
   sola la próxima vez que la abras con internet.

La dirección es pública, pero **tus datos no se suben**: se quedan solo en tu celular. Por eso, descarga
una copia de seguridad cada semana (Ajustes → Descargar copia de seguridad) y guárdala en Drive o en tu
correo. Si borras los datos del navegador o cambias de celular, la restauras desde ahí.

## Capturas de pedidos (OCR)

- Se leen dentro del celular con Tesseract. Los archivos del lector (unos 5 MB) se sirven desde la misma
  página de la app (carpeta `ocr/`, copiada por `scripts/preparar-ocr.mjs` antes de `dev` y `build`) y no
  se descargan al instalar: se bajan la primera vez que se usan y quedan guardados para usarlos sin
  internet. Nunca se pide nada a otro servidor.
- De cada tarjeta solo se toman la fecha y el precio. Las direcciones y la imagen no se guardan.
- **No se releen viajes**: cada viaje guardado desde una captura queda marcado. Si otra captura lo vuelve a
  mostrar (las capturas se solapan), no se cuenta otra vez. Tampoco se repite un viaje ya anotado a mano
  con el mismo precio a 5 minutos o menos, ni uno que sale dos veces en la misma tanda.
- Si hay un viaje «Calculado» a esa hora, se confirma con el precio de la captura. Si todavía no se
  importó, queda como viaje nuevo y se une con su comisión al importar, sin duplicar el ingreso.
- Las tarjetas cortadas (sin precio o sin fecha) y los pedidos cancelados se omiten con un aviso; los
  avisos que otra captura resuelve no se muestran.
