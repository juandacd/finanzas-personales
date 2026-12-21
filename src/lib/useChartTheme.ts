import { useMemo, useSyncExternalStore } from 'react'

/** Suscripción al cambio de tema: la clase "dark" de <html> (la pone useTema). */
function suscribir(avisar: () => void) {
  const obs = new MutationObserver(avisar)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => obs.disconnect()
}

function esOscuro() {
  return document.documentElement.classList.contains('dark')
}

/** Colores de gráficos adaptados al tema actual (se actualizan sin recargar). */
export function useChartTheme() {
  const dark = useSyncExternalStore(suscribir, esOscuro, () => false)

  return useMemo(() => ({
    dark,
    gridStroke: dark ? '#334155' : '#f1f5f9',       // slate-700 : slate-100
    tickFill: dark ? '#94a3b8' : '#64748b',          // slate-400 : slate-500
    tooltipStyle: {
      backgroundColor: dark ? '#1e293b' : '#fff',   // slate-800 : white
      border: dark ? '1px solid #334155' : '1px solid #e2e8f0',
      color: dark ? '#e2e8f0' : '#0f172a',           // slate-200 : slate-900
      borderRadius: 8,
      fontSize: 12,
    },
  }), [dark])
}
