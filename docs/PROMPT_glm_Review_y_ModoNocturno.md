# Prompts for glm-5.1 — Quality review + Dark mode

Run them one at a time. Commit the repo before starting, and test after each.

---

## PROMPT 1 — Full quality & optimization review

```
CONTEXT
You are working on an existing React + Vite + TypeScript personal-finance app ("Mis Finanzas"). Data is stored in Google Sheets. Key files: src/lib/sheets.ts, src/lib/calculos.ts, src/lib/FinanzasContext.tsx, src/lib/format.ts, src/types/sheets.ts, src/pages/*, src/components/*. UI is in Spanish, currency via formatCOP.

TASK
Do a thorough quality, correctness and optimization pass. Do NOT change product behavior or the data model. Report every issue you find and what you fixed. Work carefully and avoid regressions.

Check and fix:
1. Correctness: run `npm run build` and `tsc`; fix ALL type errors and warnings. Open the app mentally and remove any code paths that could throw. There must be zero console errors in normal use.
2. The core invariant "cuadre" (sum of all cuentas === sum of all bolsillos) must hold after every flow: ingreso (reparto and complete), egreso, transferencia between cuentas, transferencia between bolsillos, gasto fijo payment, aporte a meta, préstamo otorgado/pago, inversión realizada/retorno, edits and deletes. Trace each and confirm; fix any that can break it.
3. Dead code: remove unused imports, variables, functions, files and props across the whole src/ tree.
4. Duplication: several pages (Prestamos, Inversiones, Metas, etc.) redefine the same UI helpers (Modal, Campo, Acciones, Alerta, inputCls). Extract them into a single shared module (e.g. src/components/ui.tsx) and reuse everywhere, WITHOUT changing their look or behavior.
5. Performance: ensure the store reads Google Sheets once and derives everything in memory; avoid redundant network reads; memoize expensive derived values (useMemo) where it clearly helps; keep the recharts pages lazy-loaded. Do not add new heavy dependencies.
6. Consistency: every date default uses hoyLocal() (never toISOString().slice); every money value renders with formatCOP; every data mutation calls refrescar(); every selector lists only ACTIVE items from the store.
7. Error handling: Google API errors surface a clear Spanish message and never crash the app; empty/loading/edge states render gracefully.
8. Responsive audit (portrait phone ~375px): no horizontal scroll anywhere; cards, lists and tables fit and wrap; long COP amounts don't overflow; the bottom nav (many items) is usable (scrollable/compact); modals and forms fit small screens with reachable buttons. Fix issues using Tailwind responsive classes only.
9. Verify the Configuración CRUD sections (Cuentas, Bolsillos, Categorías) are complete and consistent: create, edit, and safe delete (when the item has balance or movements, move/warn before deleting, mark inactive, never break the cuadre).
10. Accessibility basics: inputs have labels, buttons have accessible text/aria-labels, focus states are visible, contrast is adequate.

Finish by running `npm run build` (must pass) and giving me: (a) a concise list of issues found and fixed, grouped by file, and (b) anything you intentionally left unchanged and why.
```

---

## PROMPT 2 — Dark mode (night mode) toggle

```
CONTEXT
Same app (React + Vite + TypeScript + Tailwind CSS). Tailwind is compiled by the project (tailwind.config.js + postcss), so `dark:` variants and the class strategy work. UI in Spanish.

TASK
Add a polished dark mode ("modo nocturno") with a toggle, applied consistently across the whole app. Do not change any functionality.

1. Enable class-based dark mode: set `darkMode: 'class'` in tailwind.config.js.
2. Theme state: persist the user's choice in localStorage under the key "mf_tema" with values "claro" | "oscuro". On startup, initialize from localStorage; if absent, fall back to the OS preference (prefers-color-scheme). Apply the theme by toggling the "dark" class on document.documentElement. Prevent a flash of the wrong theme on load (set the class as early as possible, e.g. a tiny inline script in index.html before the app renders).
3. Toggle button: add a clear sun/moon toggle in the Layout — visible both in the desktop sidebar and the mobile header. Include an accessible label ("Modo claro"/"Modo oscuro").
4. Apply dark: variants CONSISTENTLY across every surface so nothing looks broken in dark mode: page backgrounds, cards/containers, primary and secondary text, muted text, borders, inputs and selects, modals/overlays, the nav bar, badges, and the "cuadre" indicators. Use a coherent dark palette (e.g. slate-900 app background, slate-800 cards, slate-700 borders, slate-100/300 text) and keep the brand green accent legible on dark.
5. Charts: make the recharts charts readable in dark mode (axis lines, tick labels, grid and tooltip colors adapt to the theme). Read the current theme where needed.
6. Verify there is no low-contrast/unreadable text in EITHER mode, on all pages (Inicio, Movimientos, Bolsillos, Cuentas, Gastos fijos, Estadísticas, Metas, Préstamos, Inversiones, Configuración, Diagnóstico) and in all modals.

Finish by running `npm run build` (must pass) and list the files changed. Confirm the toggle persists across reloads and that both themes look clean on desktop and mobile.
```
