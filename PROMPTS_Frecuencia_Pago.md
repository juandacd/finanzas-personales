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
