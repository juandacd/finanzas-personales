# Prompt for glm-5.1 — Investments module ("Inversiones")

> Copy everything inside the code block below and give it to glm-5.1.

```
CONTEXT
You are working inside an existing React + Vite + TypeScript personal-finance web app called "Mis Finanzas". Data is stored in Google Sheets (each sheet tab = a table). BEFORE writing any code, read and follow the conventions of these existing files:
- src/lib/sheets.ts  → the HOJAS definition (columns/types per sheet), appendRow, updateRowById, deleteRowById, generarId, and sincronizarEncabezados (it already creates missing tabs on existing spreadsheets).
- src/lib/calculos.ts → movement types and the balance engine (aplicarMovimiento, deltaTotalCuentas, deltaBolsillo) and the stats functions (totalesPeriodo, gastoPorCategoria, gastoPorBolsillo).
- src/lib/FinanzasContext.tsx → the global store (cuentas, bolsillos, categorias, movimientos, prestamos, saldos, refrescar).
- src/types/sheets.ts → row types and RowPorHoja.
- src/pages/Prestamos.tsx AND src/components/PrestamosIniciales.tsx → the CLOSEST existing module. MIRROR their structure, patterns and helpers.
- src/components/navItems.ts, src/components/icons.tsx, src/router.tsx → navigation, icons, routing.
- src/lib/format.ts → formatCOP, hoyLocal, parseMontoInput.
All UI text must be in Spanish. Currency is Colombian pesos formatted with formatCOP. Match the existing code style exactly. Do not change unrelated logic.

GOAL
Add an "Inversiones" (investments) module. An investment is money that leaves the user's liquid balance to become an asset. There is NO market-value tracking: only track the amount invested and the returns received. Mechanically it is almost identical to the existing Préstamos module.

ACCOUNTING RULES (must respect)
1. Add two new movement types in calculos.ts:
   - "inversion_realizada": SUBTRACTS monto from bolsillo_id AND from cuenta_id (money goes out). Behaves exactly like an "egreso".
   - "inversion_retorno": ADDS monto to bolsillo_id AND to cuenta_id (money comes back). Behaves exactly like an "ingreso".
   Apply them in aplicarMovimiento, deltaTotalCuentas and deltaBolsillo, mirroring how prestamo_otorgado / prestamo_devuelto are handled.
2. EXCLUDE both new types from income/expense totals and from statistics: totalesPeriodo, gastoPorCategoria and gastoPorBolsillo must ignore them (same treatment as prestamo_otorgado/prestamo_devuelto). They must NOT appear as gasto or ingreso in Estadísticas.
3. The "cuadre" (sum of all cuentas == sum of all bolsillos) must always hold. Both new types move a cuenta and a bolsillo by the same amount, so it stays balanced.
4. Invested money is tracked in the Inversiones sheet, SEPARATE from the liquid cuadre. Never add invested money to patrimonio líquido or to disponible real.

DATA MODEL — new sheet "Inversiones"
Add it to HOJAS in sheets.ts (sincronizarEncabezados will create the tab on existing files). Columns, in this order:
id | nombre | tipo | monto_invertido | monto_retornado | fecha | estado | tipo_registro | bolsillo_id | cuenta_id | notas
- tipo: one of accion | trading | cripto | fondo | abono_capital | publicidad | negocio | otro. Store the key; show a friendly Spanish label in the UI (Acción, Trading, Cripto, Fondo/CDT, Abono a capital, Publicidad propia, Negocio propio, Otro).
- monto_invertido: cumulative amount invested (initial + any additional contributions).
- monto_retornado: cumulative returns received (dividends/returns/partial sales/final proceeds).
- estado: activa | cerrada.
- tipo_registro: en_app (created in the app, deducted from the balance) | inicial (pre-existing before using the app, does NOT deduct).
- bolsillo_id, cuenta_id: origin of the initial investment (reference).
Add the TypeScript type InversionRow to src/types/sheets.ts and register it in RowPorHoja. Also store a movimiento_id column if you need it to support "revert on delete" (see below); if you add it, include it in the columns and type.

ENGINE (pure functions in calculos.ts, receiving arrays already loaded from the store)
- resultadoInversion(inv): number = monto_retornado - monto_invertido (net realized; can be negative).
- totalInvertido(inversiones): sum of monto_invertido over ACTIVE investments.
- totalRetornado(inversiones): sum of monto_retornado over all investments.
- resultadoNeto(inversiones): totalRetornado(all) - sum(monto_invertido over all). Expose a single global net figure.
Expose in FinanzasContext: inversiones (each with its computed resultado), totalInvertido, totalRetornado, resultadoNeto.

UI — new page src/pages/Inversiones.tsx (route /inversiones)
Add a nav item in navItems.ts with a new icon in icons.tsx, and the route in router.tsx. Mirror the structure and shared helpers (Modal, Campo, Acciones, Alerta, inputCls) used in Prestamos.tsx.
Sections:
1. Header + a highlighted summary card: "Invertido $X · Retornado $Y · Resultado neto $Z" (neto in green if >= 0, red if < 0).
2. "+ Inversión" form (modal): nombre, tipo (select), monto (COP), fecha (default hoyLocal()), bolsillo de origen (select of active bolsillos where tipo !== 'meta', showing each one's saldo), cuenta de origen (select of active cuentas, showing saldo), notas (optional).
   On confirm: create an "inversion_realizada" movement (subtract bolsillo + cuenta), descripcion = "Inversión: <nombre>", and append an Inversiones row (tipo_registro "en_app", monto_invertido = monto, monto_retornado = 0, estado "activa", storing bolsillo_id/cuenta_id and, if used, movimiento_id). Validate overspend of the bolsillo with an amber warning + a "Continuar de todas formas" checkbox, exactly like Prestamos.
3. List of ACTIVE investments as cards: nombre, tipo label, monto invertido, monto retornado, resultado neto, estado badge. Buttons:
   - "Aportar más": monto, bolsillo, cuenta, fecha → create "inversion_realizada", increment monto_invertido.
   - "Registrar retorno": monto, cuenta destino, bolsillo destino, fecha → create "inversion_retorno", increment monto_retornado.
   - "Cerrar": optional final proceeds amount (if > 0, create an "inversion_retorno" and add it to monto_retornado), then set estado = "cerrada".
   - "Editar": nombre, tipo, notas (do NOT retro-adjust existing movements or amounts).
   - "Eliminar": confirmation. If tipo_registro == "en_app" and there is an initial movimiento_id, offer a checkbox to also revert that initial outlay movement so the money returns to the balance (mirror the Prestamos delete flow). Note that additional aporte/retorno movements remain in Movimientos. Never break the cuadre.
4. "Cerradas" section (history) at the end.
5. Distribution donut: use recharts (already installed) to show monto_invertido by tipo among active investments.

CONFIG — "Inversiones iniciales" section in Configuración
Mirror src/components/PrestamosIniciales.tsx. It registers investments made BEFORE using the app: form with nombre, tipo, monto, fecha, notas. On save it appends an Inversiones row with tipo_registro "inicial", monto_retornado 0, estado "activa", and creates NO movement (does not deduct any balance). These appear on the Inversiones page alongside the others. When the user later registers a return on an "inicial" investment, it DOES create an "inversion_retorno" (real money coming in now).

AFTER FINISHING
Run `npm run build` and make sure it compiles with no errors. Verify by reasoning through these cases:
- Creating an investment reduces the chosen bolsillo and cuenta; the cuadre stays balanced.
- Registering a return increases the chosen bolsillo and cuenta; the cuadre stays balanced.
- The investment movement types never show up as gasto or ingreso in Estadísticas.
- An "inicial" investment does NOT change any balance, only appears in the list and totals.
```
