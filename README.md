# Mi Moto Maxim

App para el celular (PWA) que lleva los ingresos y gastos de un conductor de moto de Maxim Colombia.
Funciona sin internet y **todo se guarda solo en tu celular**. No pide la contraseña de Maxim ni se
conecta a sus servidores.

## Qué hace (primera versión)

- **Importar**: pegas la tabla «Historia de movimientos en la cuenta» de driver-latam.taxsee.com, revisas lo
  que leyó la app y guardas. No repite lo que ya importaste.
- **Agregar a mano**: viajes, propinas, gastos (gasolina, mantenimiento, peajes, comida, otros) y traslados
  entre cuentas.
- **Combustible diario**: en Inicio la app pregunta cuánto gastaste hoy en combustible (puedes sumar
  varias tanqueadas o marcar «No tanqueé»). Si en los últimos 7 días hubo un día con viajes y sin
  combustible anotado, también pregunta por ese día.
- **Resumen** por día, semana (de lunes a domingo) y mes, con la ganancia, el combustible (total, % de los
  ingresos y por viaje) y una tabla día por día.
- **Movimientos** con filtros, exportación a Excel y copia de seguridad.
- **Cuadre**: escribes el saldo real y te dice si coincide.

## Reglas de dinero

| Tipo en Maxim | Qué hace la app |
|---|---|
| Pago con la tarjeta bancaria (+) | Recarga: pasa de Banco a Saldo Maxim. No es ingreso. |
| Comisión del sistema de pago (−) | Egreso «Costo de recarga». |
| Cobro de IVA (−) | Egreso «IVA». |
| Pedido (−) cuyo 19 % = un IVA del mismo minuto | Egreso «Comisión» + viaje «Calculado» = comisión ÷ 12 % + 200, en Efectivo. |
| Pedido de −200 sin IVA | Egreso «Cargo fijo por viaje». |
| Compensación de la cuenta adicional (−) | Egreso «Dotación». Baja la deuda de la chaqueta si es posterior al 14/12/2026 21:53. |
| Compra de turno (−) | Egreso «Compra de turno». |
| Pedido (+) o cualquier otro | «Por clasificar». Nunca se adivina. |

Los montos se guardan en centavos enteros. El porcentaje y el cargo fijo se cambian en Ajustes con fecha de
vigencia.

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
las reglas contables (`src/domain/reglas.test.ts`). `npm run build` deja la app lista en `dist/`.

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

## Segunda versión (pendiente)

Leer capturas del historial de pedidos con OCR dentro del mismo celular (Tesseract), sin guardar
direcciones ni teléfonos.
