# SPY 0DTE Tracker

Sistema personal de registro y análisis de trading de opciones 0DTE sobre SPY, operado en paper money vía Schwab/thinkorswim (ejecución) y TradingView (análisis técnico). Incluye una app web standalone y un indicador de TradingView como acompañante.

## Componentes

| Archivo | Qué es |
|---|---|
| `index.html` | App web standalone (sin backend ni base de datos) |
| `scripts/script1_OCO_SPY_OVERLAY.pine` | Indicador de TradingView (Pine Script v5), overlay 15 min con checklist de entrada |
| `scripts/migrar_esquema2.py` | Migración de los registros anteriores al esquema 2. Por defecto solo ensaya |
| `scripts/pruebas_app.js` | Pruebas automáticas de la app (ver «Pruebas») |
| `scripts/spy_contexto.py` | Calcula el contexto de cada decisión desde el precio de SPY (ver «Contexto calculado») |
| `datos/` | Velas de SPY guardadas (1 minuto y diarias) y el paquete `spy_precios.json` que carga la app |

## App web (`index.html`)

### Arquitectura

- **Sin backend, sin base de datos.** Todo corre en el navegador.
- **Almacenamiento:** `trades.json` en un repo de GitHub privado, vía GitHub Contents API directo desde el navegador. Si no hay configuración de GitHub, cae automáticamente a `localStorage`.
- **Al cargar desde GitHub no se reemplazan los datos locales a ciegas:** si GitHub tiene menos registros o más antiguos que este navegador, la app avisa y pide confirmar; si cancelas, no toca nada. Antes de cada reemplazo guarda una copia local con fecha.
- **Capturas de TradingView:** se comprimen en el navegador y se guardan como archivos aparte en el repo (`capturas/{tradeId}_{tf}.jpg`); solo la referencia vive en `trades.json`.

### Configuración inicial

1. Abre la app → sección de configuración de GitHub.
2. Genera un Personal Access Token: GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token, con permiso **`repo`** únicamente.
3. Ingresa **usuario (owner)**, **nombre del repo** y **token**.
4. Sin esta configuración, la app sigue funcionando guardando solo en `localStorage` del navegador (no persiste entre dispositivos ni se respalda).

### Secciones

- **Dashboard** — vista general
- **Nuevo Trade** — registro manual o importado de un trade
- **Historial** — lista de trades registrados
- **Checklist** — checklist de entrada 0DTE (5 condiciones, score 0–5)
- **Calculadora OCO** — niveles teóricos de SL/TP y break-even sobre la prima
- **Reportes** — análisis: resumen general, por franja horaria, por mes, por ticker, y **MFE / SL-TP**

### Importar desde TOS

Botón "Importar CSV de TOS (Account Statement)" en Nuevo Trade. Lee la sección **Account Trade History** del export de TOS y prellena ticker, strike, tipo, prima entrada/salida, contratos, hora y P&L. **El contexto del Data Window y el delta no vienen en ese archivo** — se completan a mano con TradingView.

El importador lee tres secciones del archivo: las ejecuciones (*Account Trade History*), las órdenes con su OCO (*Account Order History*) y las comisiones (*Cash Balance*).

- **Posición:** distingue compra (`direccion: largo`) de venta de la opción (`direccion: corto`). El P&L lleva el signo que corresponde: quien vende gana cuando la prima baja. Hasta diciembre de 2026 la app suponía que siempre comprabas, y tres ventas quedaron con el resultado invertido.
- **Emparejado por posición:** cada cierre se empareja con la apertura contraria de ese contrato. Las ejecuciones que cierran una posición abierta antes de lo que cubre el archivo no se emparejan: la app avisa en vez de inventar un trade.
- **Cuenta:** el archivo dice si es de paperMoney o de Schwab (dinero real); la app la selecciona sola y tú puedes cambiarla.
- **Motivo de salida:** si cerró una orden stop o límite, fue una rama del OCO y el signo del P&L dice cuál (`SL` o `TP`). Un cierre a mercado es `manual`, y a partir de las 15:45, `forzado`.
- **Niveles que colocaste:** `slPct`, `tpPct`, `slPrecio` y `tpPrecio` del OCO. No siempre fueron 30/30: según el día usaste 35/20, 20/15, 35/10…
- **Comisiones y P&L neto:** `comisiones` (ida y vuelta, unos $1.33) y `pnlNeto`. `pnl` sigue siendo bruto.
- **Orden de entrada:** `horaOrden` (cuando la colocaste; es lo más cercano al momento de decidir), `primaLimite` y `horaExacta` con segundos.
- **Liquidaciones:** en paperMoney, una venta abierta por error la liquida el bróker («Cash liquidation»). Queda como cierre forzado sin resultado, porque el archivo no trae precio de cierre.
- **Horas:** el estado de cuenta rotula sus horas como «CST», pero van 2 h por delante del reloj de Ciudad de México, es decir, **coinciden con ET** (comprobado con la hora de guardado de los propios CSV de julio a septiembre). La app las copia tal cual y las trata como ET.

### Checklist de entrada (5 condiciones, score 0–5)

1. EMA 9 > EMA 21 + precio sobre VWAP (15 min) — tendencia + sesgo direccional
2. RSI 35–70 — momentum sin extremos
3. BB Width < 3.5% y sin expansión — IV controlada
4. Entrada antes de 11:30 AM ET
5. No es día de cautela (Lun/Mié/Vie)

En **Nuevo Trade** el checklist nace «Sin evaluar». Si no lo revisaste, déjalo así: se guarda `score: null`. Al tocar un interruptor pasa a «Evaluado» y el score sale de los interruptores (es de solo lectura, así que no puede contradecirlos). Antes un checklist sin mirar se guardaba como 0/5 y en los informes parecía «evaluado y falló todo».

### Parámetros de estrategia actuales

| Parámetro | Valor |
|---|---|
| Capital base | $2,800 |
| Riesgo por trade | 5% ($140) |
| Stop Loss / Take Profit | 30% / 30% (R:R 1:1) |
| Delta objetivo | 0.45–0.50 |
| Rango de prima | $0.90–$1.79 |
| Contratos por trade | 1 |
| Trades/día máx | 1 |
| Ventana de entrada | 9:45–11:30 AM ET |
| Días de cautela | Lunes, Miércoles (FOMC), Viernes (gamma) |

### MFE (Maximum Favorable Excursion)

Para calibrar si el SL/TP está bien ajustado, cada trade cerrado (sobre todo pérdidas) puede documentar su MFE: el mejor precio que alcanzó a favor antes de revertir.

**Cómo llenarlo** (modal Editar → sección "MFE — Maximum Favorable Excursion"):
1. **Precio SPY al entrar** — lee el Data Window de TradingView (1 min) con el cursor en la vela de entrada.
2. **Precio SPY en MFE** — ubica visualmente el punto más favorable entre la entrada y el cierre, y lee su Data Window.
3. **Delta en punto MFE** — el delta estimado en ese mismo punto (columna "Delta CALL/PUT estimado" del Data Window).

La app calcula automáticamente:
- **Prima MFE estimada** = `primaEntrada + (movimiento SPY a favor) × delta` (aproximación lineal — no considera gamma ni theta)
- **% de camino a TP** = qué tan cerca estuvo esa prima estimada del TP objetivo (30% por defecto)

Estos datos alimentan la pestaña **Reportes → MFE / SL-TP**, que muestra el % promedio de camino a TP en pérdidas y una tabla ordenable para identificar qué tan ajustado (o no) está el SL/TP actual.

> **Limitación conocida:** este cálculo asume delta constante entre la entrada y el punto de MFE. En la práctica el delta cambia con el movimiento del subyacente (gamma) y la prima decae con el tiempo incluso sin movimiento (theta), especialmente relevante en 0DTE. Es una referencia de calibración, no un valor exacto de ejecución.

### Movimiento de SPY necesario (Calculadora OCO)

Tarjeta nueva en la Calculadora: dado el SL y el TP en % de la prima, estima cuántos puntos debe moverse SPY para tocarlos. La prima no se mueve 1:1 con SPY, así que usa la aproximación de segundo orden `cambio de prima ≈ delta·m + ½·gamma·m² − decaimiento` y la resuelve al revés.

- **Obligatorio:** delta (sincronizado con el slider de "Filtro delta"). **Opcionales:** gamma y theta (como los muestra la cadena de TOS), minutos a mantener el trade, costos de ida y vuelta (% de la prima), tipo CALL/PUT, precio de SPY y ATR de 15 min.
- **Tres lecturas** según los datos que des: solo delta, delta + gamma, y delta + gamma + theta. Cada una muestra los puntos para el TP y para el SL, y la relación TP ÷ SL. Con SPY actual muestra los niveles de precio; con ATR, los múltiplos de ATR.
- **Theta:** TOS lo da por día; se reparte linealmente entre los minutos que faltan al cierre (se precarga con la hora de Nueva York). En la práctica el decaimiento se acelera hacia el cierre.
- **Win rate de equilibrio** con y sin costos, comparado con tu win rate real de la vista activa (Todos/Paper/Real) y la expectativa teórica por contrato.
- **Límites:** vale para movimientos chicos (~1.5 pts o menos) y asume delta, gamma y theta constantes. Es un orden de magnitud, no un precio de ejecución. Si cambias el SL/TP, tu win rate también cambia.

### Cuenta: Paper vs Real

Cada trade guarda `modo` (`paper` o `real`). Los trades anteriores sin ese campo se tratan como `paper`.

- **Nuevo Trade:** selector PAPER MONEY / DINERO REAL arriba del formulario (recuerda la última elección). En modo real el formulario cambia de borde y el botón dice "Guardar trade REAL". Elígelo **antes** de importar el CSV de TOS: el archivo no indica de qué cuenta viene.
- **Filtro global Todos / Paper / Real** en la barra superior: afecta dashboard, capital del sidebar, historial y reportes. El capital de cada cuenta parte de `BUDGET`.
- **Historial y dashboard:** badge PAPER / REAL por trade. La cuenta se puede corregir desde Editar.
- **Reportes → Paper vs Real:** compara ambas cuentas lado a lado (ignora el filtro global): win rate, P&L, ganancia/pérdida promedio, expectativa, profit factor, tipo de cierre, % real de ganancia en TP y pérdida en SL (objetivo ±30%), adherencia (score ≥4), trades en días de cautela, días con más de 1 trade y slippage de entrada. Incluye curva de capital por número de trade.
- **Prima de referencia (opcional):** la prima (mid/ask) que veías al decidir. Con ella se mide el slippage de entrada: `prima ejecutada − referencia` (positivo = pagaste más).
- El export CSV incluye las columnas `Cuenta` y `Prima referencia`.

### Estrategia (panel de referencia)

Botón **📘 Estrategia vN** en la barra superior: abre un panel lateral desde cualquier pantalla, sin perder el formulario que tengas abierto.

- **Reglas:** parámetros, checklist de entrada, reglas de lectura, disciplina, patrones de falla y pendientes por validar. Cada regla tiene un **estado** (vigente, en validación o descartada) y un campo **dónde se aplica** (script, app, script + app o solo manual). El panel cuenta cuántas reglas activas dependen solo de ti.
- **Historial de cambios:** cada edición o alta pide un **motivo** (obligatorio) y, opcionalmente, la evidencia. Se registra fecha, regla y el antes → después. Es de solo agregar: las reglas no se borran, se marcan como descartadas.
- **Versión:** cada cambio sube la versión de la estrategia. Cada trade nuevo guarda `versionEstrategia`, y **Reportes → Por versión** compara el rendimiento por versión junto al cambio que la originó. Los trades anteriores aparecen como "Sin versión".
- **Almacenamiento:** `estrategia.json` en el mismo repo de GitHub (mismo token), con respaldo en `localStorage`. Al iniciar se adopta la versión más nueva entre la local y la remota.
- **Es documentación:** editar una regla en el panel no cambia el script Pine ni el checklist de la app; esos se editan por separado. El campo "dónde se aplica" sirve para no perder de vista esa diferencia.

### Otros campos por trade

- `esPrueba` — marca un trade como prueba consciente (fuera de estrategia), para excluirlo de las métricas sin perder el registro en Historial. Desde el esquema 2 la marca queda fechada (ver abajo).
- `checklistDetalle` — array estructurado de qué condiciones pasaron/fallaron al guardar. Solo se genera si el checklist fue evaluado.
- Capturas multi-timeframe (15 min para contexto de setup, 1 min para precisión de entrada/salida), adjuntables solo desde el modal de Editar (post-trade).

## Esquema 2: captura de datos para el modelo (diciembre 2026)

La app registra **lo que viste al decidir**, para todas las decisiones (tomadas o no), y no lo recalcula después. Tres reglas: los números se guardan crudos (`null` = no registrado; un 0 es un valor real), lo capturado al decidir no se sobrescribe sin dejar rastro, y todo campo nuevo es opcional al leer — los registros anteriores siguen cargando, editándose y exportándose igual.

### Qué cambia al registrar

| Antes | Ahora |
|---|---|
| Solo había trades tomados | Estado **«Señal no tomada»**: pide fecha, hora, dirección y motivo del catálogo. No exige prima ni resultado, y no entra en P&L, win rate ni conteo de trades cerrados. Tiene filtro propio en Historial |
| Score 0/5 aunque no hubieras mirado el checklist | Ver «Checklist de entrada» arriba: `score: null` si no se evaluó |
| Toda posición se trataba como una compra | Campo `direccion` (`largo` o `corto`), también a mano en Nuevo Trade y en Editar. El P&L, la prima sugerida y los niveles OCO se invierten en una venta |
| La prima de salida sugerida no se distinguía de la real | Si dejas el valor sugerido (±30 %) se guarda `primaSalidaAutocompletada: true`. En Editar puedes marcar o desmarcar ese dato |
| «Es prueba» no dejaba rastro | La marca queda fechada (`marcadoPruebaEn`) y anota si el trade ya tenía resultado en ese momento (`marcadoPruebaConResultado`), con un motivo opcional |
| Editar sobrescribía sin rastro | Cada campo que cambia queda en `historial` (`{en, campo, antes, despues}`). Guardar sin tocar nada no altera el registro |
| Todo se guardaba sin revisar | **Bloquea:** hora de cierre anterior a la de entrada, prima ≤ 0 en un trade tomado, ticker/fecha/hora vacíos, contexto fuera de rango. **Avisa sin bloquear:** entrada fuera de 9:45–11:30, posible duplicado, otro trade el mismo día, delta fuera de 0.45–0.50, prima fuera de $0.90–$1.79, falta un precio de SPY al cerrar |

### Campos nuevos

| Campo | Valores | Para qué |
|---|---|---|
| `esquema` | `2` | Versión del esquema con que se creó el registro |
| `decision`, `motivoNoTomada`, `motivoNoTomadaTexto` | `tomada` / `no_tomada`; catálogo + texto | Decisiones no tomadas |
| `ema9`, `ema21`, `vwap`, `spyPrecioDecision` | número o `null` | Contexto al decidir, en el orden del Data Window |
| `velaEstado` | `cerrada` / `en_formacion` | Evita mirar una vela que aún no cerró |
| `tendencia1m`, `alineacion` | alcista / bajista / lateral; coincide / conflicto / neutro | Lectura de 1 min. `alineacion` se calcula comparando con el tipo operado |
| `tipoMercado` | `tendencia_fuerte` / `tendencia_moderada` / `chop` / `otro` | Tu lectura del régimen |
| `rsi`, `bbWidthPct` | número o `null` | `bbWidthPct` sustituye a `iv` (los registros viejos se leen por el alias) |
| `checklistEvaluado` | `true` / `false` / `null` | `score` y `checklistDetalle` solo valen si es `true` |
| `creadoEn`, `editadoEn`, `origen`, `zonaHoraria` | ISO 8601 con desfase; `en_vivo` / `retroactivo` / `tos` / `legado` | Sello de captura. El origen se propone por la hora y puedes cambiarlo |
| `motivoSalida` | `TP` / `SL` / `tiempo` / `manual` / `forzado` | Por qué saliste |
| `primaSalidaAutocompletada`, `tipoOrdenTos` | booleano; `STP` / `LMT` / `MKT` | Distinguir fills reales de valores sugeridos |
| `direccion` | `largo` / `corto` | Compra o venta de la opción. Si falta, es compra |
| `horaExacta`, `horaOutExacta`, `horaOrden` | `HH:MM:SS` | Segundos de cada ejecución y hora en que se colocó la orden de entrada |
| `tipoOrdenEntradaTos`, `primaLimite`, `esCeroDte` | texto; número; booleano | Orden de entrada y su límite; si vence el mismo día |
| `slPct`, `tpPct`, `slPrecio`, `tpPrecio` | número o `null` | El OCO que colocaste en ese trade |
| `comisiones`, `pnlNeto` | número o `null` | Costos de ida y vuelta; `pnl` menos `comisiones` |
| `marcadoPruebaEn`, `marcadoPruebaConResultado`, `motivoPrueba` | ISO / booleano / texto | Auditoría de la marca de prueba |
| `historial` | arreglo de `{en, campo, antes, despues}` | Solo se agrega |

**Fechas y horas:** todo está en hora de Nueva York. La fecha «hoy» y los sellos salen del reloj de ET (antes la fecha usaba UTC y de 20:00 a 24:00 ET daba el día siguiente).

### Exportar

- **↓ Exportar CSV**: el de siempre, 32 columnas, sin cambios.
- **⇓ JSON completo**: todos los campos de todos los registros, sin filtrar por cuenta ni excluir pruebas. Es el que debe alimentar al modelo.

### Copias de seguridad locales

Las copias que la app guarda antes de reemplazar los datos viven en el `localStorage` del navegador (las 5 más recientes). Desde la consola del navegador:

```js
listarBackupsLocales()                    // claves, con el número de registros de cada copia
restaurarBackupLocal('ot_0dte_backup_…')  // reemplaza los datos actuales por esa copia y la sube a GitHub
```

Además, cada guardado en GitHub es un commit: el historial del repo es otra forma de recuperar versiones anteriores.

### Codificación

El texto viaja a GitHub como UTF-8 ↔ base64 con `TextEncoder`/`TextDecoder`. El ciclo guardar/cargar devuelve exactamente lo que recibe: **no daña ni repara nada**. Las 45 notas dañadas de los registros viejos no lo fueron por la app (en el historial de git, unas 70 cargas y guardados seguidos de la app no añaden ni una capa); se dañaron al reescribir `trades.json` fuera de la app. No edites ese archivo a mano ni con scripts que recodifiquen el texto. La reparación está en `scripts/migrar_esquema2.py`.

### Migración de los registros anteriores

`scripts/migrar_esquema2.py` marca los registros viejos (`origen: legado`, `esquema: 1`, `entrenable: false`), señala sin borrar nada el duplicado, las salidas anteriores a la entrada, las entradas fuera de ventana y el trade atípico, pone `checklistEvaluado: null` y repara las notas guardando el texto original en `notasOriginal`. **Por defecto solo ensaya**; para aplicar hace falta `--aplicar`, una salida distinta del archivo de entrada y escribir `APLICAR`. No toca `pnl`, `estado`, `prima` ni `primaOut`, salvo con `--corregir-tos`.

```bash
python3 scripts/migrar_esquema2.py trades.json                                   # ensayo: solo resumen
python3 scripts/migrar_esquema2.py trades.json --aplicar --salida trades.esquema2.json --creado-en-desde-id --corregir-tos
```

**`--corregir-tos`** corrige 6 registros con lo que dicen sus estados de cuenta de TOS (cotejo del 2026-12-06 con los 51 archivos del repo). Cuatro tenían el resultado o el P&L equivocado —tres eran ventas de la opción— y tres la fecha o la hora equivocada. Cada campo corregido deja su valor anterior en `historial` y la fuente en `correccionTos`. Con esas correcciones, los 55 trades que cuentan dan **33 ganadores y 22 perdedores: win rate 60.0 % y P&L +$580 bruto** (la app mostraba 61.8 % y +$663). Descontando comisiones quedan unos +$507.

`--creado-en-desde-id` recupera el instante de creación de cada registro a partir de su id (los ids de la app llevan `Date.now()` en base 36) y lo marca con `creadoEnInferido: true`.

## Pruebas

Las pruebas automáticas manejan el formulario y el modal de edición como lo haría un usuario, sin navegador (usan jsdom, que **no** es necesario para usar la app):

```bash
npm install --prefix /tmp/jsdom jsdom
NODE_PATH=/tmp/jsdom/node_modules node scripts/pruebas_app.js
```

Comprueban la línea base (los registros cargan sin alterarse y las cifras coinciden con un cálculo independiente), la fecha y hora en ET, la protección al cargar desde GitHub y la codificación (con un GitHub simulado y token falso), y toda la captura del esquema 2. Los casos con valores concretos usan una copia congelada de los 61 registros del esquema 1 (`scripts/pruebas/fixtures/`), así que siguen valiendo cuando cambie `trades.json`.

## Contexto calculado desde el precio de SPY

El contexto del Data Window no se teclea en el momento: **se calcula después**. `scripts/spy_contexto.py` reconstruye para el instante de cada decisión lo mismo que muestra el indicador de TradingView (EMA 9/21, VWAP, RSI 14, BB Width %, ATR, gap, rango de apertura, cruces del VWAP, eficiencia y score del checklist), usando solo velas anteriores a ese instante: no mete información del futuro. Los precios son de una fuente pública gratuita (Yahoo Finance), sin registro ni clave.

```bash
python3 scripts/spy_contexto.py actualizar      # guarda velas de SPY de 1 min en datos/ — al menos cada 3 semanas
python3 scripts/spy_contexto.py calcular       # ensayo: muestra qué rellenaría
python3 scripts/spy_contexto.py calcular --aplicar --salida trades.contexto.json
```

**Rutina después de operar.** Registra el trade en la app (importa el estado de cuenta de TOS) o la señal no tomada con su hora y su motivo: **si ya cargaste los precios, el contexto se rellena solo en el formulario**, en verde, para el instante de la orden. Lo tecleado a mano se respeta; lo calculado se puede corregir antes de guardar. El modal de Editar tiene un botón «Calcular desde el precio» para registros que quedaron sin contexto.

La app no puede bajar los precios (la fuente no admite peticiones desde una página local): los baja el script. Una vez tras cada `actualizar`, en Nuevo Trade pulsa **«Cargar precios de SPY…»** y dale `datos/spy_precios.json`; quedan guardados en el navegador (los últimos 60 días) y no hay que volver a cargarlos hasta la siguiente actualización.

Para rellenar en lote los registros que ya guardaste sin contexto (o fechas anteriores a lo cargado en el navegador), ejecuta `calcular` y lleva el archivo de salida a `trades.json` igual que en la migración. El script rellena solo los campos de contexto que están vacíos: lo que ya tenga el registro no se toca.

La app y el script usan las mismas fórmulas y dan los mismos números: la suite de pruebas compara la app con los valores del script en 34 instantes (velas cerradas, velas en formación, límites de sesión, días sin histórico y sin mercado) y la mayor diferencia es 0.

- **Instante de la decisión:** la hora en que se colocó la orden de entrada (`horaOrden`, con segundos). Si el registro no la tiene, la hora de entrada tomada al segundo 0.
- **Qué rellena:** `spyPrecioDecision`, `ema9`, `ema21`, `vwap`, `rsi`, `bbWidthPct`, `velaEstado`, las seis medidas de régimen, y el **delta estimado** si el registro tiene strike (misma regla del script: `0.50 − distancia al strike en ATR × 0.12`, acotado 0.10–0.95; en una CALL la distancia se mide hacia arriba y en una PUT hacia abajo). Además `scoreScript` y `checklistScript`: el score del script y sus cinco condiciones en ese instante.
- **Qué queda para ti:** la tendencia de 1 min, el tipo de mercado y, si es una señal no tomada, el motivo. El delta estimado es la aproximación del script, no el delta real de la cadena de TOS: corrígelo a mano si tienes el dato mejor.
- **Trazabilidad:** cada registro lleva `contextoCalculado` con el instante, la fuente, la fecha del cálculo y la lista de campos que rellenó el script. Un valor calculado se puede corregir a mano y queda en el historial.
- **Límite:** la fuente solo conserva 30 días de velas de 1 minuto. Lo que no se guarde con `actualizar` se pierde; por eso los registros anteriores a noviembre de 2026 no tienen contexto calculable. Los indicadores necesitan 8 días de bolsa previos.
- **Instante sin velas:** antes de las 9:30, o en los primeros segundos de la sesión (aún sin ningún minuto completo), no se calcula. Después del cierre sí: se usan las velas ya cerradas del día.
- `vela AAAA-MM-DD HH:MM` da los valores de una vela cerrada, para comparar con el Data Window; `en AAAA-MM-DD HH:MM:SS`, los de un instante. `autoprueba` comprueba los indicadores y `verificar`, las velas de 15 min.

**Validado contra TradingView (2026-12-10, vela del 27/11/2026 a las 10:30):**

| Dato | Data Window | Calculado |
|---|---|---|
| VWAP | 722.54 | 722.54 |
| BB Width % | 2.50 | 2.51 |
| ATR diario pts | 15.58 | 15.58 |
| Gap / ATR diario | 0.5881 | 0.5881 |
| Cruces VWAP | 1 | 1 |
| Eficiencia | 0.3589 | 0.3593 |
| EMA 9 | 720.57 | 720.55 |
| EMA 21 | 716.83 | 716.81 |
| RSI 14 | 69.58 | 69.54 |
| ATR pts | 3.38 | 3.41 |
| Rango apertura / ATR diario | 0.3859 | 0.3910 |
| Score del checklist | 4 | 4 |

Las diferencias pequeñas vienen del flujo de precios, no de las fórmulas: la fuente no es la misma que la del gráfico (el volumen de esa vela es 6 veces mayor en la fuente). Para un modelo son despreciables. Si algún día hacen falta los números exactos de tu gráfico, haría falta un plan de TradingView con exportación de datos.

## Indicador de TradingView (`script1_OCO_SPY_OVERLAY.pine`)

Overlay para el gráfico de 15 min de SPY. Calcula EMA 9/21, VWAP, RSI 14, BB Width, ventana horaria y día de cautela, y los combina en una tabla de score 0–5.

### Uso correcto — importante

- **La tabla de checklist en pantalla muestra el estado en vivo del momento de la captura**, no el histórico de la vela donde esté el cursor.
- **Para revisión histórica de cualquier trade pasado, usar siempre el Data Window (Alt+D)** con el cursor parado en la vela exacta — nunca la tabla visual.
- Series ocultas disponibles solo vía Data Window: RSI 14, BB Width %, Score checklist, Delta CALL/PUT estimado, y las medidas de régimen de abajo.

### Medidas de régimen (chop vs tendencia)

Seis series ocultas, pensadas para el gráfico de 15 min. **No clasifican nada**: son datos crudos para que los umbrales salgan de tus trades reales, no de reglas ajenas. Usan solo velas de hoy (en la ventana 9:45–11:30 hay muy pocas), salvo el ATR diario.

| Serie en el Data Window | Qué mide | Cuándo aparece | Cómo leerla |
|---|---|---|---|
| `ATR pts` | Rango típico de la vela del gráfico, en puntos de SPY | Siempre | Se teclea en el campo ATR de la calculadora de movimiento necesario |
| `ATR diario pts` | ATR de 14 días hasta ayer | Siempre | Base para normalizar las dos medidas siguientes |
| `Gap apertura / ATR diario` | Tamaño del gap de hoy frente al rango diario normal | Todo el día | Mayor = apertura con gap grande |
| `Rango apertura / ATR diario` | Rango de los primeros 30 min frente al rango diario normal | Desde la vela de las 10:00 | Mayor = apertura amplia |
| `Cruces VWAP hoy` | Cuántas veces cruzó el precio el VWAP desde la apertura | Desde la 2.ª vela | Más cruces = más chop |
| `Eficiencia precio 0-1` | Movimiento neto ÷ recorrido total de las últimas 4 velas de hoy | Desde la vela de las 10:30 | Cerca de 1 = direccional; cerca de 0 = va y viene |

**Límites:** a las 9:45 y 10:00 todavía no hay eficiencia (necesita 4 velas de hoy), así que la clasificación más temprana es poco fiable. Con datos de horario extendido (ETH) activado, el gap puede incluir información de la preapertura. Como siempre, leer del Data Window con el cursor en la vela exacta, no de la tabla en vivo.

**Nota de verificación:** la lógica de las medidas se probó portada a Python con velas sintéticas, pero el script no se ha compilado en TradingView desde este entorno. Si el editor marca algún error al pegarlo, avísame con el mensaje exacto.

### Señales en el chart

- Flechas de cruce EMA9/21 (`EMA Bull` / `EMA Bear`) — se disparan solo con el cruce, independientes del score compuesto del checklist.
- Labels "CALL"/"PUT" — señal compuesta (cruce + VWAP + RSI + IV + ventana horaria).
- Triángulos pequeños "CALL cont"/"PUT cont" — continuación de tendencia ya establecida.

## Patrones de falla identificados (análisis de julio 2026)

De la revisión de trades reales con Data Window:

- **Patrón A** — conflicto direccional entre 1 min y 15 min (decisión tomada en el timeframe equivocado).
- **Patrón B** — RSI cerca de límite y/o BB Width expandiendo en 15 min, no siempre capturado si se lee el score del 1 min en vez del 15 min.
- **Patrón C** — EMA9/21 y VWAP en conflicto entre sí dentro del mismo timeframe de 15 min.

Regla de decisión recomendada: **verificar primero el score real de 15 min (vía Data Window), usar el 1 min solo para confirmar** — si no hay coincidencia entre ambos, no operar y esperar otra ventana.

## Estado del proyecto

La app registra desde el esquema 2 (diciembre 2026) lo que se ve al decidir, para tomadas y no tomadas. Los registros anteriores a esa fecha son descriptivos: no traen las variables de contexto. El foco actual es capturar decisiones en vivo para el modelo y refinar la estrategia con datos reales.
