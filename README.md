# Mis Finanzas

App personal de finanzas en español (pesos colombianos, COP). Registra
movimientos, organiza el dinero en bolsillos, lleva tus cuentas, metas, gastos
fijos, préstamos, deudas e inversiones. **No hay servidor propio**: los datos
viven en una hoja de Google Sheets de tu cuenta, a la que la app accede desde el
navegador con tu permiso. Se puede instalar como app (PWA).

## Tecnología

- **React 18** + **Vite** + **TypeScript**, **Tailwind CSS**, **Recharts**
- **React Router** (rutas con carga diferida)
- **Google Identity Services** (inicio de sesión) + **Sheets API** y **Drive API**
- **vite-plugin-pwa** (workbox) para la app instalable
- **Vitest** (pruebas), **ESLint** (typescript-eslint, react-hooks, jsx-a11y)

## Comandos

```bash
npm install         # instalar dependencias
npm run dev         # desarrollo en http://localhost:5173 (sin service worker)
npm run build       # typecheck + build de producción (genera dist/ y sw.js)
npm run preview     # previsualizar el build (aquí sí corre el service worker)
npm run test        # pruebas unitarias (Vitest)
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm run format:check  # Prettier (solo configuración; el repo no está reformateado)
npm run iconos      # regenerar los PNG de public/icons desde los SVG
npm run csp:bloquear / csp:reporte   # modo de la CSP (ver "Seguridad")
```

## Páginas

| Ruta | Qué hace |
|---|---|
| `/` Inicio | Resumen: saldo, ciclo actual, cuadre cuentas/bolsillos, próximos pagos, metas |
| `/movimientos` | Lista, filtros, edición y borrado de movimientos |
| `/gasto`, `/ingreso`, `/transferir` | Registrar gasto, ingreso (con reparto por bolsillos) y transferencia entre cuentas |
| `/bolsillos` | Saldo y gasto de cada bolsillo |
| `/cuentas` | Saldo de cada cuenta |
| `/fijos` | Gastos fijos (frecuencia, próximo pago, pagar) |
| `/metas` | Metas de ahorro y aportes |
| `/prestamos` | Dinero que te deben |
| `/deudas` | Dinero que debes |
| `/inversiones` | Inversiones, aportes y retornos |
| `/estadisticas` | Gráficos por periodo y por categoría |
| `/configuracion` | Bolsillos, cuentas, categorías, saldos iniciales, frecuencia de pago |
| `/mas` | Menú móvil con el resto de módulos |
| `/diagnostico` | Estado de la hoja conectada |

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

## Modelo de datos (hoja "Mis Finanzas - Datos")

Cada pestaña es una tabla; la fila 1 son los encabezados. **Todas se leen y se
escriben por POSICIÓN de columna**, no por nombre: nunca reordenes ni borres
columnas, y cualquier columna nueva va al final (en `src/lib/sheets.ts`, `HOJAS`
es la fuente de verdad). La app corrige el encabezado de una pestaña si no coincide.

| Pestaña | Columnas (en orden) |
|---|---|
| Bolsillos | id, nombre, porcentaje, tipo, color, saldo_inicial, activo |
| Cuentas | id, nombre, tipo, saldo_inicial, activo, bolsillo_fijo_id |
| Movimientos | id, fecha, tipo, monto, bolsillo_id, bolsillo_destino_id, cuenta_id, cuenta_destino_id, categoria_id, descripcion, gasto_fijo_id, origen, conciliado, grupo_id, es_quincena |
| Categorias | id, nombre, tipo, bolsillo_default_id |
| GastosFijos | id, nombre, monto, frecuencia, dia, bolsillo_id, categoria_id, activo, proximo_pago, ultimo_pago |
| Metas | id, nombre, monto_objetivo, fecha_objetivo, bolsillo_id, bolsillo_origen_default_id, estado, notas |
| Prestamos | id, persona, monto, fecha_prestamo, fecha_esperada, monto_pagado, estado, tipo_registro, movimiento_id, notas |
| Deudas | id, acreedor, monto, fecha_deuda, fecha_vencimiento, monto_pagado, estado, tipo_registro, movimiento_id, notas |
| Inversiones | id, nombre, tipo, monto_invertido, monto_retornado, fecha, estado, tipo_registro, bolsillo_id, cuenta_id, movimiento_id, notas |
| Config | clave, valor (pares clave/valor: moneda, ciclo, historial de forma de pago, etc.) |

Notas: los saldos no se guardan, se calculan de `saldo_inicial` + movimientos.
`es_quincena` significa "pago principal del ciclo" (el nombre es histórico).
Los bolsillos/cuentas/categorías archivados se marcan `activo = FALSE`, no se borran.

### Primer arranque: cómo encuentra una hoja existente

La app nunca crea un archivo por su cuenta (`prepararArranque` en `sheets.ts`):

1. Si este navegador ya guardó el id de la hoja y el archivo existe, lo usa.
2. Si no (otro dispositivo, navegador nuevo, incógnito), busca en Drive las hojas
   de la app (por nombre "Mis Finanzas - Datos" o por una etiqueta interna). Con el
   permiso `drive.file` solo ve archivos que la propia app creó o que el usuario abrió con ella.
   - Una sola → la conecta sola.
   - Varias, ninguna o la búsqueda falla → pregunta: elegir una, pegar el enlace de la
     hoja, o crear una nueva (el asistente de primera configuración sigue a eso).
3. Al conectar, completa pestañas o encabezados que falten; una pestaña con datos nunca
   recibe datos iniciales.

## Despliegue en Vercel

- **Build command**: `npm run build` — **Output directory**: `dist` (Vite).
- `vercel.json` trae el *rewrite* de la SPA (`/(.*)` → `/index.html`; los archivos
  estáticos, el `sw.js` y el manifest se sirven antes) y las cabeceras de seguridad.
- **Preview vs producción**: cada rama/PR genera un *preview* con URL propia. Prueba
  ahí (sesión de Google, páginas, instalación) antes de promover a producción. Un
  origen nuevo (el del preview) debe estar en los *Authorized JavaScript origins* de Google.

## Configurar Google Cloud

1. En Google Cloud Console crea un proyecto y habilita **Google Sheets API** y **Google Drive API**.
2. *APIs y servicios → Credenciales → ID de cliente de OAuth → Aplicación web*.
   En **Authorized JavaScript origins** agrega `http://localhost:5173` y el dominio de Vercel
   (sin barra final). No se usa *redirect URI* (modelo de token con ventana emergente).
3. Copia el Client ID a `src/lib/googleConfig.ts` (el Client ID es público por diseño).
4. **Pantalla de consentimiento**: en modo **Testing** solo entran los *test users* que agregues a mano
   (**máximo 100**); los demás ven un bloqueo. Para abrirla a más gente hay que pasar a
   **Production** (marca, dominio, política de privacidad). Los permisos son
   `drive.file` (solo archivos de la app, no sensible), `openid`, `email` y `profile`.

## PWA (app instalable)

- Android Chrome: menú → *Instalar app*. iPhone Safari: Compartir → *Añadir a pantalla de inicio*.
- El service worker (workbox, `generateSW`) **solo guarda el "shell"** estático (HTML, JS, CSS,
  íconos). **Nunca** intercepta ni guarda `googleapis.com`, `accounts.google.com` ni ninguna API:
  tus datos siempre vienen de Google. Sin internet la app abre y muestra "Sin conexión".
- Cuando hay una versión nueva aparece el aviso "Hay una versión nueva" con el botón **Actualizar**;
  nunca se recarga sola a mitad de una edición.
- **Interruptor de emergencia**: si la app queda "pegada" a una versión vieja o el worker falla,
  abre `https://TU-DOMINIO/?sin-cache=1`. Desregistra el service worker, borra las cachés y recarga.
  (Esa URL no pasa por el worker: siempre va a la red.)
- Íconos: `public/icons/icono.svg` y `icono-maskable.svg` son la fuente; `npm run iconos` regenera los PNG.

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
  components/   Componentes reutilizables (Layout, navegación, modales, avisos PWA)
  pages/        Pantallas (una por ruta)
  lib/          Lógica: autenticación con Google, Google Sheets, cálculos, formato, reglas del service worker
  types/        Tipos TypeScript del modelo de datos
public/         manifest, íconos, tema.js, sin-cache.js (archivos estáticos)
scripts/        csp-modo.mjs, generar-iconos.mjs
docs/           Auditoría, prompts de trabajo e instructivos (PDF)
```

Las pruebas viven junto al código (`*.test.ts`); usan un Google falso en
`src/lib/pruebas/googleFalso.ts`, nunca una hoja real.
