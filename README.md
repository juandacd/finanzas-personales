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

## Cambios de trabajo o de ingreso

Si cambias de trabajo, pierdes tu ingreso fijo o te vuelves independiente, usa
*Configuración → Cambió mi situación laboral*: eliges qué pasó, la nueva
frecuencia (si aplica) y **desde qué fecha** (puede ser futura). El cambio rige
desde esa fecha y el pasado no se toca: los ciclos anteriores conservan su
frecuencia y su tolerancia. Debajo queda el historial, donde puedes editar o
eliminar cada cambio.

- El historial vive en Config `historial_ciclo` (JSON). Las claves `ciclo`,
  `dia_pago` y `ventana_pago_dias` se mantienen como espejo del régimen vigente
  hoy. Sin historial (o con un valor dañado) se usan solo esas claves.
- Guardar en la tarjeta *Frecuencia de pago* cambia el régimen **desde hoy** por
  el mismo historial.
- **¿Cuánto me alcanza?** (Inicio) estima cuántos meses cubre tu dinero
  disponible (cuentas activas − metas − reservas de gastos fijos) con tu gasto
  promedio de los últimos 90 días y solo con tus gastos fijos. Aparece con
  ingresos variables, cuando tu pago se retrasa mucho, o si lo activas en
  *Opciones avanzadas*.
- En *Estadísticas*, "Ingresos por categoría" permite comparar fuentes de
  ingreso si usas una categoría por empleador o cliente.

## Deudas

La página **Deudas** lleva la plata que debes (lo contrario de Préstamos).

- **Nueva deuda**: acreedor, monto, fecha y vencimiento opcional. Si marcas
  «¿Recibiste el dinero ahora?» el dinero entra a la cuenta y bolsillo elegidos
  (movimiento «Deuda recibida»); si no, solo se guarda la ficha y tus saldos no
  cambian. Las deudas que ya tenías antes de la app se cargan en
  **Configuración → Deudas iniciales**.
- **Registrar abono**: indicas el total pagado y, opcionalmente, cuánto son
  intereses. El capital baja la deuda (movimiento «Pago de deuda»); los
  intereses se registran como un gasto normal en la categoría «Intereses» (se
  crea sola la primera vez).
- **Eliminar** una deuda puede revertir también sus movimientos (dinero
  recibido, abonos e intereses) para que los saldos vuelvan a como estaban.
- Deuda recibida y pago de deuda mueven saldos pero **no cuentan como ingreso
  ni gasto**. «Debes» no se descuenta del saldo; en Inicio aparece aparte, junto
  con el patrimonio neto (líquido + te deben − debes). Estadísticas muestra
  «Pagos a deudas» como cifra informativa.

## Seguridad

`vercel.json` envía cabeceras de seguridad en todas las rutas: una
Content-Security-Policy (CSP), `X-Frame-Options: DENY`, `X-Content-Type-Options:
nosniff`, `Referrer-Policy` y `Permissions-Policy` (cámara, micrófono, ubicación
y pagos apagados).

- **La CSP empieza en modo reporte** (`Content-Security-Policy-Report-Only`): no
  bloquea nada, solo escribe en la consola del navegador lo que bloquearía.
  Después de probar en un *preview* de Vercel con la consola abierta (entrar con
  Google, abrir cada página, crear y borrar un gasto, cambiar el tema) y no ver
  avisos de CSP, se pasa a modo que bloquea:

  ```bash
  npm run csp:bloquear   # cabecera Content-Security-Policy (bloquea)
  npm run csp:reporte    # volver a Report-Only (deshacer)
  node scripts/csp-modo.mjs   # ver el modo actual
  ```

  Solo cambia el nombre de la cabecera; la política es la misma.
- **Sin scripts inline**: el tema claro/oscuro se aplica con `public/tema.js`.
- **Orígenes externos**: solo Google (`accounts.google.com/gsi`, `sheets.googleapis.com`,
  `www.googleapis.com`, `oauth2.googleapis.com` y fotos de perfil en
  `*.googleusercontent.com`). `src/lib/seguridad.test.ts` falla si el código
  empieza a usar otro origen sin agregarlo a la CSP.
- **Token de Google**: se guarda en `localStorage` (clave `mf_sesion`) y dura
  como máximo ~1 hora; la CSP reduce el riesgo de que un script ajeno lo lea.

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
