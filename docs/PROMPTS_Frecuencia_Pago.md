# Pay-frequency generalization — prompts for Claude Code

Run the prompts IN ORDER, one per Claude Code session/turn. After each one: `npm run build`, test in the browser, then commit.
Branch: `feature/frecuencia-pago`.

---

## PROMPT 1 — Period engine + config (no UI yet)

```
Context: this is a React + Vite + TypeScript personal-finance app (UI in Spanish, COP) that stores data in Google Sheets. Read src/lib/calculos.ts (section "Ciclo de quincena"), src/lib/sheets.ts (Config sheet, configInicial, getRows/appendRow/updateRow), src/lib/FinanzasContext.tsx and src/types/sheets.ts before changing anything.

GOAL: the app is hard-wired to a twice-monthly ("quincena") pay cycle. Generalize the "cycle" engine so it works for these pay frequencies, configured by the user: 'quincenal' (twice a month), 'mensual' (monthly), 'semanal' (weekly) and 'libre' (self-employed / income any day). Extra (non-salary) income must keep working in every mode and must NEVER start a new cycle.

REQUIREMENTS

1. Config keys (sheet "Config", key/value). Reuse the existing keys, do not break existing spreadsheets:
   - `ciclo`: 'quincenal' | 'mensual' | 'semanal' | 'libre'. Missing/unknown value => 'quincenal' (current behavior, so existing users are unaffected).
   - `dia_pago`: optional number. For 'mensual' = day of month (1–31, clamped to the month's last day). For 'semanal' = weekday 0–6 (0 = Sunday). Ignored for 'quincenal' and 'libre'.
   - `dias_ciclo`: keep as an optional manual override of the default cycle length; if absent, derive it from `ciclo`.

2. Create `src/lib/ciclo.ts` and move the cycle logic out of calculos.ts into it (re-export from calculos.ts only if that avoids touching many imports; otherwise update the imports). Provide:
   - `type FrecuenciaPago = 'quincenal' | 'mensual' | 'semanal' | 'libre'`
   - `leerConfigPeriodo(config?: ConfigRow[]): { frecuencia; diaPago: number | null; diasCicloOverride: number | null }`
   - `etiquetasPeriodo(frecuencia)` returning `{ singular, plural, articulo, adjetivo }` for UI text, e.g. quincenal => {singular:'quincena', plural:'quincenas', ...}, mensual => 'mes'/'meses', semanal => 'semana'/'semanas', libre => 'periodo'/'periodos' (use 'mes' wording for libre if it reads better; decide and keep it consistent).
   - `diasTipicosCiclo(frecuencia)`: 15 / 30 / 7 / 30 (used only for estimates such as the goals' suggested contribution).
   - `cicloCalendario(hoy, frecuencia, diaPago)`: the fallback cycle when there is no anchor income: quincenal => 1–15 / 16–end of month (the current `cicloQuincenal` behavior); mensual => from `diaPago` to the day before the next `diaPago` (default: calendar month); semanal => from the last `diaPago` weekday (default Monday–Sunday); libre => calendar month.
   - `cicloActual(...)`, `derivarCiclos(...)` keeping the same signatures plus the config, behaving like today BUT:
       a) In 'libre' mode ignore anchor incomes completely and always use `cicloCalendario` (month); `derivarCiclos` returns one cycle per calendar month that has movements (or the last 12 months).
       b) In the other modes, an anchor income is a movement of type 'ingreso' with `es_quincena = TRUE` OR (legacy) whose category name is "Quincena" (case-insensitive). Keep the legacy rule for backward compatibility. Keep the sheet column name `es_quincena` (do NOT rename it; add a doc comment that it now means "main-pay income that starts a cycle, whatever the frequency").
       c) Default end of a cycle with no next anchor must be frequency-aware and correct: quincenal => inicio + 14 days; semanal => inicio + 6 days; mensual => one month after inicio minus one day (calendar-aware, no fixed 30 days). NOTE: the current code does `inicio + dias_ciclo` which makes a 15-day cycle last 16 days — fix this off-by-one.
       d) If today is already past that computed end and no new anchor has arrived (pay is late), the current cycle must stay open: use fin = today (do not return a cycle that ended in the past), so spending-rhythm, reservations and stats keep working until the next pay is registered.
   - `finEstimadoCiclo` / `proximoPagoEstimado(...)` that estimates the next expected pay date (anchor + typical length, or dia_pago); used for display only.
   Keep all existing helpers working (resumenCicloBolsillo, ritmoGastoCiclo, reservasPorBolsillo, etc.) — they only need to receive the config.

3. `aporteSugerido` in calculos.ts (goals): stop hardcoding 15-day quincenas. Rename the result fields `quincenasRestantes` -> `periodosRestantes` and compute with `Math.max(1, Math.ceil(diasRestantes / diasTipicosCiclo(frecuencia)))` using the configured frequency (for 'mensual'/'libre' you may use calendar months). Update every consumer (FinanzasContext.tsx, Metas.tsx) so the project still type-checks; the UI wording change itself comes in the next prompt, just keep the old Spanish text compiling with the renamed field.

4. In src/lib/sheets.ts add `upsertConfig(clave: string, valor: string): Promise<void>`: read the Config rows, update the row if the key exists (updateRow, remember data starts at sheet row 2) or appendRow if not. Config has no `id` column, so do not use updateRowById. Also seed `dia_pago` is NOT needed in `configInicial`; keep `ciclo: 'quincenal'` there for now.

5. Expose in FinanzasContext: `frecuenciaPago`, `etiquetas` (from etiquetasPeriodo) and `ciclo` (the current cycle) so pages don't recompute them. Pass the config into every existing call that builds cycles (reservasPorBolsillo, aporteSugerido, ritmoGastoCiclo...).

6. Tests: the functions in ciclo.ts are pure, so add Vitest as a devDependency (ask me first if you prefer another approach) with `npm run test`, and write tests covering: each frequency's fallback cycle, month-end clamping (31 in a 30-day month, February), anchor-based cycles, late pay (cycle stays open), 'libre' ignoring anchors, the off-by-one fix, and that legacy spreadsheets (no `ciclo` key, category "Quincena") behave exactly as before.

Do NOT touch UI in this step except what is needed to keep the project compiling. Run `npm run build` and `npm run test` at the end and show me the results plus a short summary of files changed.
```

---

## PROMPT 2 — UI: configuration, income form, labels everywhere

```
Context: the period engine in src/lib/ciclo.ts now supports 'quincenal' | 'mensual' | 'semanal' | 'libre' (Config keys `ciclo`, `dia_pago`), exposed through useFinanzas() as `frecuenciaPago`, `etiquetas` and `ciclo`. Now make the UI fully generic. Keep the existing design system (Tailwind classes, dark-mode variants, `Campo`/`Modal` helpers in src/components/ui.tsx) and the Spanish language.

1. Configuración (src/pages/Configuracion.tsx): add a new FIRST card "Frecuencia de pago" (component src/components/FrecuenciaPagoConfig.tsx):
   - Segmented selector with 4 options: Quincenal, Mensual, Semanal, Independiente / ingresos variables (maps to 'libre'), each with a one-line explanation.
   - If 'mensual': numeric "Día de pago" (1–31). If 'semanal': weekday select. Otherwise no extra field.
   - A live preview line: "Tu ciclo actual: <etiqueta> (<inicio> – <fin>)" and, when it applies, "Próximo pago estimado: <fecha>".
   - Save button that calls upsertConfig for `ciclo` and `dia_pago`, then `refrescar()`. IMPORTANT: existing spreadsheets already store `dias_ciclo = 15`, which acts as a manual cycle-length override; when the user changes the frequency, ALSO clear that key (upsertConfig('dias_ciclo', '')) and make sure leerConfigPeriodo treats an empty value as "no override". Also clear `dia_pago` when the new frequency doesn't use it. Show saving/error/success states like the other config cards. Warn (small note) that changing frequency does not rewrite history: past cycles keep being computed from the income dates already marked.

2. RegistrarIngreso.tsx: replace the "Este es mi pago de quincena" checkbox:
   - Label/help text come from `etiquetas` (e.g. "Este es mi pago del mes (inicia un nuevo ciclo)"). 
   - In 'libre' mode hide it entirely (cycles are calendar-based there).
   - Make the semantics clear: unchecked = extra income (it is registered and split normally but does NOT start a cycle). Pre-check it automatically when the selected category is the main-pay one (category named Quincena / Salario / Sueldo / Pago principal), but let the user override.
   - Placeholder of the description field should be generic ("Ej: Pago de diciembre").

3. Replace hardcoded "quincena" wording with `etiquetas`-driven text in: Bolsillos.tsx (speedometer title "Gasto de la quincena" => "Gasto del ciclo"/"Gasto de la <etiqueta>"), Estadisticas.tsx (period options "Quincena actual/anterior" => "<Etiqueta> actual/anterior"; rename the internal PeriodoTipo values to 'cicloActual'/'cicloAnterior'; make 'cicloActual' the default; hide the "Este mes"/"Mes pasado" options only if they are exactly identical to the cycle options is NOT required — keep them), the "Ritmo de gasto (...)" title, Metas.tsx ("Aporta X por <singular>", "(N <plural>)", "Define una fecha objetivo para calcular el aporte por <singular>"), Fijos.tsx (keep the "Quincenal" option for fixed expenses — it is a legitimate bill frequency independent of the user's pay frequency — but make sure nothing else assumes quincenal), and the Spanish comments/docs that mention quincena where they describe generic behavior.

4. Seed data for NEW spreadsheets (src/lib/sheets.ts `categoriasIniciales`): the income categories become 'Salario' and 'Ingreso extra' instead of 'Quincena' + 'Ingreso extra'. The engine must keep recognizing legacy "Quincena" categories. Add 'Salario' (and 'Sueldo', 'Pago principal') to the list of names that auto-check the main-pay checkbox. Existing spreadsheets are NOT modified.

5. Make sure the app works with a spreadsheet that has NO `ciclo` key at all and with one where the user switches modes back and forth.

Acceptance checks (do them and report): `npm run build` passes; grep -ri "quincena" src shows only (a) the legacy-compat code, (b) the 'quincenal' option of fixed expenses / pay-frequency selector, and (c) comments explaining legacy behavior; walk through each of the 4 modes by reading the code paths and list what each screen shows.
```

---

## PROMPT 3 — Dashboard cycle card + faster income entry + first-run setup

```
Context: frequency-agnostic cycles now work end to end. Final polish so the app is pleasant for every kind of user.

1. Inicio.tsx: add a "Ciclo actual" card under the net-worth card showing: cycle label and date range, days left (or "esperando tu pago" when the cycle is open past its estimated end), income received vs spent in the cycle, and the daily-average spend for the 'gasto' bolsillo with the end-of-cycle projection already computed by ritmoGastoCiclo. For 'libre' mode show it as "Este mes" and also show the last-7-days net (income minus expenses) because self-employed users think day by day.

2. Income registration performance: RegistrarIngreso currently does one `appendRow` (one Google API call) per pocket, awaited sequentially, so splitting an income across 5 pockets = 5 calls; that gets painful for people who log income daily. Add `appendRows(hoja, rows[])` to src/lib/sheets.ts that sends all rows in a single values:append request, and use it in RegistrarIngreso (and anywhere else that appends several movements in a loop — grep for loops over appendRow). Keep error handling: if the call fails nothing is written.

3. Config option "Cómo registrar ingresos por defecto" (Config key `reparto_defecto`: 'reparto' | 'completo'), editable in the Frecuencia de pago card, used as the initial mode of the income form. Default 'reparto'. For 'libre' users who just want everything to land in one pocket this saves a tap.

4. First-run onboarding: when the spreadsheet was just created (Config has no `ciclo_confirmado` key), show a one-time modal on Inicio asking "¿Cada cuánto recibes tu dinero?" with the same 4 options, saving `ciclo`, `dia_pago` and `ciclo_confirmado = 'true'`. Existing users who already have data (movements exist) must NOT see it; for them just set the key silently.

5. Update README.md (a short "Frecuencia de pago" section) and the in-repo docs that still describe quincenas as the only mode.

Run `npm run build` and `npm run test`, then summarize the diff.
```

---

# PHASE B — Split salary across several accounts + late pay

Run on a new branch from the current one: `git switch -c feature/pago-dividido`.

## PROMPT 4 — Engine: one salary paid in several parts, flexible pay date

```
Context: read src/lib/ciclo.ts (fechasAnclaPago, cicloActual, derivarCiclos, cicloAtrasado, proximoPagoEstimado) and its tests, plus src/pages/RegistrarIngreso.tsx.

PROBLEM: some users receive ONE salary in TWO parts on different accounts and possibly different days (e.g. part to a bank account on day 30 and part to a food-voucher card on day 2). Today every main-pay income with a distinct date becomes its own cycle anchor, so the second part would wrongly start a new cycle. Also pay often arrives some days after the configured pay day; the app must tolerate that.

1. Anchor clustering. Change fechasAnclaPago so that anchor incomes are grouped into "pay events":
   - Movements sharing the same `grupo_id` always belong to the same pay event.
   - Any anchor whose date is within `ventana` days AFTER the first anchor of the current event joins that event (the event's date = its earliest date). A later anchor beyond the window starts a new event.
   - `ventana` = Config key `ventana_pago_dias` if present and valid, otherwise default floor(diasTipicosCiclo(frecuencia)/3) capped at 7 (quincenal 5, mensual 7, semanal 2). 'libre' mode still ignores anchors.
   - cicloActual / derivarCiclos / resumen helpers must use the event dates, never the raw anchor dates.
   - Add tests: same-day two-account split = one cycle; second part 2 days later = one cycle; second part beyond the window = a new cycle; two parts sharing a grupo_id; legacy data (single anchors) unchanged; quincenal anchors 15 days apart are never merged.

2. Pay-date tolerance. The configured `dia_pago` is only an ESTIMATE. A cycle must never start or end because of the calendar alone when the user has marked real pay incomes; it starts on the date of the real pay event. Add a pure helper `estadoPagoEsperado(movimientos, hoy, categorias, config)` returning `{ fechaEsperada: string | null, diasAtraso: number, estado: 'a_tiempo' | 'en_tolerancia' | 'atrasado' | 'no_aplica' }`:
   - fechaEsperada = next expected pay date after the latest pay event (use dia_pago when set for mensual/semanal, otherwise event date + typical cycle length); null for 'libre'.
   - 'en_tolerancia' while diasAtraso <= ventana, 'atrasado' beyond it. Make sure the already existing "pago atrasado keeps the cycle open (fin = hoy)" behavior still holds in both states.
   - Tests for on-time, 1-day late, beyond-window late, pay registered with a past date (user backfilling the real arrival date), and no ancla yet.

3. Do NOT change any sheet schema in this step. Run `npm run build` and `npm run test`; report results and files changed.
```

## PROMPT 5 — UI: multi-account income, per-account routing, "ya me pagaron"

```
Context: the engine now treats several main-pay incomes close in time as one pay event (see PROMPT 4). Now build the UI and the data support. Keep the existing design system, dark-mode variants and Spanish copy.

1. Income form (src/pages/RegistrarIngreso.tsx):
   a) Replace the single "Este es mi pago..." checkbox with a 3-option selector (radio cards): "Pago principal (inicia un ciclo)", "Complemento de mi pago (otra cuenta, mismo sueldo)", "Ingreso extra". Hidden in 'libre' mode (everything is then a normal income). Mapping: principal => es_quincena = true; complemento => es_quincena = false and `origen = 'complemento_pago'`; extra => es_quincena = false. Pre-check "principal" for the salary categories as before. Accept router state `{ pagoPrincipal: true }` to preselect principal (used by the "Ya me pagaron" button below).
   b) Add a toggle "Me pagan en más de una cuenta": the form shows lines [account, amount]; the total is the sum of the lines; all generated movements share the same `grupo_id` and `fecha`, and carry the same pay type. Validation: at least 2 lines, distinct accounts, every amount > 0.
   c) Distribution per line: if the destination account has a fixed pocket rule (next item) the whole line goes to that pocket as ONE movement; otherwise the line is split by pocket percentages (calcularReparto) with rounding handled as today. Show a per-line preview ("Bono alimentación → Mercado: $X" / "Bancolombia → reparto por %") and a grand-total check. Keep the existing manual reparto editing for the single-account mode only. Write everything with appendRows in ONE call.
   d) Single-account mode must keep working exactly as before, and it should also honor the account's fixed-pocket rule (when set, preselect "Entra completo a un bolsillo" with that pocket).

2. Per-account routing rule. Add a column `bolsillo_fijo_id` at the END of the Cuentas sheet (types in src/types/sheets.ts, HOJAS definition in src/lib/sheets.ts). Meaning: "incomes into this account go entirely to this pocket; empty = split by percentages". Existing spreadsheets must keep working with no migration step: rows without the cell must parse as ''; make sure the header row of existing sheets gets the new column (check how/when sincronizarEncabezados runs and make it run safely once on app start if needed, without touching data). Add the field to src/components/CuentasConfig.tsx ("Los ingresos a esta cuenta van completos a: [Repartir por %, or a pocket]") and to every place that constructs a CuentaRow (grep for CuentaRow/`saldo_inicial` in components, pages and sheets.ts seed data).

3. "Ya me pagaron" flow. In src/components/CicloActualCard.tsx use estadoPagoEsperado: 
   - 'en_tolerancia': soft message "Tu pago esperado era el <fecha>; suele tardar unos días." 
   - 'atrasado': amber message with the days of delay. 
   - In both cases show a primary button "Ya me pagaron" that navigates to /ingreso with state `{ pagoPrincipal: true }`. The card keeps showing the open cycle meanwhile (nothing breaks while waiting).

4. Config: in FrecuenciaPagoConfig add an optional advanced field "Días de tolerancia para pagos divididos o atrasados" (Config key `ventana_pago_dias`, empty = automatic). Default hidden under an "Opciones avanzadas" disclosure.

5. Extra: Movimientos list — show a small badge "Complemento" on movements with origen 'complemento_pago' and group the rows of the same grupo_id visually if that is cheap; skip if it requires a big refactor and tell me.

Acceptance: `npm run build` and `npm run test` pass; walk through these scenarios by reading code paths and report each result: (A) monthly salary 100% to Bancolombia, one income; (B) salary split Bancolombia + Bono (Bono routed to Mercado) on the same day; (C) bono part registered 3 days later as "Complemento"; (D) both parts marked "Pago principal" 3 days apart (must stay ONE cycle); (E) pay late by 4 days: card shows the message and the cycle stays open; (F) existing sheet without `bolsillo_fijo_id` column.
```

---

# PHASE C — Changes of work situation (new job, no fixed income, freelance)

Run on a new branch from the current one: `git switch -c feature/cambio-situacion`.

## PROMPT 6 — Engine: effective-dated pay-frequency history

```
Context: read src/lib/ciclo.ts, src/lib/ciclo.test.ts, src/lib/sheets.ts (upsertConfig), src/lib/FinanzasContext.tsx and src/components/FrecuenciaPagoConfig.tsx.

PROBLEM: the pay frequency is a single global value (Config key `ciclo`, plus `dia_pago`, `ventana_pago_dias`, `dias_ciclo`). When the user changes job (monthly -> biweekly), loses the fixed income, or becomes self-employed, the new value is applied retroactively to history: past cycles get the wrong labels, tolerance window and default length. We need an effective-dated history of "pay regimes".

1. Data model (NO new sheet, NO schema change): store the history in Config under key `historial_ciclo` as a JSON string array, sorted by `desde`:
   [{ "desde": "yyyy-mm-dd", "ciclo": "quincenal|mensual|semanal|libre", "dia_pago": number|null, "ventana_pago_dias": number|null, "nota": string }]
   - Missing/invalid JSON or empty array => behave exactly as today using the legacy keys (`ciclo`, `dia_pago`, ...). Never throw on malformed JSON; ignore invalid entries.
   - Keep the legacy keys as a MIRROR of the regime effective today, so old code paths and old spreadsheets keep working: whenever history is saved, also upsert `ciclo`, `dia_pago`, `ventana_pago_dias` for the regime in force today.
   - Entries may be dated in the future (new job starts next month): they take effect when their date arrives.

2. Engine (src/lib/ciclo.ts):
   - `regimenEn(config, fecha: string): { frecuencia; diaPago; ventana; diasCicloOverride }` returns the regime in force on a date (the latest entry with desde <= fecha; before the first entry use the first entry's values; with no history use the legacy keys).
   - `leerConfigPeriodo(config)` keeps working and means "regime today".
   - Every cycle returned by cicloActual / derivarCiclos gets a `frecuencia` field (the regime at the cycle's start date) so the UI can label each past cycle correctly ("quincena" vs "mes").
   - Anchor grouping (pay events) uses the tolerance window of the regime in force at the FIRST anchor of the event.
   - Default end of a cycle uses the regime at its start, but a cycle never extends past the day before the next regime change; the first cycle of a new regime starts on its `desde` date unless a real pay event of the new regime happens earlier... in that case the pay event date wins. For a new 'libre' regime, cycles are calendar months, the first one starting on `desde`.
   - `libre` regime: anchors dated inside it are ignored (as today); anchors dated in other regimes still count.
   - Helpers to manage the history: `leerHistorial(config)`, `agregarRegimen(historial, entrada)` (replaces an entry with the same `desde`), `quitarRegimen(historial, desde)`, `serializarHistorial(historial)`. The first time an entry is added to a spreadsheet with no history, automatically seed a first entry `desde: '1900-01-01'` from the current legacy keys, so the past keeps the regime it had.
   - Tests: no history = legacy behavior unchanged; monthly -> quincenal switch keeps old monthly cycles labeled monthly and new ones quincenal; switch to libre mid-cycle closes the previous cycle the day before; future-dated regime; malformed JSON; two-part pay events in each regime; late pay across a regime change.

3. sheets.ts: add `guardarHistorialCiclo(historial)` that writes `historial_ciclo` and the legacy mirror keys through upsertConfig (including clearing `dias_ciclo` when the regime changes, as FrecuenciaPagoConfig already does today).

4. FinanzasContext: expose `historialCiclo`, and keep exposing `frecuenciaPago`/`etiquetas` for the regime in force today. Do not change any page UI in this step except what is needed to compile.

Run `npm run build` and `npm run test`; report results and files changed.
```

## PROMPT 7 — UI: "Cambió mi situación" wizard, autonomy (runway) card, income by source

```
Context: the engine now has an effective-dated regime history (PROMPT 6). Build the user-facing parts. Keep the existing design system, dark-mode variants and Spanish copy.

1. Wizard "Cambió mi situación laboral" (new card in Configuración, above or inside "Frecuencia de pago", component src/components/CambioSituacion.tsx). Options as cards:
   - "Empecé en un nuevo trabajo" -> choose frequency (quincenal / mensual / semanal), día de pago when applicable, and "¿Desde qué fecha?" (default today; future dates allowed).
   - "Ya no tengo un ingreso fijo" -> regime 'libre' from a date.
   - "Ahora soy independiente / ingresos variables" -> regime 'libre' from a date.
   - Optional free-text "nota" (e.g. "Empresa X").
   Saving calls agregarRegimen + guardarHistorialCiclo, refreshes, and shows a confirmation that explains in one sentence what changes from that date and that the past is untouched.
   Below the wizard, list the history ("Desde 01 ene 2025 · Quincenal", "Desde 15 dic 2026 · Mensual · Empresa X") with a delete button per entry (confirm first; the first/base entry can be edited but not deleted if it is the only one).
   The existing FrecuenciaPagoConfig card must keep working: saving there changes the regime from today (it should go through the same history functions so nothing is lost), and its text should point to the wizard for dated changes.

2. Autonomy ("¿Cuánto me alcanza?") card on Inicio (src/components/AutonomiaCard.tsx). Show it when the regime today is 'libre', OR the expected pay is overdue by more than 2x the tolerance window (estadoPagoEsperado), OR Config key `mostrar_autonomia` = 'true' (add a checkbox for it under "Opciones avanzadas" in the frequency card).
   Content:
   - Available money = liquid total of ACTIVE accounts (cuentas) minus the balances of pockets of type 'meta' and minus current reservations for fixed expenses (reservasPorBolsillo); let a small toggle include/exclude the goal pockets.
   - Average monthly spend = total 'egreso' movements (transfers/adjustments/loans/investments excluded) of the last 90 days, scaled to 30 days; if there are fewer than 90 days of data, scale what exists and say "estimado con pocos datos".
   - Committed monthly spend = sum of active fixed expenses normalized to a month (mensual x1, quincenal x2, semanal x52/12, anual /12).
   - Show "Te alcanza para X meses al ritmo actual" (available / average) and "X meses solo cubriendo gastos fijos" (available / committed), with a progress-style bar and a short neutral tone (no alarmism; amber below 3 months, red below 1).
   - Put the computing logic in a pure, tested function in src/lib/calculos.ts (or a new src/lib/autonomia.ts) with unit tests: no spend data, few days of data, goal pockets excluded, annual/weekly fixed expense normalization, zero spend (infinite -> show "sin gastos registrados").

3. Bolsillos velocímetro in 'libre' regime (and whenever the cycle has no income): instead of "sin presupuesto", compare the month's spend of the 'gasto' pocket with the average of the previous 3 months and say so in plain words ("Llevas $X este mes; tu promedio de los últimos 3 meses es $Y").

4. Estadísticas: add "Ingresos por categoría" (same style as the existing expenses-by-category chart) for the selected period, so a user can compare income from different sources/employers when they use one income category per source (e.g. "Salario Empresa A", "Freelance"). Do NOT add a new column to Movimientos for this.

5. Labels per cycle: wherever a past cycle label is shown (Estadísticas period lists, Bolsillos, Metas), use the cycle's own `frecuencia` for wording instead of today's regime.

6. README: short section "Cambios de trabajo o de ingreso".

Acceptance: build + tests pass. Walk through and report: (a) monthly user switches to quincenal on a future date; (b) user loses fixed income and switches to libre: autonomy card appears with sensible numbers; (c) user returns to a monthly job 4 months later; (d) old spreadsheet with no `historial_ciclo` key; (e) malformed `historial_ciclo` value.
```

---

# PHASE D — Debts module ("Deudas": money I owe)

Run on a new branch from the current one: `git switch -c feature/deudas`.
Mirror the existing "Préstamos" module (money owed TO me) but in the opposite direction. Read PROMPTS_Modulo_Prestamos.md, src/pages/Prestamos.tsx, src/components/PrestamosIniciales.tsx, src/lib/calculos.ts (loan movement types, estadoPrestamo, totalPorCobrar), src/lib/FinanzasContext.tsx, src/pages/Movimientos.tsx and src/pages/EditarMovimiento.tsx first, and reuse their patterns, components and visual style.

## PROMPT 8 — Data model and engine

```
Add the data model and calculation engine for a "Deudas" module (money I owe to other people).

1. New sheet "Deudas" (the sheet is created automatically for existing spreadsheets by sincronizarEncabezados; verify that this is true and that nothing else is needed). Columns, in this order:
   id | acreedor | monto | fecha_deuda | fecha_vencimiento | monto_pagado | estado | tipo_registro | movimiento_id | notas
   - acreedor: who I owe.
   - estado: 'pendiente' | 'parcial' | 'pagada' (stored), plus a calculated 'vencida' state like estadoPrestamo does.
   - tipo_registro: 'en_app' (I received money now: there is a movement 'deuda_recibida' linked through movimiento_id) | 'inicial' (I already owed it before using the app, or no cash entered: NO movement is created).
   Add DeudaRow to src/types/sheets.ts, the HOJAS definition and RowPorHoja in src/lib/sheets.ts, and Deudas to the Promise.all in FinanzasContext.

2. Two new movement types, added everywhere movement types are handled (TipoMovimiento, aplicarMovimiento, deltaTotalCuentas, deltaBolsillo and any other switch over tipo; grep for 'prestamo_otorgado' to find every place):
   - 'deuda_recibida': ADDS the amount to the pocket (bolsillo_id) and the account (cuenta_id)  [I borrowed money].
   - 'deuda_pagada': SUBTRACTS the amount from the pocket and the account  [I paid down a debt].
   Both affect balances and keep the cuentas = bolsillos reconciliation, but they must NOT count as income or expense: exclude them from totalesPeriodo, gastoPorCategoria, gastoPorBolsillo, ingresoPorCategoria, the ritmo de gasto and the autonomy average spend (check each; most only count 'ingreso'/'egreso' already, verify instead of assuming). Add labels/colors for both in Movimientos.tsx next to the loan ones, and make sure EditarMovimiento does not let the user break the link between a debt and its movement (do whatever Préstamos does for loan movements; if it does nothing, make debt movements read-only there with a message pointing to the Deudas page).

3. Pure functions in src/lib/calculos.ts (or a new src/lib/deudas.ts) with unit tests:
   - `montoPendienteDeuda(d)`, `estadoDeuda(d, hoy)` ('pagada' | 'vencida' | 'parcial' | 'pendiente', same rules as loans), `totalPorPagar(deudas)`.
   - `abonoConIntereses(montoPagado, intereses)` returning `{ capital, intereses }` and rejecting intereses > montoPagado or negatives (the interest part of a payment is a REAL expense, the capital part reduces the debt).
   - `patrimonioNeto(totalLiquido, totalPorCobrar, totalPorPagar)` = liquid + owed to me − I owe (informational only; never mixed into balances or the cuadre).

4. FinanzasContext: expose `deudas` (with calculated `pendiente` and `estado`) and `totalPorPagar`.

Tests: a debt of 500000 with 120000 paid => pending 380000 and state 'parcial'; overdue detection; 'pagada' when fully paid; interest split; balances and cuadre stay consistent after 'deuda_recibida' and 'deuda_pagada' movements; neither type appears in totalesPeriodo.
Run `npm run build` and `npm run test` and report results and files changed.
```

## PROMPT 9 — Page, initial debts, abonos with optional interest, integration

```
Build the user-facing "Deudas" module. Same visual style, dark-mode variants and Spanish copy as Préstamos.

1. Page "Deudas" (route /deudas, nav item label 'Deudas' / short 'Deudas', icon IconDeudas (create one in icons.tsx in the same style as the others)). The nav already has many items: keep it usable on mobile (compact / horizontal scroll like it does today).
   Top: highlighted "Debes $X" (totalPorPagar) and counts of pending/overdue debts.

2. "+ Deuda" form: acreedor, monto, fecha de la deuda (today), fecha de vencimiento (optional), notas. A switch "¿Recibiste el dinero ahora?":
   - YES (tipo_registro 'en_app'): choose destination account and destination pocket (default the 'gasto' pocket; show the pocket list), create a 'deuda_recibida' movement (money comes in) and the Deudas row with movimiento_id.
   - NO (tipo_registro 'inicial'; e.g. I bought on credit or it already existed): create only the Deudas row, no movement, no balance change. Explain this in one line under the switch.
   Write the movement and the row coherently; if the second write fails, tell the user clearly and do not leave a silent mismatch (same approach as Préstamos).

3. Debt cards: acreedor, total, paid, remaining, due date, progress bar, status badge (Pendiente / Vencida in red / Parcial in amber / Pagada in green) and buttons "Registrar abono", "Editar", "Eliminar". Paid debts go to a collapsed "Pagadas" history section.

4. "Registrar abono": amount (default = remaining; cannot exceed remaining), source account and source pocket (show available balance; warn but allow continue on overdraft like the expense form does), date, and an OPTIONAL field "De este pago, ¿cuánto son intereses?". On confirm, in one appendRows call: a 'deuda_pagada' movement for the CAPITAL part and, if interest > 0, an 'egreso' movement for the interest part (same account and pocket, category "Intereses" — create that expense category on the fly if it does not exist, or leave it uncategorized if creating categories on the fly is awkward; tell me which you did). Increase monto_pagado by the capital part only and update estado. Both movements share a grupo_id.

5. Edit (acreedor, monto, dates, notas; do not allow lowering monto below monto_pagado). Delete: confirm; for 'en_app' debts offer "also reverse the movements" (received money and abonos) vs "only delete the record"; never leave the cuadre broken.

6. Configuración: card "Deudas iniciales" (component DeudasIniciales.tsx, like PrestamosIniciales): register debts I already had before using the app (tipo_registro 'inicial', no movement). They show in the Deudas page too.

7. Inicio: a "Debes $X" card (max 3 debts, highlight overdue, link to /deudas) with the label "No descontado de tu saldo". Also, when there are debts or loans, show an informational line "Patrimonio neto = $Y (líquido + te deben − debes)" using patrimonioNeto, clearly separate from the real liquid balance.

8. Estadísticas: show "Pagos a deudas" (sum of 'deuda_pagada' in the selected period) as a separate informational figure next to the income/expense totals, WITHOUT adding it to expenses.

9. README: short "Deudas" section.

Acceptance (walk through and report each): (a) I borrow 300000 and receive it into Bancolombia / Gastos: balances go up, cuadre ✓, "Debes" shows 300000, income/expense totals unchanged; (b) abono of 100000 with 20000 interest: debt drops by 80000, balances drop by 100000, interest appears as an expense of 20000; (c) pay the rest: state 'pagada' and it moves to history; (d) initial debt created in Configuración: balances unchanged; paying it later does reduce balances; (e) delete an 'en_app' debt with "reverse movements": balances return to the starting point; (f) existing spreadsheet without a Deudas sheet works and the sheet gets created.
Run `npm run build` and `npm run test` and report results and files changed.
```

---

# PHASE E — Full audit (read-only) — run with Opus

Branch: `git switch -c feature/auditoria`. In Claude Code run `/model` and pick Opus. The only file this prompt may create is AUDITORIA.md.

## PROMPT 10 — Exhaustive audit: technical, functional and UX

```
You are auditing "Mis Finanzas", a personal-finance web app (React 18 + Vite + TypeScript + Tailwind + Recharts, UI in Spanish, COP). It has NO backend: the data lives in a Google Sheets file created in each user's own Google Drive, accessed from the browser with a Google OAuth token (scope drive.file). It is deployed as a static site. The owner wants it to be easy, fast and pleasant for ANY new user, including the very first setup. Read README.md and the PROMPTS_*.md files for history and intent.

RULES
- This is a READ-ONLY audit. Do NOT modify any source file, do not commit, do not install anything. The only file you create is AUDITORIA.md in the repo root.
- Never touch the owner's real spreadsheet. Never type credentials. If you need to see the running app, start the dev server (`npm run dev`), open it in the browser, and ask me to sign in myself with the TEST Google account; then explore only that account's fresh data. If I have not signed in, continue with the static audit and mark the live parts as "not verified live".
- Back every finding with evidence: file path and line (e.g. src/pages/Inicio.tsx:120), or what you saw on screen. Do not report vague impressions. Separate "verified" from "suspected".
- You may use parallel read-only sub-agents to cover areas at the same time, but you are responsible for reading the key files yourself and for the final consistency of the report.

AREAS TO COVER (all of them, thoroughly)

A. First-run experience (highest priority). Walk the whole path of a brand-new user: Login screen -> Google consent -> spreadsheet creation -> first screen -> what they must configure (frequency, accounts, pockets and percentages, categories, opening balances, initial loans/debts/investments) -> first income -> first expense. Judge: is it obvious what to do first? Is there a guided order or just a long Configuración page? Are defaults sensible for a non-Colombian or non-religious user (the seed has pockets named Diezmo/Ofrenda and bank "Bancolombia")? Are error states, empty states and explanations clear? Propose a concrete guided-setup design (steps, what each step asks, what can be skipped, sensible templates such as "simple", "50/30/20", "con ahorro e inversión"), and what the app should look like on day 1 with zero data.

B. Daily flows. Taps/fields needed to register an expense, an income, a transfer, a fixed-expense payment, a loan/debt payment. Defaults, validation messages, keyboard behavior on mobile (inputMode, numeric formatting), speed of feedback after saving, undo options, editing/deleting mistakes.

C. Technical: performance and data layer. Count the Google API calls per user action (every save triggers a full reload of ~11 sheets?). Look for N+1 patterns, sequential awaits that could be batched, missing caching, whole-sheet reads, re-renders and useMemo gaps, bundle size and code splitting (build output shows a ~458 kB main chunk), loading and skeleton states, behavior with thousands of movements. Concurrency and consistency risks: two tabs or two devices writing at once, row-number based updates (updateRow by index) that can overwrite the wrong row after a concurrent delete, multi-step writes that can leave partial state, retry/offline behavior, token expiry mid-operation.

D. Technical: security and privacy. Token storage in localStorage, OAuth scope choices, what is sent where, XSS surfaces (rendering of user text), CSP/headers in vercel.json, dependency vulnerabilities (`npm audit`: classify which are actually reachable in a browser app and which are dev-only), secrets in the repo, googleConfig.ts exposure, the Google consent/test-user limitation (100 users) and the publishing/verification implications if the app is shared widely.

E. Functional correctness. Re-verify the financial logic: balance engine, reconciliation (cuentas = bolsillos), cycle engine (ciclo.ts), pay events, regime history, reservations for fixed expenses, goals, loans, debts, investments, statistics aggregations, date/timezone handling (new Date vs ISO strings, UTC off-by-one), rounding, negative balances, deleting entities that are referenced by movements (accounts, pockets, categories), editing a movement that belongs to a group. Look for inconsistent rules between screens (the same number computed in two ways). Check the unit tests: what is covered, what important logic has no tests.

F. UX, copy and design consistency. Navigation (how many menu items, mobile bottom bar), page titles, wording consistency and jargon ("bolsillos", "cuadre", "ciclo", "régimen"), empty states, confirmations vs undo, destructive actions, success/error feedback, loading states, dark mode contrast, touch target sizes, forms layout, charts readability, tooltips/help texts. Compare against what an average non-technical user expects from a finance app.

G. Accessibility and mobile. Labels on inputs, focus order, keyboard use, aria roles for modals/tabs/toggles, color-only meaning, contrast ratios, viewport/safe-area, small-screen overflow, PWA options (manifest, installability, icons, offline shell).

H. Maintainability. Duplicated components/logic (e.g. the repeated MovimientoRow construction with every field), oversized files (Inversiones.tsx 1100+ lines, etc.), type safety gaps, dead code, inconsistent naming, missing lint, documentation gaps, repo hygiene (tracked build artifacts such as tsconfig.app.tsbuildinfo, the PROMPTS files, PDFs in the root).

DELIVERABLE: AUDITORIA.md in Spanish, structured as:
1. Resumen ejecutivo (10 lines max): overall state, top 5 risks, top 5 quick wins.
2. Findings table: ID | Area (A–H) | Severity (Crítico / Alto / Medio / Bajo) | Evidence (file:line or screenshot description) | Problem | Recommended fix | Effort (S/M/L) | Verified or suspected.
3. "Experiencia de primera vez": the current flow described step by step with its friction points, and your proposed redesigned onboarding (screens, copy in Spanish, templates, defaults). Include a simple text wireframe of each step.
4. "Plan de mejoras por fases": group the fixes into phases that can each be done by a developer agent in one session (max ~6 related fixes per phase), ordered by impact/effort, each with acceptance criteria and the files involved. Phase 1 must be the quick wins that need no schema or data change.
5. "Riesgos para los datos existentes": anything in your proposals that could affect a user's existing spreadsheet, and how to avoid it.
6. "Lo que está bien": things worth keeping.

Be critical and concrete. Prefer fewer, well-evidenced findings over a long list of generic advice. When done, print a short summary in chat (not the whole report) and run `npm run build` and `npm run test` once to confirm the baseline state, reporting the results.
```

---

# PHASE F — Improvements from AUDITORIA.md

One branch per phase: `git switch -c feature/mejoras-faseN`. Findings are referenced by the IDs used in AUDITORIA.md (read it first).

## PROMPT 11 — Phase 1: quick wins (no schema or data changes) — Sonnet is fine

```
Read AUDITORIA.md (sections 2 and 4) and implement ONLY "Fase 1" of the plan: findings A-03 + E-08, B-01, E-01 + E-02, F-02, G-05, B-04, B-05. Do not touch anything else, do not refactor unrelated code, and do not change any sheet schema or existing data.

1. A-03 + E-08 — default pocket for a new expense (src/pages/RegistrarEgreso.tsx): when a category is selected and it has `bolsillo_default_id` pointing to an ACTIVE pocket, preselect that pocket (the user can still change it). With no category default, preselect the active pocket with tipo === 'gasto'; only then fall back to the first pocket. Never override a pocket the user already chose manually in this form.

2. B-01 — editing a fixed expense (src/pages/Fijos.tsx): only recompute `proximo_pago` when the frequency or the day changed. Renaming it or changing amount/pocket/category/active must keep `proximo_pago` and `ultimo_pago` untouched (an overdue bill must stay overdue).

3. E-01 + E-02 — linked movements (src/pages/Movimientos.tsx, src/pages/EditarMovimiento.tsx): create a small pure helper `movimientoEnlazado(m)` (new file src/lib/enlaces.ts) returning `{ enlazado: boolean, destino?: '/deudas' | '/prestamos' | '/inversiones' | '/fijos' | '/metas', motivo?: string }`. A movement is linked when its tipo starts with 'deuda_', 'prestamo_' or 'inversion_', or it has a `gasto_fijo_id`, or its `origen` starts with 'abono_deuda:'. Look at how Metas contributions and any other module write movements (grep origen:) and include them if they update another record. For linked movements: hide/disable "Borrar" and "Editar" in Movimientos and show a short explanation with a link to the owning page; also guard the /movimientos/:id edit route so typing the URL cannot bypass it. Exception to decide by reading Fijos.tsx and reporting what you did: if the Fijos page has no way to undo a payment, DO NOT leave the user stuck: allow deleting a fixed-expense payment movement ONLY together with restoring that fixed expense's `ultimo_pago` and `proximo_pago` coherently (ultimo_pago = date of the previous payment movement of that fixed expense or empty; proximo_pago = the due date that payment had covered). If you cannot do this safely, keep it blocked and say so in your report. For grouped incomes (same grupo_id) keep Edit allowed but show a notice that only this portion changes. Add unit tests for movimientoEnlazado.

4. F-02 — modals (src/components/ui.tsx and the other inline modal copies listed in G-01): they must render above the bottom navigation on mobile (z-50 or higher than the bar, ideally via a portal to document.body). Do not rewrite the modal for accessibility yet (that is Phase 6); only fix stacking, and make `Modal` in ui.tsx close on Escape as a cheap bonus.

5. G-05 — index.html viewport meta: add `viewport-fit=cover`.

6. B-04 — success feedback: show the success message after a transfer (Cuentas page must read `okMsg` from router state like Movimientos does and clear it from history state so it does not reappear), and after paying a fixed expense show a visible confirmation. After paying a fixed expense opened from Inicio ("Registrar pago"), return the user to where they came from if that is straightforward; otherwise leave navigation as is and tell me.

7. B-05 — Enter submits: wrap the fields of RegistrarEgreso, RegistrarIngreso, TransferirCuenta and the Fijos create/edit/pay modals in a real <form onSubmit> with the primary button type="submit" (secondary buttons stay type="button"). Make sure double submit is impossible (button disabled while saving) and validation still blocks invalid saves.

Run `npm run build` and `npm run test`; restore tsconfig.app.tsbuildinfo with git checkout if the build modifies it. Report: results, files changed, how each acceptance point below was verified, and anything you decided differently.

Acceptance: a new expense uses the category's pocket or the 'gasto' pocket; renaming an overdue fixed expense keeps it overdue; in Movimientos, debt/loan/investment/fixed-payment movements cannot be deleted or edited directly and point to their page; modal is above the bottom bar at 375x667; Enter saves in the registration forms; transfer and fixed-payment show a confirmation; build and tests green.
```

## PROMPT 12 — Phase 2: write integrity — USE OPUS (/model)

```
Read AUDITORIA.md (sections 2, 4 and 5) and implement ONLY "Fase 2": findings C-03, C-04, C-06, C-07, A-09 and C-10. The app stores everything in the user's own Google Sheets and this phase protects that data, so be conservative: no schema changes, no change to how values are serialized, no change to existing data. Do NOT implement the performance items (C-05, C-08, B-02) — they belong to Phase 3.

SAFETY RULES
- Never run anything against a real spreadsheet and never ask me to. All verification is by unit tests with a mocked `fetch` (vitest, node environment: use vi.stubGlobal('fetch', ...)). If sheets.ts needs a tiny test hook to set the spreadsheet id and token, add it, but keep it inert in production.
- Writes must never be retried blindly: a retried `append` can duplicate a row. Retry policy: GET requests on network errors, 429 and 5xx (max 3 attempts, exponential backoff with jitter); write requests ONLY on 429 (Google rejected it before processing) and on the existing 401 token refresh. Add an AbortController timeout of 20 s per request; on timeout of a WRITE, do not retry: raise a clear error saying the save may or may not have happened and asking the user to check before retrying.

1. C-07 (do this first, everything else builds on it) — src/lib/sheets.ts HTTP layer: implement the retry/timeout policy above, detect offline (navigator.onLine === false => immediate friendly error), and replace raw Google error JSON in user-facing errors by human Spanish messages ("Sin conexión", "Google tardó demasiado en responder", "Demasiadas solicitudes, intenta de nuevo en unos segundos", "No tienes permiso para esta hoja", "La hoja no existe o fue movida a la papelera"), keeping the technical detail available in the Error's `cause` or a `detalle` property for the Diagnóstico page.

2. C-06 — optimistic-concurrency guard for row updates/deletes by id (updateRowById, deleteRowById, deleteRowsByIds, upsertConfig, guardarHistorialCiclo and any other function that computes a row number from a previous read): right before the PUT/delete, re-read the id cell of the target row (column A, or `clave` for Config) and verify it still holds the expected id; if not, re-locate once; if it still cannot be located or is ambiguous, throw a specific error ("Los datos cambiaron en otro dispositivo, recarga la app"). For multi-row deletes keep the descending-order rule. Unit tests: row moved between read and write is not overwritten; row deleted by someone else raises the specific error; normal path still works with the minimum number of calls.

3. C-03 — src/components/SaldosIniciales.tsx: stop reading sheets by itself and stop keeping row numbers from mount time. Take pockets and accounts from useFinanzas() (the store), and write only the `saldo_inicial` field of each changed row, located by id at save time. Add to sheets.ts a function `actualizarCamposPorId(hoja, cambios: { id: string; valores: Partial<Row> }[])` that reads the sheet ONCE, locates every id, and writes only the changed cells in ONE `values:batchUpdate` call (so saving 7 balances becomes 1 read + 1 write instead of 2 reads + 7 sequential PUTs), with the same re-verification guard as item 2. Make sure that deleting or renaming a pocket on the same page and then saving balances can no longer resurrect or overwrite anything: test it. Also warn before saving when accounts and pockets do not reconcile, but still allow it.

4. C-04 — compensation helper. Look at how src/pages/Deudas.tsx already compensates failed multi-step saves (and src/lib/deudas.ts) and extract a generic helper in a new src/lib/transacciones.ts: `ejecutarConCompensacion(pasos: { nombre: string; hacer: () => Promise<void>; deshacer?: () => Promise<void> }[])` that runs the steps in order and, if one fails, runs the `deshacer` of the completed steps in reverse order, never throwing from the compensation itself, and finally throws a typed error that says which step failed, whether the rollback fully succeeded, and (if not) exactly what remains to be fixed by hand. Generate all ids BEFORE the first attempt so a retry after a clean rollback is safe. Refactor Deudas.tsx to use it WITHOUT changing its behavior, then apply it to the multi-step saves listed in the audit: Fijos.tsx (pay a fixed expense), Prestamos.tsx (lend, repayment, delete with revert), Inversiones.tsx (create, return, close, delete), Metas.tsx (contribution/withdrawal and goal create/delete flows) and BolsillosConfig.tsx (delete with balance transfer). For each flow state in your report: the steps, what `deshacer` does for each, and any step that cannot be undone. Unit tests for the helper: failure in the first, middle and last step; failing rollback; no partial state.

5. A-09 — bootstrap (src/lib/sheets.ts, crearArchivo/inicializarDatos): save the new spreadsheet id to localStorage immediately after the file is created, BEFORE seeding. Make the seeding idempotent and resumable: if the file exists but its sheets are empty/missing seed data (no pockets/accounts/categories/config rows), complete the seed on the next start instead of creating another file; never seed a sheet that already has data rows. Existing users' sheets must be unaffected (test: a sheet with data is never touched by the seeding path).

6. C-10 — on logout (AuthContext cerrarLocal) clear the module state in sheets.ts (spreadsheetId, usuarioActualId, sheet-id map) through an exported reset function, and make DataProvider drop its own spreadsheetId when the user id changes or becomes empty. Test: login as A, logout, login as B does not reuse A's spreadsheet id.

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report: results, files changed, the retry matrix you implemented, each flow converted to the helper with its steps/rollbacks, and anything you decided differently or could not do safely. Do not start Phase 3.
```

## PROMPT 13 — Phase 3: session and performance — USE OPUS (/model)

```
Read AUDITORIA.md (sections 2, 4 and 5) and implement ONLY "Fase 3": findings C-01, C-02, C-05 together with C-08, B-02, C-11 and C-12. Phase 2 (write integrity, retries, ErrorApi, compensation helper, id guard) is already merged in this branch: reuse it, do not redo it. No schema changes and no change to how values are WRITTEN (keep valueInputOption RAW and the current serialization). Verification is by unit tests with the fake Google server in src/lib/pruebas/googleFalso.ts and mocked timers; never use a real spreadsheet.

1. C-01 — single-flight token refresh. Today every concurrent 401 triggers its own refresh, GIS rejects the earlier pending request ("reemplazada") and the catch logs the user out. Implement ONE shared in-flight refresh promise used by sheets.ts (registrarRefrescador callback), AuthContext (timer-based refresh) and googleAuth.solicitarToken (if a request of the same kind is already pending, return that same promise instead of rejecting it). A rejection caused by "replaced by a newer request" must never log the user out. Tests: 10 parallel GETs all receiving 401 produce exactly 1 refresh and all succeed with the new token; a failed refresh produces a single 'sesion' error, not 10.

2. C-02 — never lose the user's context when the silent refresh fails. The GIS token model may block its popup when it is not triggered by a user gesture, and phone timers freeze in the background. Change the failure path: do NOT call cerrarLocal(); keep the user, the loaded data and any half-filled form, set an `sesionExpirada` state in AuthContext and show a non-blocking banner at the top of the app: "Tu sesión de Google venció. Toca para reconectar" with a button that requests a token INSIDE the click handler (so the popup is allowed). After reconnecting, retry nothing automatically except refreshing the data. While the session is expired, write attempts must fail fast with the friendly 'sesion' error and NOT consume retries. Also refresh proactively when the tab becomes visible again (visibilitychange) if the token is expired or about to expire. Keep the existing 'Login' screen for the case where there never was a session. Document in a comment the real constraint (no refresh tokens in the browser-only flow).

3. C-05 + C-08 — read all data with ONE request. Replace the 10 parallel `getRows` calls in FinanzasContext.refrescar by a single `values:batchGet` for all sheets (ranges = sheet names), with valueRenderOption=UNFORMATTED_VALUE. Because unformatted reads can return real numbers/booleans instead of strings, make parseCelda tolerant: numbers accept number or numeric string (strip nothing else), booleans accept true/'TRUE', and STRING columns (ids, dates, free text) must ALWAYS be coerced with String() so an id like "12345" or a date never becomes a number. Add a warning (console.warn once per sheet, aggregated, plus a counter exposed to Diagnóstico) when a numeric cell cannot be interpreted, instead of silently turning it into 0. Keep `getRows(hoja)` working for the places that still read a single sheet (implemented on top of the same code path). Cache the id→row index per sheet and invalidate it on every write through sheets.ts so repeated updates do not re-download whole sheets (the Phase 2 guard that re-reads the id cell before writing must stay). Tests with the fake server: numbers stored as text and as real numbers both parse; an id that looks numeric stays a string; a formatted-looking value ("1.500.000") raises the warning and yields 0 exactly as before but visibly; batchGet count per refresh = 1.

4. B-02 — optimistic UI for the daily flows (RegistrarEgreso, RegistrarIngreso, TransferirCuenta, and delete/edit in Movimientos): after the write call SUCCEEDS, patch the in-memory store immediately (add/remove/replace the movement rows locally), navigate right away, and run the full refresh in the background to reconcile. If the write fails nothing is patched and the user sees the friendly error. Expose in FinanzasContext small helpers for local patches (e.g. agregarMovimientosLocal, quitarMovimientosLocal, reemplazarMovimientoLocal) and a `refrescar({ enSegundoPlano: true })` that does not show full-screen loading. Never patch the store before the write succeeded.

5. C-11 — FinanzasContext: memoize the provider `value` (useMemo with the right dependencies) so consumers do not re-render on every parent render; replace the scattered `new Date()` inside useMemo by a shared `hoy` state that updates at local midnight and on visibilitychange, so cycles, reservations and due dates change when the day changes with the app left open. Also parse the cycle history once per config (C-13) instead of in every regimenEn call if it is a small change.

6. C-12 — code splitting: React.lazy for every page except Inicio (and Login), with a light Suspense fallback; `manualChunks` in vite.config.ts for react/react-dom/react-router and for recharts. Fix the import order problem in router.tsx. Target: main chunk below 250 kB (report the actual before/after sizes).

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report: results, files changed, the call counts per action before/after (open app, save expense, edit movement) measured with the fake server, bundle sizes, and anything you decided differently or could not verify without a live session (list those explicitly so I can test them with the test Google account).
```

## PROMPT 14 — Phase 4a: bootstrap for new users (neutral seed, find existing sheet, login copy) — USE OPUS (/model)

```
Read AUDITORIA.md (sections 2, 3, 4 and 5) and implement ONLY this part of "Fase 4": A-01, A-02, A-06 and A-07. The guided setup wizard, the checklist and the Configuración reordering (A-04, A-05, A-08) come in the next prompt: do not start them. Existing users' spreadsheets must NEVER be modified by anything in this prompt (see section 5 of the audit). Verify with unit tests on the fake Google server (src/lib/pruebas/googleFalso.ts; extend it to support Drive files.list and files.patch if needed). Never run against a real spreadsheet.

1. A-01 — neutral seed for NEW spreadsheets only (src/lib/sheets.ts datosIniciales and friends; it must not be applied by sincronizarEncabezados to a sheet that already has data, which Phase 2 already guarantees: keep that test green):
   - Pockets: ONE pocket "Gastos del día a día", 100 %, tipo 'gasto', no religious pockets.
   - Accounts: "Cuenta principal" (tipo banco) and "Efectivo".
   - Categories: keep the 7 expense categories; income categories "Salario" and "Ingreso extra" (as today).
   - Config: moneda COP, ciclo 'mensual'. Do NOT implement currency selection in this phase.
   - Tests: the seed reconciles (balances 0, percentages sum to 100), contains exactly one 'gasto' pocket, and does not contain Diezmo/Ofrenda/Bancolombia.

2. A-02 — never create a duplicate spreadsheet silently. In inicializarDatos, when there is no valid id in localStorage (new device, other browser, incognito, or the stored file is gone/trashed), BEFORE creating a file search Drive for the user's existing app files:
   - First check the official Google Drive documentation (use your web tools) about what `drive.files.list` returns under the `drive.file` scope; the current code comment claims listing is impossible and the audit says it must be verified. Implement what the documentation supports: list with q = "name = 'Mis Finanzas - Datos' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false", fields id,name,modifiedTime, orderBy modifiedTime desc. Also, for FUTURE files, after creating a spreadsheet make a best-effort `files.patch` adding appProperties { app: 'mis-finanzas' } (never fail the bootstrap if this patch fails) and prefer files that carry it when discovering.
   - If listing is not possible with this scope, or fails, or returns nothing: fall back to the current behavior (create) BUT first show the "¿Ya usas Mis Finanzas en otro dispositivo?" screen described in section 3.2 step 1 of AUDITORIA.md, with the option to paste a spreadsheet URL or id (accept full https://docs.google.com/spreadsheets/d/<id>/... URLs and bare ids; validate with verificarArchivo; also fix Diagnóstico so it accepts full URLs, audit A-02), and an explicit "No, es mi primera vez" button. Say honestly in the UI that a file must have been created by this app to be reachable.
   - If exactly ONE matching file is found: connect to it automatically, store its id, and show a one-time notice on the first screen: "Conectamos tu hoja «Mis Finanzas - Datos» (modificada el <fecha>). Si querías empezar de cero, puedes cambiarla en Diagnóstico." If TWO OR MORE are found: show a chooser with name, last-modified date and a "Usar esta" button for each, plus "Empezar con una hoja nueva". NEVER delete or modify any existing file automatically.
   - Put this flow in DataProvider as explicit states (buscando / eleccion / creando / listo / error) with clear Spanish copy and loading states; keep the Phase 2 guarantees (id saved immediately after creation, resumable seeding).
   - Unit tests: no id + 0 files → creates one; no id + 1 file → connects without creating; no id + 2 files → asks; list fails → shows the fallback screen and does not create until the user chooses; stored id valid → no listing at all (zero extra calls for existing users on the same device); stored id trashed → discovery runs.

3. A-06 — Login screen copy and OAuth behavior (src/pages/Login.tsx, src/lib/googleAuth.ts): explain in plain Spanish what the app does and where the data lives ("Tus datos se guardan en una hoja de cálculo en tu propio Google Drive. La app solo puede ver los archivos que ella misma crea."), replace the scary "acceso a Google Sheets y Drive" line, use prompt '' (or 'select_account') instead of forcing 'consent' on every manual login, and translate OAuth error codes (popup_closed, access_denied, popup_failed_to_open, etc.) into friendly Spanish messages with what to do next. Keep the existing sign-in logic otherwise.

4. A-07 — inside the onboarding frequency modal (src/components/FrecuenciaPagoConfig.tsx, OnboardingFrecuencia.tsx): hide the text that refers to «Cambió mi situación laboral», «arriba», and format the ISO dates shown in the preview as "21 dic" (create one shared helper formatFecha in src/lib/format.ts if none exists; do not change other screens yet).

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report: results, files changed, what the Google documentation says about listing under drive.file and what you implemented accordingly, and an explicit list of what I must verify live with the test Google account (first login on a clean browser profile; second browser with the same account; incognito window).
```

## PROMPT 15 — Phase 4b: guided first-time setup + checklist + Configuración order — Sonnet is fine

```
Read AUDITORIA.md (sections 2 and 3) and implement the remaining part of "Fase 4": A-04, A-05 and A-08. Phase 4a (neutral seed, sheet discovery, login copy) is already in this branch: the new-sheet seed is ONE pocket "Gastos del día a día" 100 %, accounts "Cuenta principal" and "Efectivo", Config ciclo 'mensual'. Reuse the existing building blocks (FrecuenciaPagoConfig/regime history, Phase 2 `ejecutarConCompensacion`, `actualizarCamposPorId`, `appendRows`, the store helpers). Never touch the sheets of existing users.

1. Guided setup wizard (new folder src/components/onboarding/, rendered full-screen from the app shell). Only 4 screens, simple Spanish, a progress indicator, "Atrás", and a visible "Saltar" on every screen plus "Hacer esto después" to close the whole wizard.
   SHOW CONDITION (pure function with tests): Config has no `onboarding_completo` AND there are no movements AND Config has no `ciclo_confirmado`. If the sheet has movements or `ciclo_confirmado`, silently write `onboarding_completo = 'true'` and never show it. Progress is saved in Config `onboarding_paso` so a closed wizard resumes where it was. Each screen writes its data when the user presses Continuar (not at the end), so partial progress is always consistent.
   SAFETY: the account/pocket steps may only modify data that still looks like the untouched seed (no movements and the seed rows with zero balances). If the sheet was already customized, show "Ya configuraste esto" and offer a link to Configuración instead of changing anything.
   Screens:
   1) ¿Cada cuánto recibes tu dinero? — Cada mes / Cada quincena / Cada semana / Variable o independiente, NOTHING preselected, optional pay day, one-line explanation of what a "ciclo" is. Saves through the existing regime history functions and sets `ciclo_confirmado`. If skipped, keep 'mensual' and leave the checklist item pending.
   2) ¿Dónde tienes tu plata hoy? — edit the names of "Cuenta principal"/"Efectivo", add more accounts, remove unused ones (allowed because there are no movements), and enter each account's balance TODAY with a money input (same formatting helpers as the rest of the app). Hint: "Pon lo que tienes hoy. No hace falta registrar el pasado."
   3) ¿Cómo quieres organizarlo? — pocket templates, each with a one-line explanation and a mini preview of percentages: "Simple" (Gastos del día a día 100), "50/30/20" (Necesidades 50 gasto, Gustos 30 gasto, Ahorro 20 acumula), "Con ahorro e inversión" (Gastos del día a día 70 gasto, Ahorro 15, Inversión 10, Imprevistos 5 acumula), "Personalizada" (keeps the simple one and explains where to edit pockets later, e.g. to add Diezmo or any other pocket). Include an info tooltip "¿Qué es un bolsillo?" ("Es como un sobre: apartas una parte de cada ingreso para algo, y así sabes cuánto puedes gastar de verdad."). Then "¿A qué bolsillo va lo que tienes hoy?" (select, default the first 'gasto' pocket) with the option "Repartir según mis %". The app computes the opening balances of the pockets so accounts and pockets reconcile EXACTLY (rounding remainder goes to the first 'gasto' pocket) — put that allocation in a pure function with tests. Applying the template replaces the seed pocket and appends the others atomically (compensation helper), with new pocket ids and the existing palette colors.
   4) ¡Listo! — a short summary (frequency, accounts with total, pockets) and the buttons "Registrar mi primer gasto" and "Ir al inicio". Sets `onboarding_completo = 'true'`.
   Do NOT implement currency selection.

2. "Primeros pasos" checklist card on Inicio, shown until all required items are done or the user taps "Ocultar" (Config `onboarding_checklist_oculta`). Items DERIVED from data, each with a link: Confirma cómo recibes tu dinero (ciclo_confirmado), Cuentas y saldos (any account balance set or wizard screen 2 completed), Registra tu primer gasto (any 'egreso'), Registra tu primer ingreso (any 'ingreso'), Agrega un pago fijo (optional), Préstamos / deudas / inversiones iniciales (optional, links to Configuración sections). Show "n/m" progress. Existing users with data must not see it (same silent flag logic as the wizard).

3. A-04 Configuración reorder (src/pages/Configuracion.tsx): Cuentas, Bolsillos, Saldos iniciales, Frecuencia de pago, Categorías, Préstamos iniciales, Deudas iniciales, Inversiones iniciales, then "Cambió mi situación laboral" and Diagnóstico last. Add short intro text per card explaining WHEN to use it. On mobile, where Ajustes is currently the last item of an 11-item bottom bar, also add a visible Ajustes (gear) link in the top header so Configuración is always reachable (the full navigation redesign is Phase 6, do not do it now).

4. A-05 Saldos iniciales: add the buttons "Repartir según mis %" and "Todo a «<bolsillo de gasto>»" (global, applied to the total of the accounts) so the user never has to split balances by hand; keep the warning/confirm when saving unreconciled.

5. A-08: greeting on Inicio ("Te damos la bienvenida" for a brand-new user, otherwise "Hola, <primer nombre>"); empty states with an action and an "Editar en Configuración" link on Cuentas and Bolsillos pages.

Tests (vitest): wizard show condition (new sheet shows; sheet with movements or ciclo_confirmado never shows and gets the silent flag), allocation function (exact reconciliation for several totals and templates, remainder to the first gasto pocket), template application leaves exactly the template's pockets, checklist derivation, and "customized sheet is never modified by steps 2-3". Use the fake Google server for the write paths.

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report: results, files changed, decisions that differ from this prompt, and an explicit list of what I must verify live with the test Google account (complete the wizard on a brand-new sheet on a phone-size window; close it midway and reopen; try each template; verify accounts and pockets reconcile on Inicio; register the first expense and income; confirm an existing sheet never sees the wizard).
```

## PROMPT 16 — Phase 5a: financial engine, tests first — USE OPUS (/model)

```
Read AUDITORIA.md (sections 2, 4 and 5) and implement the engine part of "Fase 5": E-10 (tests), E-09 (single movement-effects table), E-07, B-03 and E-03. The UI flows E-04/E-05/E-06 are the next prompt: do not start them. This code computes every balance the user sees, so the rule is: behavior must not change except where this prompt names a bug to fix.

ORDER OF WORK (important)
1. CHARACTERIZATION TESTS FIRST (E-10). Before changing anything, add tests that pin down the CURRENT behavior of: calcularReparto (rounding, percentages not summing to 100, no 'gasto' pocket, 'meta' pockets excluded, inactive pockets), calcularProximoPago and estadoGastoFijo for every frequency (mensual, quincenal, semanal, anual) including month-end clamping (31 in a 30-day month, February, leap year) and the boundary of "today", reservasPorBolsillo (inside/outside the cycle horizon, inactive items, items without pocket), aporteSugerido, estadoMeta, estadoPrestamo, ritmoGastoCiclo, parseMontoInput (many inputs) and the row (de)serialization of sheets.ts (objetoDesdeFila/filaDesdeObjeto, including numeric/boolean/text columns and short rows). They must all pass on the unmodified code. Known bugs (E-07 and B-03) are pinned in a separate describe block documenting the CURRENT wrong output so the fix later flips them consciously.
2. E-09 — one table of movement effects. Create src/lib/efectos.ts with `efectoMovimiento(tipo)` describing, for every TipoMovimiento (including the loan, investment and debt types), the sign applied to the pocket (bolsillo_id), the account (cuenta_id) and the destination fields for transfers. Make aplicarMovimiento, deltaTotalCuentas and deltaBolsillo in calculos.ts use it, and delete the three duplicated switch statements. Keep the existing rule that the balance engine ignores unknown ids. Add an EQUALITY TEST: keep a frozen copy of the three OLD implementations inside the test file and, with a seeded pseudo-random generator, build at least 2,000 random movement lists covering all types (including orphan ids and zero amounts) and assert that balances per pocket, balances per account, total, the patrimonio series and each pocket series are IDENTICAL between old and new. The only difference allowed: seriedPatrimonio currently counts any cuenta_id even if the account does not exist, so its last point can differ from the total shown on Inicio; make it consistent with the balance engine (ignore unknown accounts; add an optional parameter with the known account ids, keeping the old signature working) and state this change explicitly in your report as an intended correction.
3. E-07 — fixed expenses with frequency 'quincenal' and day > 15: the two monthly dates are (day-15, day) instead of (day, min(day+15, end of month)); for day <= 15 keep (day, day+15 clamped to month end). Update calcularProximoPago and anything that previews it (Fijos.tsx form text), flip the pinned test, add boundary tests (day 1, 15, 16, 20, 30, 31, February). Stored `proximo_pago` values are NOT migrated.
4. B-03 — parseMontoInput (src/lib/format.ts): COP has no decimals. Define and document these rules and cover them with a table test: "12.500" -> 12500; "1.500.000" -> 1500000; "12.500,50" -> 12500 (comma = decimal, decimals dropped); "1,500,000" -> 1500000 (comma groups of 3 = thousands); "$ 1.500.000,00" -> 1500000; "1500000" -> 1500000; "1.5" -> 2 or 1? (choose: a single separator followed by 1 or 2 digits is a decimal separator, round to the nearest integer and document it); empty/garbage -> 0 with no exception; negative sign handling for 'ajuste' inputs only where the app already allows it. Show in the registration forms (RegistrarEgreso, RegistrarIngreso, TransferirCuenta) a visible error under the field when the text cannot be interpreted unambiguously instead of silently guessing.
5. E-03 — loan repayments are not linked to the loan. Follow the pattern of Deudas (src/lib/deudas.ts: origenAbonoDeuda, movimientosDeDeuda): NEW repayments get `origen = 'abono_prestamo:<id>'` (no schema change); add `movimientosDeAbonoPrestamo` and use it when deleting a loan with "revertir": delete the original lending movement AND all linked repayments through the compensation helper. For OLD repayments (origen 'manual') do NOT link automatically: in the delete-with-revert dialog show a checklist of candidate movements (tipo 'prestamo_devuelto', matching the person in the description, dates after the loan) with checkboxes, none checked by default, and explain the effect on balances. Update `movimientoEnlazado` in enlaces.ts if needed. Unit tests: new repayment origin, deletion removes exactly the linked movements, nothing else, rollback on failure.

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report: results, number of new tests per area, files changed, every behavior change (should be only E-07, B-03, the seriedPatrimonio consistency and E-03), and anything you could not verify.
```

## PROMPT 17 — Phase 5b: safe deletes and archived balances — Sonnet is fine

```
Read AUDITORIA.md and implement the UI flows of "Fase 5": E-04, E-05 and E-06. The engine changes of PROMPT 16 are already in this branch; reuse the compensation helper (src/lib/transacciones.ts), the id-guarded writers in sheets.ts and the store patch helpers. No schema changes.

1. E-04 — accounts and pockets with a NEGATIVE balance (CuentasConfig.tsx, BolsillosConfig.tsx): deleting/archiving currently only moves positive balances, so a negative balance stays hidden inside an inactive account/pocket while the total and the reconciliation still include it. New rule: an account or pocket can only be removed when its balance is 0 after moving it. For a negative balance, the "move" is a transfer from the chosen destination INTO the one being closed (amount = |balance|); explain this in the dialog in plain Spanish with the resulting balances. Also add a single informational banner on Inicio and Cuentas when archived (inactive) accounts or pockets still have a non-zero balance: "Tienes $X en cuentas/bolsillos archivados" with a link to reactivate or settle them. Tests for the pure helper that decides the required transfer.

2. E-05 — deleting or deactivating a pocket that has a percentage: before confirming, ask where its percentage goes (default: split proportionally among the remaining active non-goal pockets, or choose one pocket), show the resulting percentages, and block the action if the active percentages would not sum to 100. Pure helper with tests (proportional split with exact integer rounding to 100, choosing one pocket, the last 'gasto' pocket cannot be removed as today).

3. E-06 — deleting a category in use (Categorias.tsx): count how many movements and fixed expenses use it; offer "mover a otra categoría del mismo tipo" (default) or "dejar sin categoría"; apply the change to movements and fixed expenses in batches through the id-guarded writers and the compensation helper before deleting the category, with a progress message if there are many rows. Categories have no `activo` column, so do not add archiving. Tests for the helper that builds the reassignment changes.

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report results, files changed, decisions that differ from this prompt, and an explicit list of what I must verify live with the test Google account (delete an account with positive and with negative balance; delete a pocket with percentage; delete a category in use).
```

## PROMPT 18 — Phase 6a: navigation, plain-language copy, readable dates — Sonnet is fine

```
Read AUDITORIA.md (sections 2 and 4) and implement the first half of "Fase 6": F-01, F-03 and F-04. This is a UX pass: NO data, schema or business-logic changes. Existing tests must stay green (update only tests that assert UI text).

1. F-01 — navigation (src/components/Layout.tsx, navItems.ts, router.tsx).
   MOBILE: replace the 11-item horizontally scrolling bottom bar with 4 tabs — Inicio, Movimientos, Bolsillos, Más — and a prominent central "+" button that opens a bottom sheet with the daily actions: "Registrar gasto", "Registrar ingreso", "Transferir entre cuentas" (add "Pagar un gasto fijo" if it can open the existing pay flow cleanly). The "Más" tab opens a new page /mas that lists, as large tappable rows with an icon and a one-line description: Cuentas, Gastos fijos, Metas, Préstamos (te deben), Deudas (debes), Inversiones, Estadísticas, Configuración. "Más" must show as active when the current route is any of those pages. Keep the gear link to Configuración in the mobile header added earlier.
   DESKTOP: keep the sidebar but group the items under small headings (Principal, Planificación, Dinero con otras personas, Análisis, Ajustes) and put "+ Gasto" and "+ Ingreso" buttons at the top of it.
   Touch targets in the bar at least 44 px, labels at least 11-12 px, no horizontal scroll. Give both <nav> elements an aria-label, add a "Saltar al contenido" skip link, move focus to the page heading (and restore scroll to top) on route change, and add scroll restoration. The bottom sheet must trap focus, close on Escape and on outside tap, and not hide behind the bar (z-index above it).
2. F-03 — plain-language copy. Create src/lib/textos.ts with label maps and use it everywhere instead of raw slugs: movement types (reuse the labels already in Movimientos.tsx, also in EditarMovimiento), pocket types (acumula -> "Ahorro", gasto -> "Gasto", meta -> "Meta"), account types (banco -> "Banco", efectivo -> "Efectivo"...). Glossary decisions to apply across the UI: never show "Egreso" to the user (use "Gasto"); "Cuadrado ✓" -> "Tus cuentas y tus bolsillos coinciden ✓", "Descuadre: $X" -> "No coinciden: diferencia de $X" with an info (ⓘ) explaining it in one sentence; "Disp. real" -> "Disponible"; remove abbreviations (Movs, Stats, Prést., Inv.); "régimen"/"tolerancia" in the pay-frequency screens -> "forma de pago" / "días de margen". Build one small accessible <Ayuda> component (button with aria-label that toggles a short explanation, works by tap and keyboard) and use it for: bolsillo ("Es como un sobre…"), ciclo, "coinciden", reservado para pagos fijos, días de margen. Keep every explanation to one or two plain sentences, in Spanish, no jargon.
3. F-04 — readable dates. Use the shared formatFecha helper (src/lib/format.ts) in every list, card and chart axis that currently shows ISO dates (Movimientos, Fijos, Inicio, Deudas, Préstamos, Inversiones, Metas, Estadísticas axes and tooltips): "21 dic", with the year only when it is not the current year. Date inputs (<input type="date">) stay as they are.

Add small tests for textos.ts maps (every TipoMovimiento, pocket type and account type has a label — fails if a new type is added without one). Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report results, files changed, decisions that differ from this prompt, and an explicit list of what I must verify live (375x667 phone window: reach every module in at most 2 taps, "+" sheet, active states, keyboard navigation on desktop, skip link).
```

## PROMPT 19 — Phase 6b: accessibility, touch targets and dark mode — Sonnet is fine

```
Read AUDITORIA.md and implement the second half of "Fase 6": G-01, G-02, G-03, G-04, G-07, G-08, F-05 and F-06. No data, schema or business-logic changes; existing tests stay green.

1. G-01 — ONE accessible Modal. Rewrite src/components/ui.tsx Modal (use the native <dialog> or an equivalent) with: role and aria-modal, aria-labelledby pointing to its title, initial focus on the first field or the primary action, focus trap, Escape to close (when not saving), scroll lock on the page behind, focus returned to the element that opened it, rendered above the bottom bar. Replace the other inline modal copies (BolsillosConfig, CuentasConfig, Categorias, Movimientos and any other found with grep) by this component without changing their content or behavior.
2. G-02 — every input, select and textarea gets a programmatic name (<label htmlFor> or aria-label with context, not just a placeholder). Repeated "Editar"/"Borrar" links and icon buttons get unique aria-labels that say what they act on ("Borrar gasto Mercado 21 dic"). Toggle switches get role="switch", aria-checked and a name.
3. G-03 — touch targets: every interactive control at least 44x44 px on mobile (text links in rows, switches, color dots, checkboxes, icon buttons), using padding or min-h/min-w without making the layout jump.
4. G-04 — inputs and selects use 16 px text on mobile (text-base) so iOS Safari does not zoom on focus.
5. G-07/G-08 — progress bars get role="progressbar" with aria-valuenow/min/max and a name (copy the pattern in Deudas.tsx); chips and color pickers get aria-pressed; custom radio groups (frequency, income type, templates) get proper radio semantics with arrow-key navigation (roving tabindex) or native radios.
6. F-05 — dark mode gaps: color-scheme light/dark (index.css: `color-scheme: light dark` with `.dark { color-scheme: dark }`) so native date pickers and scrollbars follow the theme; add dark: variants to the loading and error screens (App.tsx, DataContext) and to every input/select that lacks them; replace copied input class strings by the shared `inputCls` from ui.tsx.
7. F-06 — charts: make useChartTheme react to theme changes without a reload (subscribe to the theme change), do not rely on green vs red alone to tell income from expense (add direct labels or a distinguishing pattern/legend), group slices under 5 % into "Otros" in the pie charts, and use human date labels on axes.

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report results, files changed, and an explicit list of what I must verify live: keyboard-only walk through registering an expense, Escape/focus behavior of modals, dark mode on every screen (including loading, error, date pickers, charts), iPhone Safari no zoom on focus, and a quick screen-reader pass if possible.
```

## PROMPT 20 — Phase 7a: security headers (CSP) and dependency fixes — USE OPUS (/model)

```
Read AUDITORIA.md (D-01 to D-04) and implement the security part of "Fase 7". A wrong Content-Security-Policy can silently break Google sign-in, the Sheets/Drive calls or the charts for every user, so the rule is: be strict, but prove each directive is needed or safe, and keep a safe way to roll back.

1. CSP and headers in vercel.json (keep the existing SPA rewrite). Add a `headers` block for all routes:
   - Content-Security-Policy built from what the app REALLY loads. Do not guess: grep src/ and index.html for every external origin (Google Identity Services script `https://accounts.google.com/gsi/client`, its iframes/popups, `https://sheets.googleapis.com`, `https://www.googleapis.com` for Drive, `https://oauth2.googleapis.com`, profile images from `*.googleusercontent.com`, fonts, anything else) and verify against the official Google Identity Services documentation which CSP directives it requires (script-src, connect-src, frame-src, style-src for its injected styles, img-src). Read the docs; do not rely on memory.
   - index.html has an inline theme script: either move it to a small external file in /public (preferred, then no hash is needed) or compute its sha256 in a build step. Tailwind/React inline `style` attributes may need `style-src 'unsafe-inline'`: justify it explicitly or avoid it, and say which.
   - Also: `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `object-src 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment all off), and `Cross-Origin-Opener-Policy: same-origin-allow-popups` ONLY if you verify it does not break the Google popup flow (the token model uses a popup; a wrong COOP breaks it) — otherwise leave COOP out and explain.
   - Roll out safely: first ship it as `Content-Security-Policy-Report-Only` plus a short note in the report explaining that the user must test sign-in and every page with the browser console open, and that switching to the enforcing header is a one-line change. Put both headers in the file with the enforcing one clearly marked/commented-out is NOT possible in JSON, so instead add a small script `scripts/csp-modo.mjs` (or an npm script) that flips the header name between Report-Only and enforcing, and document it in the README section "Seguridad".
2. A unit/config test that parses vercel.json and asserts: the rewrite still exists, the CSP contains no `unsafe-eval`, no wildcard `*` as a bare source, includes `frame-ancestors 'none'`, and every origin the code references in fetch()/script loading is allowed by connect-src/script-src (derive the origins by scanning src/ for URLs). Fails if someone adds a new external origin without updating the CSP.
3. D-01: fix the misleading comment in googleAuth.ts (the token is stored in localStorage, key mf_sesion, ≤ 1 h) and document the trade-off in one sentence. Do not change where the token is stored.
4. D-03/D-04: run `npm audit` and `npm audit --omit=dev`. Run `npm audit fix` (NO `--force`). Confirm react-router no longer appears in `--omit=dev`. For the remaining dev-only issues (vite/esbuild, vitest/tinypool) report what the fix would be and whether it is a major upgrade; apply it only if build and all tests still pass and the change is small, otherwise leave it and list it. Confirm `npm run build` output is unchanged in behavior (bundle sizes within a few kB) and all tests pass.
5. D-06: the `apple-design-skill` git submodule is third-party and unused by the build. Do NOT remove it; just report what it is and whether anything references it.

Finish with `npm run build` and `npm run test` (restore tsconfig.app.tsbuildinfo with git checkout if the build changes it). Report: the final CSP string with a one-line justification per directive, results, decisions that differ from this prompt, the audit before/after, and an explicit live checklist: deploy to a Vercel PREVIEW (not production), open it with DevTools console open, sign in with the test Google account (popup flow), load every page, create and delete a test expense, check the console for CSP violation reports, check that charts and the dark/light theme still work, and only then flip to the enforcing header.
```

## PROMPT 21 — Phase 7b: installable app (PWA), ESLint and repo hygiene — Sonnet is fine

```
Read AUDITORIA.md (G-06, H-04, H-05, H-07) and implement the rest of "Fase 7". No changes to business logic or to the Google Sheet. The CSP from the previous prompt is in vercel.json: any new asset must be allowed by it (update the CSP and its test if you add a worker or manifest origin, which should be 'self' only).

1. PWA (G-06): web app manifest (name "Mis Finanzas", short_name, es, display standalone, start_url "/", theme/background colors matching the app, icons 192, 512 and a maskable 512; generate simple PNG icons from a single SVG source with a small script or a dev dependency, committed to /public), `<link rel="manifest">`, apple-touch-icon and the iOS meta tags. Service worker with a conservative strategy: precache ONLY the built static shell (hashed JS/CSS/HTML) so the app opens offline showing a clear "Sin conexión" state; NEVER cache or intercept any request to googleapis.com, accounts.google.com or any API; navigation requests fall back to the cached index.html; versioned cache name and cleanup of old caches; update flow: when a new version is ready show a small banner "Hay una versión nueva — Actualizar" instead of silently reloading mid-edit. Prefer a vetted tool (vite-plugin-pwa with the generateSW or injectManifest strategy) over a handwritten worker, and check that it works with the manualChunks and lazy pages from earlier phases. Add a kill switch: if the worker misbehaves the user can fix it by visiting /?sin-cache=1 which unregisters it and clears caches. Document this in the README.
2. ESLint (H-04): flat config with typescript-eslint, react-hooks (rules-of-hooks as error, exhaustive-deps as warn), jsx-a11y (recommended) and import ordering for the misplaced imports in router.tsx. Add `npm run lint` that runs ESLint and keep a separate `npm run typecheck` (tsc --noEmit). Fix everything that is mechanical and safe; for each remaining warning that needs judgment, do not change behavior: list the count per rule in the report. Remove the stale eslint-disable comment in AuthContext.tsx if it is no longer needed. Add Prettier only as a config and a `format:check` script, do NOT reformat the whole repo.
3. Hygiene (H-05): add `*.tsbuildinfo` to .gitignore and `git rm --cached` both tsbuildinfo files; move the root PDFs and all PROMPT*.md files and AUDITORIA.md into a `docs/` folder with `git mv` (history preserved), fix any references (README, code comments). Do not touch node_modules, dist, the submodule or package-lock.json.
4. README (H-07): rewrite the stale parts: full list of pages, the data model (each sheet and its columns, mark which columns are read by position and must never be reordered), how the first-run bootstrap finds an existing sheet, deployment on Vercel (build command, SPA rewrite, headers, preview vs production), Google Cloud setup (OAuth client, authorized JavaScript origins, consent screen Testing vs Production and the 100 test-user limit, scope drive.file), the PWA kill switch, how to run tests/lint, and a "Seguridad" section (CSP mode switch). In Spanish, concise.
5. Tests: a test that the manifest has the required fields and icons exist, and a test that the service worker config never matches googleapis/accounts.google.com URLs (test the URL matcher/denylist as a pure function).

Finish with `npm run build`, `npm run typecheck`, `npm run lint` and `npm run test` (restore nothing: tsbuildinfo is now ignored). Report results, files changed, decisions that differ from this prompt, lint warnings per rule, and an explicit live checklist: install the app on a phone (Android Chrome "Instalar", iPhone Safari "Añadir a pantalla de inicio"), open it offline and see the offline state, publish a change and see the update banner, confirm Google sign-in and saving still work inside the installed app, and confirm /?sin-cache=1 removes the worker.
```
