import { useEffect, useState } from 'react'

const KEY = 'mf_tema'
type Tema = 'claro' | 'oscuro'

function leerPreferida(): Tema {
  const guardada = localStorage.getItem(KEY)
  if (guardada === 'claro' || guardada === 'oscuro') return guardada
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

function aplicar(tema: Tema) {
  document.documentElement.classList.toggle('dark', tema === 'oscuro')
}

/** Hook para controlar el tema claro/oscuro. */
export function useTema() {
  const [tema, setTema] = useState<Tema>(leerPreferida)

  useEffect(() => {
    aplicar(tema)
    localStorage.setItem(KEY, tema)
  }, [tema])

  // Escuchar cambios en la preferencia del SO si el usuario no ha elegido manualmente.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem(KEY)) {
        setTema(e.matches ? 'oscuro' : 'claro')
      }
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  return {
    oscuro: tema === 'oscuro',
    alternar: () => setTema((t) => (t === 'oscuro' ? 'claro' : 'oscuro')),
  }
}
