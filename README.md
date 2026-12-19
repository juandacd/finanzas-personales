# Mis Finanzas

App personal de finanzas. Registra movimientos, organiza el dinero en bolsillos,
lleva tus cuentas y sigue tus metas de ahorro.

## Tecnología

- **React 18** + **Vite** + **TypeScript**
- **Tailwind CSS**
- **React Router**
- Interfaz en español, moneda en pesos colombianos (COP).

## Comandos

```bash
npm install     # instalar dependencias
npm run dev     # entorno de desarrollo en http://localhost:5173
npm run build   # build de producción
npm run test    # pruebas unitarias (Vitest)
npm run preview # previsualizar el build
```

## Frecuencia de pago

La app organiza tu dinero en **ciclos** según cada cuánto recibes ingresos. Se
configura en *Configuración → Frecuencia de pago* (y se pregunta una vez al
usar la app por primera vez):

| Modo | Ciclo |
| --- | --- |
| Quincenal | Entre dos pagos principales; sin pago registrado, 1–15 / 16–fin de mes |
| Mensual | Del día de pago al día anterior al siguiente (`dia_pago`, 1–31) |
| Semanal | Siete días desde el día de pago (`dia_pago`, 0 = domingo … 6 = sábado) |
| Independiente / variable | Mes calendario; no hace falta marcar pagos |

- **Pago principal vs ingreso extra:** al registrar un ingreso, marca "Este es mi
  pago…" solo si es tu pago principal; eso inicia un ciclo nuevo. Un ingreso
  extra se reparte igual pero nunca inicia un ciclo. (La columna de la hoja se
  sigue llamando `es_quincena` por compatibilidad.)
- **Pago atrasado:** si el ciclo ya debió terminar y no has registrado el pago
  nuevo, el ciclo sigue abierto ("Esperando tu pago") hasta que lo registres.
- **Claves de Config:** `ciclo` (`quincenal` por defecto), `dia_pago`,
  `dias_ciclo` (duración manual opcional), `reparto_defecto` (`reparto` |
  `completo`) y `ciclo_confirmado`.
- Las hojas antiguas siguen funcionando: sin clave `ciclo` se asume quincenal y
  la categoría "Quincena" se reconoce como pago principal.
- El motor está en `src/lib/ciclo.ts` (funciones puras, con pruebas).

## Estructura

```
src/
  components/   Componentes reutilizables (Layout, navegación, iconos)
  pages/        Pantallas (Inicio, Movimientos, Bolsillos, Cuentas, Metas, Configuración)
  lib/          Lógica: autenticación con Google, Google Sheets, cálculos, formato
  types/        Tipos TypeScript del modelo de datos
```

La función utilitaria `formatCOP` (en `src/lib/format.ts`) formatea valores en
pesos colombianos con separador de miles con punto y sin decimales por defecto.
