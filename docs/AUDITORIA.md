# Auditoría de "Mis Finanzas" — técnica, funcional y de UX

Fecha: 2026-12-21 · Rama auditada: `main` (commit `e1aa32f`) · Alcance: todo `src/`, configuración, dependencias y repositorio.

**Cómo se hizo.** La auditoría fue estática: se leyó el código fuente completo de la capa de datos, de los motores y de las pantallas, y se ejecutaron `npm audit`, `npm run build` y `npm run test`. **No hubo sesión en vivo** porque nadie inició sesión con la cuenta de Google de prueba; todo lo que depende de ejecutar la app quedó marcado como *"no verificado en vivo"*. En la tabla, **V** = verificado leyendo el código o con la salida de un comando; **S** = sospechado (comportamiento en tiempo de ejecución o de Google que no se pudo observar).

Estado base:
- `npm run build`: OK. Chunk principal `index-*.js` de 457,96 kB (121,95 kB gzip), `useChartTheme-*.js` de 329,91 kB (Recharts), `Estadisticas` 98 kB, `Inversiones` 20 kB.
- `npm run test`: OK. 3 archivos, 128 pruebas (ciclo 88, deudas 25, autonomía 15).

---

## 1. Resumen ejecutivo

El núcleo financiero (motor de ciclos, saldos y deudas) está bien pensado, es puro y en buena parte tiene pruebas. La UI es cuidada y en español natural. Los problemas serios están en tres lugares: **la integridad de los datos en la hoja** (escrituras por número de fila, operaciones de varios pasos sin compensación, borrados y ediciones que dejan registros enlazados desincronizados), **la primera vez** (valores por defecto religiosos y colombianos, sin guía, y un archivo duplicado en cada dispositivo nuevo) y **el modelo de sesión** (token de 1 h con refresco por popup).

**Top 5 riesgos**
1. Un dispositivo nuevo crea en silencio una hoja nueva y vacía: el usuario cree que perdió sus datos (A-02).
2. *Saldos iniciales* escribe filas "viejas" por posición y puede revertir o pisar bolsillos y cuentas (C-03).
3. Borrar o editar movimientos enlazados (abonos, pagos de deuda, pagos de fijos) desincroniza `monto_pagado`, `proximo_pago` y los saldos (E-01, E-02, E-03).
4. Escrituras de varios pasos sin atomicidad: pagar un fijo dos veces al reintentar, abonos a medias (C-04).
5. El refresco del token puede cerrar la sesión: hay una carrera entre varios 401 y el popup de GIS puede estar bloqueado (C-01, C-02).

**Top 5 quick wins** (sin cambios de esquema)
1. Plantillas de bolsillos neutras y gasto por defecto en el bolsillo `gasto` (A-01, A-03).
2. Bloquear Borrar y Editar en movimientos enlazados, con un mensaje que lleve a la página dueña (E-01, E-02).
3. Reordenar *Configuración* y agregar un checklist de primeros pasos en Inicio (A-04).
4. Que *Saldos iniciales* lea del store y use `updateRowById` (C-03).
5. Arreglar el apilado del modal sobre la barra inferior, `viewport-fit=cover`, el mensaje de éxito en transferencia y fijos, y el envío con Enter (F-02, G-05, B-04, B-05).

---

## 2. Hallazgos

Severidad: Crítico / Alto / Medio / Bajo · Esfuerzo: S (< 2 h), M (medio día), L (1 día o más).

### A. Experiencia de primera vez

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| A-01 | Alto | `src/lib/sheets.ts:330-334`, `:341`, `:383` | La semilla crea *Diezmo 10 %* y *Ofrenda 5 %* (religiosos), la cuenta *Bancolombia* y la moneda `COP` fija. El primer ingreso reparte automáticamente un 15 % a Diezmo y Ofrenda (`calculos.ts:186`) sin que nadie lo haya pedido. | Sembrar algo mínimo y neutro (*Gastos del día a día 100 %*, cuenta *Cuenta principal* y *Efectivo*) y ofrecer plantillas en el onboarding (ver sección 3). | S | V |
| A-02 | Crítico | `src/lib/sheets.ts:586-592`; `Diagnostico.tsx:222-244` | Sin un id en `localStorage` (otro celular, otro navegador, modo incógnito), `inicializarDatos` **crea otra hoja vacía** sin preguntar. El usuario ve todo en $0 y queda un duplicado en Drive. Para recuperarse hay que ir a Diagnóstico y pegar el **id pelado**: la URL completa falla (`sheets.ts:614`). | 1) Antes de crear, buscar con `drive.files.list` (`q: name='Mis Finanzas - Datos' and trashed=false`, o mejor `appProperties`). Con `drive.file` se listan los archivos creados por la misma app. El comentario de `sheets.ts:566-569` dice lo contrario; **hay que verificarlo**. 2) Si no aparece, preguntar "¿Ya usas Mis Finanzas en otro dispositivo?" y aceptar una URL o el Google Picker. | M | V (comportamiento) / S (que `files.list` funcione) |
| A-03 | Alto | `src/pages/RegistrarEgreso.tsx:44-45` | El primer gasto sale por defecto del **primer bolsillo**. Con la semilla es *Diezmo*, no *Gastos generales*. | Usar por defecto el bolsillo `tipo === 'gasto'`, o el último usado. | S | V |
| A-04 | Alto | `src/components/OnboardingFrecuencia.tsx:35-41`; `src/pages/Configuracion.tsx:22-117`; `navItems.ts:39` | El único paso guiado es la frecuencia. Después, *Configuración* es una página larga con un orden al revés: **"Cambió mi situación laboral" va primero** y *Saldos iniciales* aparece **antes** de definir bolsillos y cuentas. En móvil, "Ajustes" es el ítem 11 de 11 y queda fuera de pantalla. Inicio no tiene ningún llamado a configurar. | Asistente de 5 pasos (sección 3) y una tarjeta "Primeros pasos" en Inicio hasta completarla. Reordenar Configuración: Cuentas, Bolsillos, Saldos iniciales, Frecuencia, Categorías, Préstamos/Deudas/Inversiones iniciales, y al final Cambio de situación y Diagnóstico. | M | V |
| A-05 | Medio | `src/components/SaldosIniciales.tsx:62-63`, `:176` | El saldo inicial exige repartir a mano el dinero de cada cuenta entre 5 bolsillos para que "cuadre", y aun así permite guardar descuadrado (`disabled={guardando}`). | Botón "Repartir según mis %" y otro "Todo a Gastos del día a día". Avisar antes de guardar descuadrado. | S | V |
| A-06 | Medio | `src/pages/Login.tsx:41-43`, `:65-67`; `src/lib/googleAuth.ts:125`, `:97` | El login no explica qué hace la app ni dónde quedan los datos. "Acceso a Google Sheets y Drive" suena a más de lo que pide (`drive.file`). Cada login manual fuerza `prompt: 'consent'`, y los errores de OAuth se muestran crudos (`popup_closed`, `access_denied`). | Texto: "Tus datos se guardan en una hoja de cálculo en *tu* Google Drive. La app solo puede ver los archivos que ella misma crea." Usar `prompt: ''` o `select_account`. Traducir los códigos de error. | S | V |
| A-07 | Medio | `src/components/FrecuenciaPagoConfig.tsx:320-324`, `:243-244` | Dentro del modal de onboarding aparece el texto "usa «Cambió mi situación laboral», arriba", que no existe en ese contexto, y fechas en ISO crudo. | Envolver ese texto con `!onboarding` y formatear las fechas. | S | V |
| A-08 | Bajo | `src/pages/Inicio.tsx:44`, `:220-236`; `Cuentas.tsx:9-50`; `Bolsillos.tsx:27-115` | "Bienvenido." en masculino. Cuentas y Bolsillos no tienen estado vacío ni enlace "Editar en Configuración". | "Te damos la bienvenida", estados vacíos con una acción y enlace a la edición. | S | V |
| A-09 | Medio | `src/lib/sheets.ts:461-466`, `:590-591` | Si `escribirDatosIniciales` falla después de crear el archivo, el id no se guarda, y "Reintentar" crea **otro** archivo. | Guardar el id justo después de crear el archivo y completar la semilla de forma idempotente (ya existe `sincronizarEncabezados`). | S | V |

### B. Flujos diarios

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| B-01 | Alto | `src/pages/Fijos.tsx:364`, `:389` | **Editar** un gasto fijo (aunque sea solo el nombre) recalcula `proximo_pago` desde hoy. Un fijo vencido deja de estar vencido y desaparece su reserva. | En modo edición, conservar `proximo_pago` salvo que cambien la frecuencia o el día. | S | V |
| B-02 | Medio | `FinanzasContext.tsx:178-189`; `RegistrarEgreso.tsx:97`; `RegistrarIngreso.tsx:280`; `TransferirCuenta.tsx:63`; `EditarMovimiento.tsx:115` | Cada guardado espera `await refrescar()`, que relee 10 hojas completas, antes de navegar. El usuario ve "Guardando…" durante varios viajes de ida y vuelta (no verificado en vivo). | Actualización optimista del store (agregar o quitar la fila localmente), navegar enseguida y refrescar en segundo plano. Ver C-05. | M | V |
| B-03 | Medio | `src/lib/format.ts:45-50` | `parseMontoInput` borra todo lo que no es dígito: "12.500,50" se convierte en 1.250.050 y "$ 1.500.000,00" en 150.000.000. Solo lo advierte la vista previa en letra pequeña. | Si hay coma decimal, descartar los decimales (COP no los usa) o rechazar el valor con un mensaje. Agregar pruebas. | S | V |
| B-04 | Medio | `TransferirCuenta.tsx:64` + `Cuentas.tsx` (no lee `okMsg`); `Fijos.tsx:260-263` | La transferencia navega con `okMsg`, pero Cuentas no lo muestra. El pago de un fijo cierra el modal sin ningún mensaje y deja al usuario en /fijos aunque haya llegado desde Inicio. Transferir solo es accesible desde Cuentas. | Mostrar el mensaje, volver a la pantalla de origen y agregar un acceso "Transferir" en Inicio y Movimientos. | S | V |
| B-05 | Medio | Ninguna página usa `<form>`; botones `type="button"` (p. ej. `RegistrarEgreso.tsx:262-264`) | Enter (o "Ir" en el teclado del celular) no envía el formulario. | Envolver en `<form onSubmit>` con el botón `type="submit"`. | S | V |
| B-06 | Medio | `RegistrarIngreso.tsx:74-76`, `:39` | El tipo de ingreso por defecto es "extra". Si el sueldo no está en una categoría llamada salario, quincena o sueldo, el ciclo nunca arranca. | Si no hay un pago principal en el ciclo actual y el monto es parecido al último principal, sugerir "¿Es tu pago?". | S | V |
| B-07 | Medio | `RegistrarIngreso.tsx:640`, `:316` | En modo multicuenta la pista de validación depende de `montoNum`, que está oculto: el botón queda deshabilitado sin explicación. | Mostrar los errores sin depender de `montoNum`. | S | V |
| B-08 | Bajo | `Movimientos.tsx:72-73` | El mensaje de éxito nunca se borra (ni el `history.state`) y reaparece al volver atrás. | Limpiarlo como en `Fijos.tsx:91` y cerrarlo solo a los 4 s. | S | V |
| B-09 | Bajo | `Movimientos.tsx:196-263`, `:161-168` | Sin paginación ni búsqueda: se pinta todo el historial. El filtro por tipo omite préstamos e inversiones. | Paginar por mes y agregar búsqueda por texto. | M | V |
| B-10 | Bajo | `Fijos.tsx:461-467`, `:353-356` | El día del fijo acepta 0 (si se borra el campo) y queda guardado "Mensual, día 0". | Validar 1–31 (o 0–6 si es semanal). | S | V |
| B-11 | Medio | Global | No hay deshacer: todo borrado es definitivo ("Esta acción no se puede deshacer", `Movimientos.tsx:326`). | Toast "Movimiento borrado · Deshacer" que reescribe la fila (ya se tiene en memoria). | M | V |

### C. Técnico: rendimiento y capa de datos

**Llamadas a la API de Google por acción** (contadas en el código; no verificado en vivo):

| Acción | Llamadas | Detalle |
|---|---|---|
| Abrir la app (hoja existente) | 13 | `verificarArchivo` 1 + `sincronizarEncabezados` 2 (3 si corrige) + `refrescar` 10 |
| Primera vez (hoja nueva) | ~14 | crear 1 + semilla 1 + encabezados 2 + 10 |
| Registrar gasto, ingreso o transferencia | 11 | `append` 1 + 10 |
| Editar movimiento | 12 | GET de **Movimientos completa** + PUT + 10 |
| Borrar movimiento | 12–13 | GET completo + metadatos (1.ª vez) + `batchUpdate` + 10 |
| Pagar fijo / abono a préstamo | 13 | `append` + GET hoja + PUT + 10 |
| Guardar *Saldos iniciales* (semilla: 2 cuentas + 5 bolsillos) | 19 | 2 GET + **7 PUT secuenciales** + 10 |
| Guardar *Frecuencia de pago* | ~19 | `guardarHistorialCiclo` (GET + hasta 4 escrituras secuenciales) + 3 × `upsertConfig` (GET + PUT cada uno) + 10 |

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| C-01 | Alto | `src/lib/sheets.ts:282-288`; `googleAuth.ts:117-122`; `AuthContext.tsx:245-255` | Si el token vence, los 10 GET paralelos de `refrescar` reciben 401 y **cada uno** llama a `refrescarToken`. `solicitarToken` rechaza la solicitud pendiente anterior ("reemplazada"), el `catch` del refrescador ejecuta `cerrarLocal()` y **el usuario queda deslogueado**. | Desduplicar el refresco: una sola promesa compartida mientras haya uno en curso. No cerrar sesión cuando el rechazo sea "reemplazada". | S | S (alta confianza) |
| C-02 | Alto | `AuthContext.tsx:149-165`; `googleAuth.ts:125` | El refresco "silencioso" del modelo de token de GIS abre un popup. Disparado desde un `setTimeout` (sin gesto del usuario) suele bloquearse, y en móvil el temporizador se congela en segundo plano. En la práctica, la sesión probablemente dura alrededor de 1 h. | Si el refresco falla, no cerrar sesión: mostrar un banner "Toca para reconectar" (el gesto permite el popup) y conservar el estado. A largo plazo, valorar el flujo de código con un backend mínimo. | M | S (no verificado en vivo) |
| C-03 | Crítico | `src/components/SaldosIniciales.tsx:30-31`, `:51`, `:75-86`; `sheets.ts:759-773` | *Saldos iniciales* guarda `fila = i + 2` **una sola vez al montar** y escribe `updateRow` por posición con la copia vieja de la fila. Si en la misma página el usuario borra un bolsillo (borrado físico, `BolsillosConfig.tsx:343-344`) o cambia porcentajes y nombres, al guardar los saldos **resucita o pisa filas**. Pasa lo mismo con dos pestañas o dos dispositivos. | Leer del store de `FinanzasContext`, escribir solo `saldo_inicial` por id con `updateRowById` (o `batchUpdate` de rangos recién localizados) y releer tras cada cambio. | S | V |
| C-04 | Alto | `Fijos.tsx:601`, `:614`; `Prestamos.tsx:287`, `:305`, `:492`, `:512`; `Inversiones.tsx:460`, `:478`, `:672`, `:691`; `Metas.tsx:298`, `:300`, `:500`, `:519`, `:543`; `BolsillosConfig.tsx:107-137` | Operaciones de 2 a 4 escrituras sin compensación. Si falla la segunda, queda el movimiento escrito sin actualizar la ficha, y **reintentar duplica** (pagar un fijo dos veces). Solo `Deudas.tsx:333` y `:608` revierten. | Generalizar el patrón de Deudas: un helper `ejecutarConCompensacion([...pasos])` que deshaga lo ya escrito, e idempotencia por id generado antes del primer intento. | M | V |
| C-05 | Medio | `FinanzasContext.tsx:178-189`; `sheets.ts:639-651`, `:829-838` | Siempre se leen hojas enteras: 10 GET separados por refresco (podría ser **1** `values:batchGet`), y cada update o delete por id descarga otra vez toda la hoja Movimientos. Con miles de movimientos, cada guardado baja el historial 2 veces. La cuota de Sheets (lecturas por minuto y por usuario) puede producir 429. | 1) Un solo `batchGet` con `valueRenderOption=UNFORMATTED_VALUE`. 2) Caché de id → fila invalidada por las escrituras. 3) Actualización optimista (B-02). | M | V (cuota: S) |
| C-06 | Alto | `sheets.ts:829-907`; `upsertConfig` `:693-702`; `guardarHistorialCiclo` `:733-743` | Todas las actualizaciones se hacen por **número de fila** calculado con una lectura previa. Si otra pestaña o dispositivo borra una fila entre la lectura y la escritura, se **sobrescribe otro registro**. No hay control de concurrencia. | Antes del PUT, releer `A{fila}` y comprobar el id (o usar `batchUpdate` con `DataFilter` y developer metadata por fila). Aviso "datos cambiados en otro dispositivo, recarga". | M | V (código) / S (carrera) |
| C-07 | Medio | `sheets.ts:264-307` | No hay reintentos con backoff ante 429 o 5xx, ni timeout, ni detección de sin conexión. Los errores muestran el JSON crudo de Google (`Google API respondió 500: {...}`). | Reintento exponencial (3 intentos) en 429/5xx, `AbortController` de 20 s, `navigator.onLine` y mensajes humanos. | S | V |
| C-08 | Medio | `sheets.ts:643` (FORMATTED_VALUE por defecto), `:665` (RAW), `:230-234` | Los números se escriben como texto (RAW) y se leen con formato. Si el usuario edita una celda en la hoja con formato local ("1.500.000" o "$ 50.000"), `Number()` devuelve NaN o 1,5 y **se convierte en 0 en silencio**. | Leer con `valueRenderOption=UNFORMATTED_VALUE`; escribir números como número (`USER_ENTERED` solo en columnas numéricas o `numberValue`). Registrar una advertencia cuando una celda no se pueda interpretar. | S | S |
| C-09 | Medio | `sheets.ts:533-550`, `:247-253` | Los datos se leen **por posición** y `sincronizarEncabezados` reescribe la fila 1 si no coincide. Si alguien inserta o reordena una columna en la hoja, los datos se desalinean en silencio y el encabezado "se repara" encima. | Mapear las columnas por nombre de encabezado al leer, y solo **agregar** columnas faltantes al final. | M | S |
| C-10 | Medio | `AuthContext.tsx:125-132`; `DataContext.tsx:318-320`; `sheets.ts:184-185` | Cerrar sesión no limpia `spreadsheetId` en `sheets.ts`. Si otra cuenta entra sin recargar, `DataProvider` arranca con el id anterior y se salta el bootstrap: errores 404/403 para el usuario nuevo. | Limpiar `spreadsheetId` y `usuarioActualId` en `setAccessToken(null)` o con un `resetDatos()` llamado desde `cerrarLocal`. | S | V |
| C-11 | Medio | `FinanzasContext.tsx:326-358`, `:221-236`, `:321-324` | El `value` del contexto se crea en cada render (todos los consumidores se re-renderizan). `new Date()` dentro de `useMemo` hace que ciclo, reservas y vencimientos **no cambien al pasar la medianoche** si la app queda abierta. | `useMemo` del valor; un estado `hoy` que se actualice a medianoche o con `visibilitychange`. | S | V |
| C-12 | Medio | `router.tsx:3-31`; salida de `npm run build` | Chunk principal de 458 kB: solo Estadísticas e Inversiones son *lazy*. | `lazy()` para todas las páginas salvo Inicio; `manualChunks` para react y router. | S | V |
| C-13 | Bajo | `ciclo.ts:297-299`, `:467`, `:487`, `:512` | `regimenEn` hace `JSON.parse` del historial en cada llamada y se invoca por cada ingreso ancla, varias veces por render. | Parsear una vez por `config` y pasar el historial ya leído. | S | V |

### D. Seguridad y privacidad

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| D-01 | Medio | `AuthContext.tsx:48-75`; comentario contradictorio en `googleAuth.ts:1-6` ("se guarda en memoria") | El access token se guarda en `localStorage`. Un XSS podría robarlo: acceso `drive.file` durante ≤ 1 h. No se encontró `dangerouslySetInnerHTML`, `innerHTML` ni `eval` (búsqueda en `src/`) y React escapa el texto del usuario, así que el riesgo actual es bajo. | Mantenerlo, pero agregar CSP (D-02) y corregir el comentario. Alternativa: `sessionStorage` más refresco al abrir. | S | V |
| D-02 | Medio | `vercel.json:1-3` (solo `rewrites`) | No hay cabeceras de seguridad: sin CSP, sin `frame-ancestors` (clickjacking), sin `Referrer-Policy` ni `Permissions-Policy`. El script inline de tema (`index.html:8-15`) obliga a usar un hash en la CSP. | `headers` en vercel.json: `Content-Security-Policy: default-src 'self'; script-src 'self' https://accounts.google.com 'sha256-…'; connect-src 'self' https://*.googleapis.com https://oauth2.googleapis.com; frame-src https://accounts.google.com; img-src 'self' https://*.googleusercontent.com data:; frame-ancestors 'none'`, más `X-Content-Type-Options: nosniff` y `Referrer-Policy: strict-origin-when-cross-origin`. | S | V |
| D-03 | Medio | `npm audit --omit=dev`: `react-router` 6.x (alta) | **Alcanzable en el navegador**: open redirect con `\` o tab en `<Link>`/`navigate` (la app solo usa rutas internas e ids generados, así que la explotabilidad es baja) y ReDoS en `matchPath` (auto-DoS local). No aplica: la hidratación SSR. | `npm audit fix` (hay arreglo sin cambio mayor). | S | V |
| D-04 | Bajo | `npm audit` completo: 15 vulnerabilidades (3 críticas: tinypool/vitest; vite/esbuild, postcss, nanoid, browserslist, etc.) | **Todas son solo de desarrollo y no entran al bundle.** La de esbuild/vite sí afecta al **servidor de desarrollo** (cualquier web puede leer respuestas de `npm run dev`). Las de vitest/tinypool afectan solo al correr pruebas. | `npm audit fix` y, más adelante, actualizar vite y vitest (mayor). Mientras tanto, no dejar `npm run dev` abierto mientras se navega por otros sitios. | M | V |
| D-05 | Alto (si se comparte) | `googleConfig.ts:7-8` (client id público, es normal); consola de Google Cloud no visible | Si la pantalla de consentimiento sigue en modo **Testing**, solo entran hasta 100 *test users* agregados a mano, y los demás ven "app no verificada" o un bloqueo. `drive.file` no es sensible, así que pasar a **Production** requiere sobre todo verificar la marca (dominio propio, política de privacidad y términos). | Antes de compartir: dominio propio, página de privacidad, pasar a Production y restringir los *Authorized JavaScript origins* al dominio de Vercel. | M | S (no visible en el repo) |
| D-06 | Bajo | `git ls-files` | No se encontraron secretos (sin `.env` versionado; el client id de OAuth es público por diseño). El submódulo `apple-design-skill` apunta a un repositorio de terceros (`.gitmodules`). | Fijar el commit del submódulo o sacarlo del repositorio, ya que no se usa en el build. | S | V |

### E. Corrección funcional

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| E-01 | Crítico | `src/pages/Movimientos.tsx:247-257`, `:105-126`; `deudas.ts:17`; `Fijos.tsx:614-618`; `Prestamos.tsx:511-515` | En Movimientos se puede **borrar cualquier movimiento**, incluidos `deuda_pagada`, `deuda_recibida`, `prestamo_*`, `inversion_*` y pagos de fijos. La ficha enlazada conserva `monto_pagado`, `estado`, `ultimo_pago` y `proximo_pago`: la deuda sigue "pagada", el fijo sigue "pagado" y los saldos cambian. Es incoherente con Editar, que sí bloquea las deudas (`EditarMovimiento.tsx:65`). | Bloquear el borrado de movimientos enlazados y llevar al usuario a la página dueña, que hace la reversión completa. Para fijos: al borrar el pago, restaurar `proximo_pago` y `ultimo_pago`. | S | V |
| E-02 | Alto | `EditarMovimiento.tsx:65-80`, `:103-114` | Solo se bloquean las deudas. Editar el monto de `prestamo_devuelto`, `prestamo_otorgado` o `inversion_*` no toca `Prestamos.monto_pagado` ni `Inversiones.monto_*`. Editar una parte de un ingreso repartido (`grupo_id`) cambia una sola fila sin avisar. | Bloquear también préstamos e inversiones (o propagar el cambio). Para grupos: avisar y ofrecer "editar fecha o descripción de todo el grupo". | S | V |
| E-03 | Alto | `Prestamos.tsx:492-508` (`origen: 'manual'`, sin enlace), `:614-618` | Los abonos de préstamos no quedan enlazados al préstamo. Si se elimina el préstamo con "revertir", se borra el otorgamiento pero **los abonos siguen sumando** y el saldo queda inflado. Deudas sí lo resuelve con `origenAbonoDeuda` y `movimientosDeDeuda` (`deudas.ts:93-106`). | Replicar el patrón de Deudas: `origen = abono_prestamo:{id}` en los nuevos y un *matching* heurístico por descripción para los viejos, con confirmación. | M | V |
| E-04 | Alto | `CuentasConfig.tsx:306`, `:339`; `BolsillosConfig.tsx:315`, `:347`; `calculos.ts:148-155`; `FinanzasContext.tsx:219` | Al "eliminar" una cuenta o bolsillo con **saldo negativo**, no se mueve el saldo (`debeMover = saldo > 0`) y queda inactivo. El total y el cuadre siguen sumando las cuentas inactivas, pero las pantallas solo muestran las activas: aparece un negativo invisible en "Patrimonio líquido". | Exigir saldo 0 (mover también los negativos) o mostrar las inactivas con saldo ≠ 0. | S | V |
| E-05 | Medio | `BolsillosConfig.tsx:319-348`; `calculos.ts:191-197` | Desactivar o borrar un bolsillo con porcentaje no reajusta los demás. El reparto manda en silencio la diferencia al bolsillo `gasto` (borrar Diezmo hace que su 10 % vaya a Gastos generales). | Al eliminar, pedir a dónde va su porcentaje (con sugerencia) y bloquear si la suma no queda en 100. | S | V |
| E-06 | Medio | `Categorias.tsx:80`, `:331-332` | Borrar una categoría en uso deja los movimientos "Sin categoría" y los gastos fijos con un `categoria_id` colgante; no ofrece reasignar. | Ofrecer "mover a la categoría X" (como bolsillos y cuentas) o permitir solo archivar. | S | V |
| E-07 | Medio | `calculos.ts:293-301` | Un fijo **quincenal** con día > 15 calcula la 2.ª fecha como `min(día+15, fin de mes)`: día 20 da los días 20 y 30/31, en lugar de 5 y 20. | Si el día es mayor que 15, usar día−15 y día. Agregar pruebas. | S | V |
| E-08 | Medio | `Categorias.tsx:111-122`, `:270-286`; grep de `bolsillo_default_id` (solo se escribe) | La opción "bolsillo por defecto" de las categorías es **función muerta**: ninguna pantalla la lee. | Usarla en `RegistrarEgreso` al elegir la categoría (es un quick win que además resuelve A-03). | S | V |
| E-09 | Medio | `calculos.ts:77-136`, `:646-671`, `:700-728` | La regla "cómo afecta cada tipo" está duplicada 3 veces (`aplicarMovimiento`, `deltaTotalCuentas`, `deltaBolsillo`). Ya divergen: los saldos ignoran ids inexistentes (`:70-74`) pero `seriedPatrimonio` cuenta cualquier `cuenta_id`, así que el último punto de la gráfica puede no coincidir con el total de Inicio. | Una sola tabla `efecto(tipo) → {bolsillo: ±1, cuenta: ±1, destino…}` usada por las tres. | S | V |
| E-10 | Medio | `src/lib/*.test.ts`; búsqueda de nombres | Las pruebas cubren ciclos, deudas, autonomía y algunas agregaciones. **No hay pruebas** de `calcularReparto`, `calcularProximoPago`, `estadoGastoFijo`, `reservasPorBolsillo`, `aporteSugerido`, `estadoMeta`, `estadoPrestamo`, `ritmoGastoCiclo`, `parseMontoInput` ni de la (de)serialización de filas de `sheets.ts`. | Agregar pruebas: reparto (redondeo, suma ≠ 100), fijos (quincenal día > 15, fin de mes, anual), reservas, `parseMontoInput` y `objetoDesdeFila`/`filaDesdeObjeto`. | M | V |
| E-11 | Bajo | `calculos.ts:899-900` | Una meta queda "atrasada" si faltan menos de 7 días aunque vaya en camino. | Comparar el progreso con el ritmo esperado. | S | V |
| E-12 | Bajo | `calculos.ts:963-984` | `totalInvertido` cuenta solo las activas, pero `resultadoNeto` usa todas: confunde cuando se muestran juntos. | Etiquetar con claridad o unificar. | S | V |
| E-13 | Bajo | `EditarMovimiento.tsx` (validación `montoNum <= 0`) | Un `ajuste` negativo (creado por Diagnóstico) no se puede editar. | Permitir negativos en `ajuste`. | S | V |

Fechas: `hoyLocal`, `desdeISO`, `aISO` y `diffDias` trabajan en hora local con `Math.round`, así que no se detectó ningún desfase por UTC (V).

### F. UX, textos y consistencia visual

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| F-01 | Alto | `navItems.ts:28-40`; `Layout.tsx:167-181` | La barra inferior móvil tiene **11 ítems** con scroll horizontal (`basis-[19%]`, etiquetas de 10 px) y no indica que hay más. Deudas, Inversiones y Ajustes quedan ocultos. Las acciones diarias (+Gasto, +Ingreso) no están en la navegación. | 4 pestañas (Inicio, Movimientos, Bolsillos, Más) y un botón central "+" que abra Gasto / Ingreso / Transferir. "Más" agrupa Fijos, Metas, Préstamos, Deudas, Inversiones, Estadísticas y Ajustes. | M | V |
| F-02 | Alto | `ui.tsx:10`; `Movimientos.tsx:275`; `Layout.tsx:167` | Los modales y la barra inferior comparten `z-20` y la barra va después en el DOM, así que se pinta **encima** del modal. Puede tapar los botones de acción en pantallas bajas y deja la navegación activa (no verificado en vivo). | Modales con `z-50` y un portal a `document.body`. | S | V (apilado) / S (efecto visual) |
| F-03 | Medio | `EditarMovimiento.tsx:145` (`Tipo: {tipo}`); `Inicio.tsx:63-68`; `navItems.ts:29-37`; `RegistrarEgreso.tsx:114` vs `:183`; `Bolsillos.tsx:83`, `:91` | Jerga y slugs crudos ("transferencia_cuenta", "acumula", "banco"). Se mezclan "Gasto" y "Egreso". "Cuadrado/Descuadre", "Disp. real", "régimen", "tolerancia" y abreviaturas como "Movs", "Stats", "Prést.", "Inv.". "Bolsillo" nunca se explica. | Glosario de UI: Gasto (nunca Egreso), "Tus cuentas y tus bolsillos coinciden ✓", "Disponible", "Esperando tu pago"; usar las etiquetas de `Movimientos.tsx:16-66` en Editar; y una ayuda (ⓘ) "¿Qué es un bolsillo?". | S | V |
| F-04 | Medio | `Movimientos.tsx:228`; `Fijos.tsx:172`, `:66`; `Inicio.tsx:350`; `FrecuenciaPagoConfig.tsx:243-244` | Fechas en ISO (`2026-12-21`) en las listas, mientras que `CicloActualCard.tsx:35` sí usa `es-CO`. | Un helper `formatFecha()` ("21 dic") en todas partes. | S | V |
| F-05 | Medio | `index.css:6` (`color-scheme: light`), `:30`; `App.tsx:134`; `DataContext.tsx:362`, `:388`; `CuentasConfig.tsx:246`; `Fijos.tsx:307` | Huecos del modo oscuro: los selectores nativos de fecha y los scrollbars quedan claros; las pantallas de carga y error, en blanco; hay inputs sin `dark:`. | `color-scheme: light dark` con `.dark { color-scheme: dark }`, y variantes `dark:` en esos puntos. Usar `inputCls` de `ui.tsx` en lugar de clases copiadas. | S | V |
| F-06 | Medio | `useChartTheme.ts:5-7`; `Estadisticas.tsx:406-407`, `:467`, `:695-705` | Los gráficos no reaccionan al cambio de tema hasta el siguiente render. Ingreso y gasto se distinguen solo por verde y rojo; las etiquetas de porcentaje se solapan en las tortas; el eje muestra "MM-DD". | Suscribirse al tema (`MutationObserver` o contexto); usar patrones o etiquetas directas; agrupar "Otros" por debajo del 5 %. | S | V (código) / S (visual) |
| F-07 | Bajo | `RegistrarIngreso.tsx:586-587` | "faltan -$ 5.000" cuando el reparto se pasa del total. | "Te pasaste por $5.000". | S | V |

### G. Accesibilidad y móvil

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| G-01 | Medio | `ui.tsx:10-12`; copias en `BolsillosConfig.tsx:357`, `CuentasConfig.tsx:349`, `Categorias.tsx:257`, `:325`, `Movimientos.tsx:275` | Los modales no tienen `aria-labelledby`, foco inicial, trampa de foco, cierre con Esc, devolución del foco ni bloqueo del scroll. Hay 5 implementaciones distintas. | Un único `Modal` accesible (se puede usar `<dialog>` nativo) y sustituir las copias. | M | V |
| G-02 | Medio | `RegistrarIngreso.tsx:436-456`, `:559-565`; `Movimientos.tsx:156-181`; `BolsillosConfig.tsx:161-185`; `CuentasConfig.tsx:137-156`, `:220-247`; `Categorias.tsx:96-122`; `Fijos.tsx:299-316` | Inputs sin nombre accesible (solo un placeholder o ni eso). El *switch* de fijos no tiene nombre. Los enlaces "Editar"/"Borrar" repiten la misma `aria-label` sin decir cuál. | `<label>` o `aria-label` con el contexto ("Borrar gasto Mercado 21 dic"). | S | V |
| G-03 | Medio | `Movimientos.tsx:239-257`; `Fijos.tsx:198-217`, `:306`; `BolsillosConfig.tsx:196`; `CicloActualCard.tsx:89`; `Layout.tsx:64` | Objetivos táctiles por debajo de 44 px (enlaces `text-xs`, interruptor de 20 px, puntos de color de 20 px, checkboxes de 16 px). | Mínimo `min-h-[44px] min-w-[44px]` en los controles. | S | V |
| G-04 | Medio | `Movimientos.tsx:159`, `:173`; `RegistrarIngreso.tsx:439`, `:455`, `:564` | Inputs con `text-sm` (< 16 px): iOS Safari hace zoom al enfocarlos. | `text-base` en los inputs en móvil. | S | V |
| G-05 | Medio | `index.html:5`; `Layout.tsx:167` | `pb-[env(safe-area-inset-bottom)]` no hace nada sin `viewport-fit=cover`. En iPhone con barra de gestos la navegación queda pegada al indicador de inicio. | `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. | S | V |
| G-06 | Medio | No existe `public/`; `index.html`; `vite.config.ts` | No es una PWA: sin manifest, íconos, favicon, `apple-touch-icon` ni service worker. No se puede "instalar" ni abre sin conexión. | `vite-plugin-pwa` con manifest, íconos de 192/512 px y caché solo del *shell* (nunca de datos financieros). | M | V |
| G-07 | Bajo | `Layout.tsx:129`, `:167`; `router.tsx` | Los dos `<nav>` no tienen `aria-label`; no hay *skip link* ni anuncio o foco al cambiar de ruta; no hay `ScrollRestoration`. | Agregar todo lo anterior. | S | V |
| G-08 | Bajo | `Inicio.tsx:265-270`; `Bolsillos.tsx:192-197`; `AutonomiaCard.tsx:145`; `Estadisticas.tsx:283-292`; `BolsillosConfig.tsx:191-201`; `FrecuenciaPagoConfig.tsx:184-209` | Barras de progreso sin `role="progressbar"` (Deudas sí lo tiene, `Deudas.tsx:188-191`). Chips y colores sin `aria-pressed`. Radios personalizados sin navegación con flechas. | Copiar el patrón de Deudas; `aria-pressed`; *roving tabindex*. | S | V |

### H. Mantenibilidad

| ID | Sev. | Evidencia | Problema | Arreglo recomendado | Esf. | V/S |
|---|---|---|---|---|---|---|
| H-01 | Medio | `grep "es_quincena: false"`: 16 literales en 9 archivos (Inversiones 4, Metas 3, Deudas 2, Prestamos 2…) | Se repite la construcción completa de `MovimientoRow` campo por campo; cada columna nueva obliga a tocarlas todas. | `nuevoMovimiento(parcial: Partial<MovimientoRow> & {tipo, monto})` en `lib/movimientos.ts`. | S | V |
| H-02 | Medio | `wc -l`: Inversiones 1131, calculos 984, sheets 978, Metas 807, ciclo 800, Deudas 794, Estadisticas 765, Fijos 725, RegistrarIngreso 670, Prestamos 666 | Archivos grandes con 5 a 7 componentes cada uno (Inversiones: `:58`, `:306`, `:402`, `:631`, `:772`, `:909`, `:1059`). | Dividir por carpeta (`pages/inversiones/{Lista,Form,Retorno,Eliminar}.tsx`). | M | V |
| H-03 | Medio | `PrestamosIniciales.tsx` vs `DeudasIniciales.tsx` (≈ 95 % iguales); `ModalEliminar` en `BolsillosConfig.tsx:291-434` vs `CuentasConfig.tsx:286-422`; `PALETA` ×3; `DIAS_SEMANA` ×3; `TIPO_OPTIONS` ×2; `ultimoDiaMes`/`fechaAcotada` ×2-3 (`calculos.ts:261-270`, `ciclo.ts:127-136`, `Estadisticas.tsx:72`); el filtro `activo && tipo !== 'meta'` más de 9 veces | Lógica y UI duplicadas que ya divergen (dark mode, validaciones). | Componentes genéricos (`RegistroInicialForm`, `ModalEliminarConTraslado`), constantes compartidas y listas derivadas en el store (`bolsillosActivos`, `cuentasActivas`). | M | V |
| H-04 | Medio | `package.json` (`"lint": "tsc --noEmit"`); `AuthContext.tsx:228` (`eslint-disable` sin ESLint) | No hay linter real (hooks, a11y, imports). Hay importaciones después de código en `router.tsx:26-31`. | ESLint con `react-hooks`, `jsx-a11y` y `@typescript-eslint`; Prettier. | S | V |
| H-05 | Bajo | `git ls-files`: `tsconfig.app.tsbuildinfo`, `tsconfig.node.tsbuildinfo`, 2 PDF, 9 `PROMPT*.md`, submódulo | Artefactos versionados: **`npm run build` modificó `tsconfig.app.tsbuildinfo` durante esta auditoría** (se restauró con `git checkout`). Los PROMPTS y PDFs ensucian la raíz. | `*.tsbuildinfo` a `.gitignore` y `git rm --cached`; mover PROMPTS y PDFs a `docs/`. | S | V |
| H-06 | Bajo | `DataContext.tsx:111` (`useData` sin uso); `sheets.ts:914` (`getSpreadsheetUrl` sin uso); `bolsillo_default_id` (E-08); `calculos.ts:686` (`seriedPatrimonio`, con errata); columna `es_quincena` = "pago principal" | Código muerto y nombres engañosos. | Borrar o usar; renombrar con alias de compatibilidad. | S | V |
| H-07 | Bajo | `README.md:91-99`; `googleAuth.ts:1-6`; `sheets.ts:566-569` | El README lista solo 6 páginas y no explica el modelo de datos, el despliegue ni la configuración de OAuth. Hay comentarios desactualizados (token "en memoria"; `files.list` "imposible"). | Secciones "Modelo de datos (hojas y columnas)", "Despliegue en Vercel" y "Configurar Google Cloud". | S | V |
| H-08 | Bajo | `SaldosIniciales.tsx:28`; `Diagnostico.tsx:80-96` | Hay componentes que leen la hoja por su cuenta en vez de usar el store. Esa es la causa raíz de C-03. | Una sola fuente de verdad: el store. | S | V |

---

## 3. Experiencia de primera vez

### 3.1 Flujo actual, paso a paso (estático; no verificado en vivo)

1. **Arranque.** Spinner "Conectando…" sobre fondo claro aunque el usuario use modo oscuro (`App.tsx:134`). Se intenta un token silencioso.
2. **Login** (`Login.tsx`). Logo "$", "Mis Finanzas", "Inicia sesión con tu cuenta de Google para acceder a tus finanzas." y "Se solicitará acceso a Google Sheets y Drive…".
   - *Fricción:* no explica qué hace la app ni que los datos quedan en el Drive del usuario, y el aviso de permisos asusta.
3. **Consentimiento de Google.** Siempre con `prompt: 'consent'`. Si la app está en modo *Testing*, solo pasan los *test users*.
   - *Fricción:* posible pantalla de "app no verificada"; los errores aparecen crudos.
4. **Creación de la hoja.** "Preparando tus datos…". Se crea "Mis Finanzas - Datos" con Diezmo, Inversión, Ofrenda, Ahorro y Gastos generales; Bancolombia y Efectivo; 7 categorías de gasto y 2 de ingreso; COP; quincenal.
   - *Fricción:* en un segundo dispositivo se repite y crea un duplicado (A-02).
5. **Inicio con un modal** "¿Cada cuánto recibes tu dinero?". Quincenal viene preseleccionado y aparece un texto que remite a una sección "arriba" que no existe.
6. **Inicio vacío.** "Patrimonio líquido $0 ✓ Cuadrado", botones "+ Ingreso / + Gasto" y cinco bolsillos en $0, entre ellos Diezmo y Ofrenda.
   - *Fricción:* no hay siguiente paso sugerido ni enlace a Configuración, que en móvil está escondida.
7. **Si encuentra Configuración:** primero "Cambió mi situación laboral", después "Saldos iniciales" (antes de renombrar Bancolombia o de borrar Diezmo) y una suma manual cuentas = bolsillos.
   - *Fricción:* el orden es inverso y hay riesgo de perder cambios (C-03).
8. **Primer ingreso.** Reparte automáticamente un 15 % a Diezmo y Ofrenda. Si la categoría no se llama "Salario", queda como "extra" y no inicia ciclo.
9. **Primer gasto.** El bolsillo por defecto es **Diezmo**, y hay que elegir bolsillo **y** cuenta sin que se haya explicado la diferencia.

### 3.2 Onboarding propuesto (5 pasos; todos se pueden saltar salvo el 1)

Se muestra a pantalla completa cuando Config no tiene `onboarding_completo`. Si se cierra, Inicio muestra la tarjeta **"Primeros pasos (2/5)"** hasta completarla. Al final se escribe `onboarding_completo=true`, que es una clave nueva de Config sin cambio de esquema.

**Paso 0 — Bienvenida y conexión** (sustituye al login actual)
```
┌──────────────────────────────────────┐
│               ( $ )                  │
│            Mis Finanzas              │
│  Organiza tu plata en "bolsillos":   │
│  ahorro, gastos del día, metas…      │
│                                      │
│  🔒 Tus datos viven en una hoja de   │
│  cálculo en TU Google Drive. La app  │
│  solo puede ver los archivos que     │
│  ella misma crea.                    │
│                                      │
│   [ G  Continuar con Google ]        │
└──────────────────────────────────────┘
```

**Paso 1 — ¿Primera vez o ya la usas?** (es obligatorio; evita duplicados)
```
┌──────────────────────────────────────┐
│ ¿Ya usas Mis Finanzas en otro        │
│ celular o computador?                │
│                                      │
│ ( ) No, es mi primera vez            │
│ ( ) Sí — encontramos tu hoja:        │
│     "Mis Finanzas - Datos" (12 nov)  │
│ ( ) Sí, pegar el enlace de mi hoja   │
│     [ https://docs.google.com/... ]  │
│                          [Continuar] │
└──────────────────────────────────────┘
```
Si el usuario elige "Sí", la app conecta la hoja y salta el resto del asistente.

**Paso 2 — ¿Cómo recibes tu dinero?**
```
┌──────────────────────────────────────┐
│ ¿Cada cuánto recibes tu dinero?      │
│ [ Cada mes ] [ Cada quincena ]       │
│ [ Cada semana ] [ Variable/indep. ]  │
│                                      │
│ Día de pago: [ 30 ▾ ]  (opcional)    │
│ Moneda: [ COP ▾ ]                    │
│ ⓘ Con esto armamos tus "ciclos":     │
│   el tiempo entre un pago y otro.    │
│              [Saltar]  [Continuar]   │
└──────────────────────────────────────┘
```
Ninguna frecuencia viene preseleccionada. "Cada mes" va primero porque es la más común fuera de Colombia.

**Paso 3 — ¿Dónde tienes tu dinero?** (cuentas y su saldo de hoy)
```
┌──────────────────────────────────────┐
│ ¿Dónde tienes tu plata hoy?          │
│ Cuenta principal  [ Mi banco   ] $[        ] │
│ Efectivo                         $[        ] │
│ [+ Agregar otra cuenta]              │
│ ⓘ Pon lo que tienes HOY. No hace     │
│   falta registrar el pasado.         │
│              [Saltar]  [Continuar]   │
└──────────────────────────────────────┘
```

**Paso 4 — ¿Cómo quieres organizarlo?** (plantillas de bolsillos)
```
┌──────────────────────────────────────┐
│ Elige cómo repartir cada ingreso     │
│ (●) Simple                           │
│     Gastos del día 100 %             │
│ ( ) 50/30/20                         │
│     Necesidades 50 · Gustos 30 ·     │
│     Ahorro 20                        │
│ ( ) Con ahorro e inversión           │
│     Gastos 70 · Ahorro 15 ·          │
│     Inversión 10 · Imprevistos 5     │
│ ( ) Personalizada (diezmo, etc.)     │
│                                      │
│ Lo que tienes hoy ($2.350.000) irá   │
│ a: [ Gastos del día ▾ ]              │
│              [Saltar]  [Continuar]   │
└──────────────────────────────────────┘
```
Se calculan los saldos iniciales de los bolsillos para que el cuadre dé exacto. El usuario no tiene que sumar nada.

**Paso 5 — ¿Algo más?** (opcional; cada opción abre su formulario de "iniciales")
```
┌──────────────────────────────────────┐
│ ¿Tienes alguno de estos? (opcional)  │
│ [ ] Me deben plata (préstamos)       │
│ [ ] Debo plata (deudas, tarjetas)    │
│ [ ] Inversiones                      │
│ [ ] Pagos fijos (arriendo, celular)  │
│                     [Terminar ✓]     │
└──────────────────────────────────────┘
```

**Día 1 con cero datos (Inicio):**
```
┌──────────────────────────────────────┐
│ Hola, Ana 👋                          │
│ Tienes $2.350.000  ·  ✓ Todo cuadra  │
│ ┌ Primeros pasos (3/5) ───────────┐  │
│ │ ✓ Cuentas  ✓ Bolsillos           │  │
│ │ ○ Registra tu primer gasto  →    │  │
│ │ ○ Agrega un pago fijo       →    │  │
│ └──────────────────────────────────┘  │
│ [ + Gasto ]  [ + Ingreso ]           │
│ Tu ciclo: 1–31 dic · faltan 10 días  │
└──────────────────────────────────────┘
```

Reglas de los valores por defecto:
- El gasto sale del bolsillo `gasto` o del último usado.
- El ingreso es "principal" si es el primero del ciclo.
- Las categorías llevan su bolsillo por defecto (E-08).
- Sin contenido religioso salvo que se elija "Personalizada".
- Moneda elegible. El formato visible usa `Intl` con la moneda de Config; el motor sigue en enteros.

---

## 4. Plan de mejoras por fases

Cada fase cabe en una sesión de un agente de desarrollo (máximo unos 6 arreglos relacionados).

### Fase 1 — Quick wins sin cambios de esquema ni de datos
Arreglos: A-03 + E-08 (bolsillo por defecto), B-01 (editar un fijo no mueve la fecha), E-01 y E-02 (bloquear borrar o editar movimientos enlazados), F-02 (z-index del modal), G-05 (`viewport-fit`), B-04 y B-05 (mensajes de éxito y Enter con `<form>`).
Archivos: `RegistrarEgreso.tsx`, `Fijos.tsx`, `Movimientos.tsx`, `EditarMovimiento.tsx`, `ui.tsx`, `index.html`, `TransferirCuenta.tsx`, `Cuentas.tsx`.
**Aceptación:**
- Un gasto nuevo usa el bolsillo de la categoría o el `gasto`.
- Renombrar un fijo vencido lo mantiene vencido.
- En movimientos `deuda_*`, `prestamo_*`, `inversion_*` o con `gasto_fijo_id`, "Borrar" y "Editar" llevan a la página dueña.
- El modal queda encima de la barra inferior en un viewport de 375×667.
- Enter guarda.
- La transferencia y el pago de un fijo muestran "✓".
- Build y pruebas en verde.

### Fase 2 — Integridad de escrituras
Arreglos: C-03 (Saldos iniciales vía store y por id), C-04 (helper de compensación aplicado a Fijos, Préstamos, Inversiones y Metas), C-06 (verificar el id antes del PUT por fila), C-07 (reintentos, timeout y mensajes humanos), A-09 (guardar el id antes de la semilla), C-10 (limpiar el estado al cerrar sesión).
Archivos: `sheets.ts`, `SaldosIniciales.tsx`, `Fijos.tsx`, `Prestamos.tsx`, `Inversiones.tsx`, `Metas.tsx`, `AuthContext.tsx`.
**Aceptación:**
- Pruebas unitarias con `fetch` simulado: si falla el 2.º paso no queda nada escrito; un id movido de fila no se sobrescribe; un 429 reintenta.
- Borrar un bolsillo y luego guardar los saldos no lo resucita.

### Fase 3 — Sesión y rendimiento
Arreglos: C-01 (refresco único), C-02 (banner "Reconectar" en lugar de logout), C-05 (un solo `batchGet` + UNFORMATTED_VALUE, ver C-08), B-02 (actualización optimista), C-11 (memo del contexto y "hoy" vivo), C-12 (lazy de todas las páginas).
Archivos: `AuthContext.tsx`, `googleAuth.ts`, `sheets.ts`, `FinanzasContext.tsx`, `router.tsx`.
**Aceptación:**
- Un refresco = 1 petición.
- Guardar un gasto navega en menos de 300 ms y el refresco sigue en segundo plano.
- Simular 401 simultáneos no cierra la sesión.
- Chunk principal por debajo de 250 kB.

### Fase 4 — Onboarding y semilla nueva
Arreglos: A-01 (semilla neutra y plantillas), A-02 (detectar la hoja existente o pegar una URL), A-04 (asistente y checklist; reordenar Configuración), A-05 (repartir saldos automáticamente), A-06 (textos de login y prompt), A-07.
Archivos: `sheets.ts` (solo `datosIniciales` y bootstrap), nuevo `components/onboarding/*`, `Inicio.tsx`, `Configuracion.tsx`, `Login.tsx`, `googleAuth.ts`.
**Aceptación:**
- Una cuenta nueva llega a Inicio con los saldos cuadrados en 5 pantallas como máximo.
- Con un segundo navegador se encuentra la hoja existente y no se crea otra.
- Las hojas existentes no ven el asistente (ver sección 5).

### Fase 5 — Corrección funcional y pruebas
Arreglos: E-03 (enlazar abonos de préstamos), E-04 (cuentas o bolsillos inactivos con saldo), E-05 (reasignar el % al borrar un bolsillo), E-06 (reasignar la categoría al borrarla), E-07 (quincenal con día > 15), E-09 + E-10 (tabla única de efectos y pruebas de reparto, fijos, reservas, `parseMontoInput` y B-03).
Archivos: `calculos.ts`, `Prestamos.tsx`, `BolsillosConfig.tsx`, `CuentasConfig.tsx`, `Categorias.tsx`, `format.ts`, `*.test.ts`.
**Aceptación:** más de 40 pruebas nuevas en verde; ningún saldo cambia en una hoja de prueba existente al aplicar la tabla única (prueba de igualdad antes y después).

### Fase 6 — Navegación, textos y accesibilidad
Arreglos: F-01 (4 pestañas + "+" + "Más"), F-03 (glosario y textos), F-04 (fechas legibles), G-01 (Modal accesible único), G-02 + G-03 + G-04 (etiquetas, objetivos táctiles, 16 px), F-05 (dark mode).
**Aceptación:**
- Lighthouse Accesibilidad ≥ 95 en Inicio, Movimientos y Gasto.
- Ningún control por debajo de 44 px.
- Esc cierra los modales y el foco vuelve al botón que los abrió.

### Fase 7 — Seguridad, PWA e higiene
Arreglos: D-02 (CSP y cabeceras), D-03 + D-04 (`npm audit fix` y actualizar vite y vitest), G-06 (PWA con *shell offline*), H-04 (ESLint), H-05 (artefactos, `docs/`), H-07 (README).
**Aceptación:**
- `npm audit --omit=dev` sin altas.
- La app se puede instalar en Android e iOS.
- `npm run lint` con ESLint pasa.
- `git status` limpio después de un build.

### Fase 8 — Refactor estructural (opcional)
Arreglos: H-01 (`nuevoMovimiento`), H-02 (dividir archivos grandes), H-03 (componentes y constantes compartidas), H-06 + H-08, C-13, C-09 (leer por nombre de encabezado).
**Aceptación:** ningún archivo de `pages/` supera las 400 líneas y el comportamiento es idéntico (pruebas en verde).

---

## 5. Riesgos para los datos existentes

| Propuesta | Riesgo para hojas existentes | Cómo evitarlo |
|---|---|---|
| Semilla neutra y plantillas (A-01) | Ninguno, si solo cambia `datosIniciales()`, que se usa al **crear** una hoja. **No** debe aplicarse a hojas existentes desde `sincronizarEncabezados` (que siembra datos solo en **hojas nuevas faltantes**, `sheets.ts:509-515`). | No tocar los bolsillos ni las cuentas existentes; las plantillas solo aparecen en el asistente de una hoja nueva. |
| Asistente de onboarding (A-04) | Un usuario existente vería el asistente y podría "re-sembrar". | Mostrarlo solo si `movimientos.length === 0` **y** no hay `ciclo_confirmado` (mismo criterio que `OnboardingFrecuencia.tsx:22-25`); marcar `onboarding_completo` en silencio en las hojas con datos. |
| Buscar la hoja existente (A-02) | Conectar la hoja equivocada si hay varias (duplicados viejos). | Listar todas con fecha de modificación y número de movimientos, y pedir confirmación. Nunca borrar duplicados automáticamente. |
| Leer con UNFORMATTED_VALUE y escribir números como número (C-05, C-08) | Las celdas guardadas como texto "50000" se leen igual. Si se pasa a `USER_ENTERED`, las fechas como "2026-12-21" **se convertirían en fecha serial** y los textos con "=" en fórmulas. | Escribir números con `RAW` como valores numéricos en el JSON (no strings), mantener fechas e ids como texto y probar contra una copia de la hoja. |
| Leer por nombre de encabezado (C-09) | Ninguno en hojas sanas. En hojas con encabezados ya "reparados" sobre datos desalineados, el mapeo nuevo expondría la desalineación. | Diagnóstico previo que compare el número de columnas de cada fila con el del encabezado e informe antes de migrar. |
| Enlazar abonos de préstamos (E-03) | Los abonos viejos tienen `origen: 'manual'`; una heurística por descripción ("Abono de {persona}") podría enlazar movimientos de otro préstamo a la misma persona. | Aplicarla solo a los movimientos **nuevos**. Para los viejos, ofrecer una lista con casillas en "Eliminar préstamo" en lugar de enlazar automáticamente. |
| Tabla única de efectos (E-09) | Cambiar el tratamiento de ids inexistentes alteraría el total de la serie de patrimonio. | Prueba de igualdad: con una hoja exportada, los saldos de antes y después deben ser idénticos. |
| Reasignar el % al borrar un bolsillo, y cuentas inactivas con saldo (E-04, E-05) | Solo afecta a operaciones futuras; los saldos negativos ocultos de hoy **aparecerán** en pantalla (no cambian, solo se ven). | Mostrar un aviso único "Tienes $X en cuentas archivadas". |
| Renombrar `es_quincena` o la categoría "Quincena" (H-06) | Romper la compatibilidad con hojas antiguas. | Renombrar solo en el código (alias); **nunca** cambiar el encabezado de la columna. |
| Reintentos automáticos (C-07) | Un `append` reintentado tras un timeout que en realidad sí se escribió produce un **duplicado**. | Reintentar solo los GET, y las escrituras de forma idempotente (comprobar si el id generado ya existe antes de reintentar). |
| Moneda elegible (paso 2) | Las hojas actuales tienen `moneda=COP` y los montos son enteros. | Cambiar solo el formato visible; no convertir montos. Si una moneda tiene decimales, hará falta una migración aparte y explícita. |

---

## 6. Lo que está bien

- **Permisos mínimos y razonados:** solo `drive.file` y `openid email profile`, con el motivo documentado (`googleConfig.ts:10-22`). Sin backend ni secretos en el repositorio.
- **Motor de ciclos puro y probado:** `ciclo.ts` cubre pagos atrasados, eventos de pago agrupados, historial de regímenes con fecha de vigencia y modo libre, con 88 pruebas. La aritmética de fechas es local y no tiene errores por UTC (`format.ts:hoyLocal`, `ciclo.ts:115-125`).
- **Ingreso repartido atómico:** una sola llamada `appendRows` (`RegistrarIngreso.tsx:259-278`) con verificación de la suma en vivo.
- **El módulo Deudas es el modelo a seguir:** movimientos enlazados por `origen`, reversión completa al borrar y compensación si falla un paso (`deudas.ts:93-106`; `Deudas.tsx:333`, `:608`, `:744`), además de barras de progreso accesibles.
- **Borrado seguro de cuentas y bolsillos con saldo positivo:** primero se traslada el saldo y, si hay historial, se archivan; no se puede borrar el último bolsillo de gasto (`BolsillosConfig.tsx:315-366`).
- **Validación del reparto al 100 %** con indicador en vivo (`BolsillosConfig.tsx:65-68`, `:226-246`).
- **Confirmación explícita al gastar de más**, distinguiendo "usar lo reservado" de "superar el saldo" (`RegistrarEgreso.tsx:219-253`).
- **Borrado con conciencia de grupo** ("todo el grupo" o "solo esta porción", `Movimientos.tsx:285-322`).
- **Detalles cuidados:** script anti-parpadeo del tema (`index.html:8-15`), `inputMode="numeric"` con vista previa COP, `role="alert"`/`"status"` en los mensajes, anillo `:focus-visible` global, *lazy loading* de Recharts y el atajo "Ya me pagaron".
- **Migración de encabezados idempotente** que crea las hojas faltantes sin tocar datos (`sheets.ts:481-553`), y el cambio de situación laboral que respeta el pasado.
