import { parseMontoInput } from '@/lib/format'
import { inputCls } from '@/components/ui'

const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/** Campo de dinero: muestra miles con punto y entrega un número entero. */
export default function InputMonto({
  valor,
  onChange,
  etiqueta,
  placeholder = '0',
}: {
  valor: number
  onChange: (n: number) => void
  etiqueta: string
  placeholder?: string
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">$</span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={etiqueta}
        placeholder={placeholder}
        value={valor === 0 ? '' : miles.format(valor)}
        onChange={(e) => onChange(parseMontoInput(e.target.value))}
        className={inputCls + ' pl-7 text-right tabular-nums'}
      />
    </div>
  )
}
