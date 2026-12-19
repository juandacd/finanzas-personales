import { useEffect, useRef, useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { upsertConfig } from '@/lib/sheets'
import { Modal } from '@/components/ui'
import FrecuenciaPagoConfig from '@/components/FrecuenciaPagoConfig'

/**
 * Configuración de primer uso: si Config no tiene `ciclo_confirmado` y la hoja
 * es nueva (sin movimientos), pregunta cada cuánto recibe dinero el usuario.
 * Si ya hay movimientos, solo marca la clave en silencio.
 */
export default function OnboardingFrecuencia() {
  const { cargando, error, config, movimientos, refrescar } = useFinanzas()
  const [cerrado, setCerrado] = useState(false)
  const silencioHecho = useRef(false)

  const cargado = !cargando && !error
  const confirmado = config.some((c) => c.clave === 'ciclo_confirmado')
  const hayDatos = movimientos.length > 0

  // Usuarios existentes: marcar sin mostrar nada.
  useEffect(() => {
    if (!cargado || confirmado || !hayDatos || silencioHecho.current) return
    silencioHecho.current = true
    void upsertConfig('ciclo_confirmado', 'true')
      .then(() => refrescar())
      .catch(() => {
        silencioHecho.current = false
      })
  }, [cargado, confirmado, hayDatos, refrescar])

  if (!cargado || confirmado || hayDatos || cerrado) return null

  return (
    <Modal titulo="¿Cada cuánto recibes tu dinero?">
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        Así la app organiza tus ciclos, presupuestos y estadísticas. Puedes
        cambiarlo después en Configuración.
      </p>
      <FrecuenciaPagoConfig onboarding onGuardado={() => setCerrado(true)} />
    </Modal>
  )
}
