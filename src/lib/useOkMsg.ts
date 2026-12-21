import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * Mensaje de éxito que otra pantalla deja en `navigate(..., { state: { okMsg } })`.
 * Lo lee una vez y lo borra del historial (reemplazando la entrada), para que no
 * reaparezca al recargar o al volver atrás. También permite fijarlo localmente.
 */
export function useOkMsg(): [string | null, (m: string | null) => void] {
  const location = useLocation()
  const navigate = useNavigate()
  const inicial = useRef((location.state as { okMsg?: string } | null)?.okMsg ?? null)
  const [msg, setMsg] = useState<string | null>(inicial.current)

  useEffect(() => {
    if (inicial.current) {
      navigate(location.pathname + location.search, { replace: true, state: null })
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return [msg, setMsg]
}
