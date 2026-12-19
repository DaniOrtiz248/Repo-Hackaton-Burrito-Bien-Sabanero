# Plan de implementación · Puntada Justa como bot de WhatsApp

> TutAIna Hackathon Cartago · 19 de diciembre de 2026 · cierre 4:00 p. m. (hora de Colombia)
> Cambio de alcance aprobado: **no hay interfaz web**. Toda la experiencia vive en WhatsApp mediante la **WhatsApp Cloud API oficial de Meta**. Esto reemplaza el punto del documento original que excluía la integración oficial de WhatsApp y el frontend Next.js.

---

## 1. Cómo funciona el bot (visión general)

```
 Doña Ligia (WhatsApp)                         Nuestro portátil (localhost)
 ─────────────────────                         ─────────────────────────────────────────
  "Me demoré tres días..."  ──►  Servidores  ──►  Túnel HTTPS  ──►  Servidor Node (POST /webhook)
   (texto, audio o foto)          de Meta          (cloudflared)        │
                                                                         ├─ 1. Verifica firma de Meta
                                                                         ├─ 2. Responde 200 de inmediato
                                                                         ├─ 3. Descarta duplicados
                                                                         ├─ 4. Carga estado de la conversación (SQLite)
                                                                         ├─ 5. Si es audio/foto: descarga el archivo de Meta
                                                                         ├─ 6. Extracción con Gemini → JSON validado con Zod
                                                                         ├─ 7. Motor determinista calcula (sin IA)
                                                                         └─ 8. Responde vía Graph API ──► Meta ──► WhatsApp de Ligia
```

Piezas clave:

1. **Meta envía cada mensaje entrante** (texto, nota de voz, foto, toque de botón) a una URL pública HTTPS que nosotros registramos como *webhook*.
2. **Un túnel** (`cloudflared`) expone nuestro `localhost:3000` a internet con HTTPS. No hay despliegue: la demo local está permitida.
3. **Nuestro servidor** decide qué responder según el estado de la conversación de ese número (máquina de estados).
4. **Respondemos** con una llamada `POST https://graph.facebook.com/<versión>/<PHONE_NUMBER_ID>/messages` usando el token de Meta.
5. **Gemini solo extrae datos**; nunca calcula ni fija tarifas. Los números salen del motor determinista con pruebas.

### Por qué funciona a $0 COP
- El **número de prueba** que Meta da al crear la app es gratuito.
- Las conversaciones que **inicia la usuaria** (ventana de servicio de 24 h) no tienen costo; el bot solo responde, nunca escribe primero, así que no necesitamos plantillas pagas.
- Gemini en nivel gratuito (verificar cuota y modelo en AI Studio antes de depender de él).
- SQLite local, sin servidor de base de datos.

---

## 2. Configuración de Meta (checklist, ~20 min, lo hace quien tiene la cuenta)

1. Entrar a **developers.facebook.com → My Apps → Create App** → tipo *Business* (o usar la app ya creada).
2. Agregar el producto **WhatsApp** → **API Setup**. Anotar:
   - `Phone number ID` (del número de prueba)
   - `WhatsApp Business Account ID`
   - Versión de la Graph API que muestra el ejemplo de cURL (p. ej. `v23.0`) → va en `GRAPH_API_VERSION`.
3. **Destinatarios**: en *To*, agregar y verificar con código **hasta 5 números** (celulares del equipo + el celular de la demo). ⚠️ El número de prueba **solo puede conversar con esos 5 números**.
4. **Token de acceso**:
   - Rápido: el token temporal del panel (dura 24 h, alcanza para hoy). Generarlo **al empezar** y anotar la hora.
   - Recomendado si hay 10 min: *Business Settings → Users → System users → Add (Admin)* → asignar la app y la cuenta de WhatsApp → *Generate token* con permisos `whatsapp_business_messaging` y `whatsapp_business_management`, sin vencimiento.
5. **App secret**: *App settings → Basic → App secret* → `WHATSAPP_APP_SECRET` (para verificar la firma `X-Hub-Signature-256`).
6. **Webhook** (después de tener el túnel arriba, ver §3):
   - *WhatsApp → Configuration → Webhook → Edit*
   - Callback URL: `https://<subdominio>.trycloudflare.com/webhook`
   - Verify token: una cadena aleatoria que inventamos → `WHATSAPP_VERIFY_TOKEN`
   - *Webhook fields → Subscribe* a **`messages`**.
7. Prueba de humo: desde un celular verificado escribir «hola» al número de prueba → debe llegar al servidor y responder.

**Nunca** pegar tokens en el chat del equipo, en el repo ni en capturas. Solo en `.env.local`.

---

## 3. Entorno local

| Herramienta | Estado en este portátil | Acción |
|---|---|---|
| Node | v20.20.2 ✅ | — |
| npm | 10.8.2 ✅ | — |
| cloudflared | ❌ no instalado | `brew install cloudflared` (gratis, sin cuenta para túnel rápido) |

Arranque diario:

```bash
npm run dev                                   # servidor en http://localhost:3000
cloudflared tunnel --url http://localhost:3000   # imprime https://xxxx.trycloudflare.com
```

⚠️ La URL del túnel rápido **cambia cada vez que se reinicia cloudflared**. Dejarlo corriendo todo el día en una pestaña aparte; si se cae, actualizar la Callback URL en Meta (paso 6). Alternativa: ngrok con dominio estático gratuito (requiere cuenta).

### Variables de entorno (`.env.example`, sin valores)

```
PORT=3000
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
GRAPH_API_VERSION=v23.0
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.1-flash-lite      # confirmar nombre exacto en AI Studio
DB_PATH=./data/puntada.db
```

`.gitignore`: `node_modules/`, `.env.local`, `.env`, `data/`, `*.db`.

---

## 4. Stack técnico

| Capa | Elección | Motivo |
|---|---|---|
| Lenguaje | TypeScript (Node 20) | Tipos compartidos entre motor, IA y bot |
| Servidor HTTP | Express | Conocido por el equipo; acceso al cuerpo crudo para validar la firma |
| Ejecución dev | `tsx watch` | Sin paso de compilación |
| Validación | Zod | Valida respuesta de Gemini y payloads de Meta |
| IA | `@google/genai` con salida estructurada (JSON + schema) | Multimodal: texto, audio OGG/Opus y fotos |
| Persistencia | SQLite con `better-sqlite3` | Archivo local, sobrevive reinicios, $0 |
| Pruebas | Vitest | Rápido, TS nativo |
| Licencia | MIT | Requisito del concurso |

Sin Next.js, sin Tailwind, sin Dexie (ya no aplican).

---

## 5. Estructura del repositorio

```
.
├── LICENSE                     MIT
├── README.md                   problema, uso, IA, instalación, limitaciones, aprendizajes, pruebas
├── PLAN.md                     este documento
├── .env.example
├── package.json / tsconfig.json / vitest.config.ts
├── src/
│   ├── server.ts               Express: GET/POST /webhook, GET /health
│   ├── config.ts               lee y valida variables de entorno con Zod
│   ├── types.ts                contratos compartidos (ver §6) ← se define PRIMERO
│   ├── whatsapp/
│   │   ├── signature.ts        verificación HMAC-SHA256 de X-Hub-Signature-256
│   │   ├── parse.ts            payload de Meta → InboundMessage normalizado
│   │   ├── client.ts           sendText, sendButtons, sendList, markRead, getMedia, downloadMedia
│   │   └── render.ts           BotReply abstracto → JSON de la Graph API
│   ├── bot/
│   │   ├── router.ts           despacha por estado + comandos globales
│   │   ├── queue.ts            cola serial por número (evita carreras)
│   │   ├── copy.ts             TODOS los textos en español colombiano
│   │   └── flows/
│   │       ├── onboarding.ts   consentimiento, nombre, tarifa, recargo, margen
│   │       ├── registrar.ts    «¿Cuánto gané?»
│   │       ├── cotizar.ts      nueva cotización + rango + mensaje al cliente
│   │       ├── negociar.ts     contraoferta y regateo
│   │       └── historial.ts    lista y detalle de trabajos
│   ├── ai/
│   │   ├── schema.ts           Zod + JSON Schema de la extracción
│   │   ├── prompt.ts           instrucción del extractor (del documento original)
│   │   └── gemini.ts           llamada, reintento, manejo de cuota (429) y JSON inválido
│   ├── engine/
│   │   ├── calc.ts             R, base, brecha, cumplimiento, horas máximas
│   │   ├── range.ts            piso / recomendado / abrir + franjas de contraoferta
│   │   ├── similarity.ts       (P2) sugerencia de horas por trabajos propios
│   │   └── format.ts           COP «$165.000», horas «12 h», porcentajes «45,8 %»
│   └── db/
│       ├── sqlite.ts           conexión + migraciones
│       └── repo.ts             usuarios, sesiones, trabajos, gastos, cotizaciones, mensajes procesados
├── scripts/
│   └── simulate.ts             chat por consola SIN Meta (desarrollo en paralelo y respaldo de demo)
└── test/
    ├── engine.test.ts          casos de aceptación numéricos
    ├── range.test.ts
    ├── parse.test.ts           payloads de ejemplo de Meta (ficticios)
    ├── signature.test.ts
    ├── flows.test.ts           conversaciones completas con Gemini simulado
    └── fixtures/               webhooks y extracciones ficticias (sin números reales)
```

**Decisión clave:** la lógica del bot devuelve respuestas abstractas (`BotReply`) y nunca llama a Meta directamente. Así el mismo flujo funciona en WhatsApp, en el simulador de consola y en las pruebas.

---

## 6. Contratos compartidos (`src/types.ts`) — acordar antes de dividir trabajo

```ts
// Entrada normalizada desde WhatsApp
type InboundMessage = {
  id: string;            // wamid, para deduplicar
  from: string;          // número E.164 sin '+'
  profileName?: string;
  kind: 'text' | 'audio' | 'image' | 'button' | 'list' | 'unsupported';
  text?: string;         // cuerpo o caption
  replyId?: string;      // id del botón / fila de lista
  media?: { id: string; mimeType: string };
};

// Salida abstracta del bot
type BotReply =
  | { type: 'text'; body: string }
  | { type: 'buttons'; body: string; buttons: { id: string; title: string }[] } // máx 3, título ≤ 20
  | { type: 'list'; body: string; button: string; rows: { id: string; title: string; description?: string }[] }; // máx 10, título ≤ 24

// Resultado de Gemini (todo nullable: ausente ≠ cero)
type Extraction = {
  modo: 'trabajo_terminado' | 'cotizacion';
  producto: string | null;
  cantidad: number | null;
  esLote: boolean | null;
  minutos: number | null;
  gastos: { nombre: string; categoria: 'material' | 'transporte' | 'otro'; importeCOP: number | null; consumido: 'total' | 'parcial' | null; aportadoPorCliente: boolean }[];
  pagos: { tipo: 'total' | 'anticipo' | 'saldo'; importeCOP: number | null }[];
  ofertaCOP: number | null;
  sugerenciasVisuales: { tecnica?: string; complejidad?: 'baja' | 'media' | 'alta'; cobertura?: string; zona?: string; colores?: number } | null;
  faltantes: { campo: string; pregunta: string }[];   // preguntas cortas
  contradicciones: string[];
  porConfirmar: string[];
};

// Motor
type CalcInput  = { pagoCOP: number; gastosCOP: number; minutos: number; tarifaHoraCOP: number; cantidad: number };
type CalcResult = { disponibleCOP: number; horas: number; remuneracionHoraCOP: number; baseCOP: number; brechaCOP: number; cumplimientoPct: number; estado: 'alcanza' | 'cerca' | 'debajo' | 'no_cubre_gastos' };
type PriceRange = { pisoCOP: number; recomendadoCOP: number; abrirCOP: number; margenNegociacionCOP: number };
type Franja     = 'buen_trato' | 'aceptable' | 'no_alcanza_meta' | 'no_cubre_gastos';
```

---

## 7. Motor determinista (P0, sin IA)

Reglas: COP enteros, minutos enteros, **no redondear hasta mostrar**. Calcular por lote, normalizar por unidad al comparar. Validar cantidad, tarifa y duración > 0; importes ≥ 0.

```
C  = materiales consumidos propios + gastos adicionales   (lo aportado por el cliente NO cuenta)
H  = minutos / 60
T  = tarifa objetivo por hora
R  = (pago − C) / H                     remuneración efectiva por hora (no llamarla «utilidad neta»)
Base = Piso = C + H × T
Recomendado = Piso × (1 + recargo / 100)
Abrir = Recomendado × (1 + margenRegateo / 100)       margen por defecto 15 %, editable
Margen para negociar = Abrir − Piso
Brecha = pago − Base
Cumplimiento = R / T × 100   → ≥100 alcanza · ≥80 cerca · ≥0 por debajo · <0 no cubre gastos
Horas máximas = (oferta − C) / T      si oferta < C → «no cubre gastos»
```

Franjas de contraoferta: `oferta ≥ recomendado` buen trato · `piso ≤ oferta < recomendado` aceptable · `C ≤ oferta < piso` no alcanza la meta (sugerir quitar detalles o trabajar máx. N h) · `oferta < C` no cubre gastos.

Mostrar precios redondeados **hacia arriba a la siguiente mil**; remuneración por hora redondeada al peso.

### Casos de aceptación (pruebas obligatorias)

| # | Entrada | Esperado |
|---|---|---|
| A | «Me demoré tres días, cuatro horas cada día. Gasté quince mil en hilos, veinticinco mil en tela y cinco mil en transporte. Me pagaron cien mil por todo» · T = $10.000/h | 720 min · C $45.000 · disponible $55.000 · **$4.583/h** · 45,8 % · base $165.000 · faltan $65.000 |
| B | Tela del cliente, $20.000 propios, 11 h, T $10.000/h | piso $130.000 · recargo 10 % → $143.000 · 20 % → $156.000 · abrir (10 % + 15 %) $164.450 → muestra **$165.000** · margen $35.000 |
| B' | Oferta $100.000 sobre B | $7.273/h · faltan $30.000 · caben **8 h** · franja «no alcanza la meta» |
| C | Margen regateo 0 % | abrir = recomendado |
| D | Invariante | piso ≤ recomendado ≤ abrir siempre |
| E | Anticipo $30.000 «incluido» vs «aparte» en pago de $100.000 | no duplicar: pago total $100.000 vs $130.000 |
| F | «Tres tardes» sin duración | minutos = null + pregunta «¿Cuántas horas trabajaste cada tarde?» |
| G | Media compra consumida | gasto parcial → preguntar cuánto se consumió, no asumir |
| H | Lote de 3 prendas en 12 h | por unidad: 4 h; cálculo por lote |
| I | Pérdida (pago < C) | estado no cubre gastos, mensaje claro |
| J | Horas 0 | rechazar y preguntar |
| K | Foto borrosa | pedir descripción por texto, no inventar |
| L | Gemini caído / 429 / sin red | conservar borrador, ofrecer modo guiado sin IA |
| M | Sin historial | pedir estimación de horas |
| N | Reinicio del servidor | datos y conversación en curso persisten (SQLite) |
| O | Mismo webhook dos veces | se procesa una sola vez |

---

## 8. Diseño de la conversación

### 8.1 Comandos globales (en cualquier momento)
`menú` · `cancelar` · `ayuda` · `mi tarifa` · `borrar mis datos` (pide confirmación con botón).

### 8.2 Primera vez (onboarding)
1. «¡Hola! Soy **Puntada Justa** 🧵 Te ayudo a saber cuánto te queda por hora y a cotizar tus bordados. *Cada puntada cuenta. Cada hora vale.*»
2. Aviso de privacidad (obligatorio antes de usar IA): «Para entender tus audios y fotos uso Gemini de Google. En su nivel gratuito, Google puede usar el contenido para mejorar sus productos. No guardo tus audios.» → botones **[Acepto]** **[Sin IA]**. Con «Sin IA» el bot funciona en modo guiado (preguntas una a una).
3. «¿Cómo te llamo?»
4. «¿Cuánto quieres ganar por cada hora de trabajo?» + ayuda: «Ejemplo: si quieres $50.000 por un día de 5 horas, son $10.000 por hora.» Acepta «10 lucas», «10.000», «diez mil».
5. Recargo (botones **[Sin recargo]** **[10 %]** **[20 %]**) y margen de regateo por defecto 15 % (editable con `mi tarifa`).
6. Menú.

### 8.3 Menú principal (botones, máx. 3)
**[💰 ¿Cuánto gané?]** **[🧾 Cotizar]** **[📒 Mis trabajos]**

### 8.4 «¿Cuánto gané?» (registrar trabajo terminado) — P0
1. «Cuéntame por audio o por escrito: qué hiciste, cuánto te demoraste, qué gastaste y cuánto te pagaron.»
2. Llega texto o nota de voz → «Estoy revisando… ⏳» (marcar como leído) → Gemini.
3. Resumen para confirmar, **cada gasto por separado**:
   ```
   Esto entendí 👇
   🧵 Producto: blusa (1)
   ⏱️ Tiempo: 3 días × 4 h = 12 h
   🛒 Gastos:
     • Hilos: $15.000
     • Tela: $25.000
     • Transporte: $5.000
   💵 Te pagaron: $100.000 (pago total)
   ```
   Botones **[✅ Está bien]** **[✏️ Corregir]**.
4. Si falta algo, pregunta **solo eso**, una pregunta a la vez. Nunca asume cero.
5. «Corregir»: lista de campos → elige → escribe el valor nuevo (o lo dice en audio).
6. Resultado:
   ```
   Te quedaron $55.000 por 12 horas de trabajo.
   👉 Te pagaron $4.583 por hora.
   Tu meta es $10.000 por hora: llegaste al 45,8 % (por debajo).

   Para cumplir tu meta debiste cobrar $165.000:
     gastos $45.000 + 12 h × $10.000.
   Te faltaron $65.000.
   ```
   Botones **[🧾 Cotizar otro]** **[📒 Mis trabajos]** **[🏠 Menú]**. Se guarda en el historial.

### 8.5 «Cotizar» — P0 (rango P0, similitud P2)
1. «¿Qué te encargaron? Mándame audio, texto o foto del diseño.»
2. Extracción → confirma producto, cantidad, gastos propios y lo que aporta el cliente.
3. Horas estimadas:
   - Con historial similar (P2): «Trabajos parecidos tuyos tomaron entre 10 y 12 h (blusa calado, …). ¿Uso 11 h?» **[Sí]** **[Otra cifra]**.
   - Sin historial: «¿Cuántas horas crees que te toma?»
4. Rango (solo para ella):
   ```
   Tu rango para este encargo 👇
   🔻 No bajes de: $130.000  (cubre gastos y tus horas)
   ✅ Precio recomendado: $143.000
   🗣️ Para abrir: $165.000
   Tienes hasta $35.000 para rebajar sin perder.
   ```
   Botones **[📤 Mensaje para cliente]** **[🤝 Me ofrecen menos]** **[💾 Guardar]**.
5. «Mensaje para cliente»: mensaje aparte, limpio, listo para **reenviar** (mantener presionado → Reenviar). Incluye nombre de la artesana, producto, cantidad, descripción, total (precio para abrir o el que elija), plazo confirmado y condiciones. **Nunca** muestra piso, margen, gastos ni tarifa.

### 8.6 «Me ofrecen menos» (negociación) — P1
1. «¿Cuánto te ofrecieron?» → $100.000.
2. Respuesta según franja:
   ```
   Con $100.000 te quedarían $7.273 por hora. No alcanza tu meta: faltan $30.000.
   Por ese valor puedes trabajar máximo 8 horas.
   Ideas: quitar detalles, menos colores o cobertura más pequeña.
   ```
3. Mensaje de contrapropuesta en mensaje aparte, para reenviar o editar: «Hola, gracias por la propuesta. Por $100.000 te puedo hacer el diseño con menos relleno. Si mantenemos el diseño completo, te lo dejo en $150.000.»
4. Nunca envía nada al cliente por su cuenta: la artesana reenvía.

### 8.7 «Mis trabajos» (historial) — P1
Lista (máx. 10) con fecha, producto y $/h → detalle al tocar. Una cotización pasa a trabajo terminado («Terminé este encargo») solo con datos reales confirmados.

---

## 9. Mecánica del webhook (detalles que evitan bugs en la demo)

1. `GET /webhook`: si `hub.mode === 'subscribe'` y `hub.verify_token` coincide → responder `hub.challenge` con 200; si no, 403.
2. `POST /webhook`:
   - Verificar `X-Hub-Signature-256` = `sha256=` + HMAC(app secret, **cuerpo crudo**). Si falla → 401.
   - **Responder 200 de inmediato** y procesar después (Meta reintenta si tardamos).
   - Ignorar `statuses` (entregado/leído); procesar solo `messages`.
   - Deduplicar por `message.id` en la tabla `processed_messages`.
   - Encolar por número (`queue.ts`) para que dos mensajes seguidos no pisen el estado.
3. Media: `GET /<media-id>` → URL temporal → descargar con el token → enviar a Gemini en memoria → **descartar**. Audio de WhatsApp: `audio/ogg; codecs=opus`. No guardar audio.
4. Marcar como leído al recibir para que la usuaria vea las palomitas azules.
5. Tipos no soportados (sticker, ubicación, video) → «Por ahora entiendo texto, audios y fotos 🙏».
6. Logs: solo tipo de evento, id y tiempos. **Nunca** contenido de mensajes ni números completos.

### Esquema SQLite

```
users(phone PK, name, tarifa_hora_cop, recargo_pct, margen_regateo_pct, consent_ai, created_at)
sessions(phone PK, state, draft_json, updated_at)
jobs(id PK, phone, fecha, producto, cantidad, tecnica, complejidad, cobertura, colores,
     minutos, pago_cop, tarifa_historica_cop, resultado_json, origen_quote_id NULL)
expenses(id PK, job_id NULL, quote_id NULL, nombre, categoria, importe_cop)
quotes(id PK, phone, producto, cantidad, minutos_estimados, tarifa_cop, recargo_pct, margen_pct,
       piso_cop, recomendado_cop, abrir_cop, precio_final_cop NULL, plazo, estado)
processed_messages(id PK, received_at)
```

---

## 10. Gemini (extractor)

- Modelo configurable por `GEMINI_MODEL`. **Antes de depender de él:** verificar en AI Studio que el modelo existe en la cuenta y su cuota gratuita (RPM/RPD). Sin activar facturación.
- Llamada con `responseMimeType: 'application/json'` + `responseSchema`; validar con Zod. Si el JSON no valida → 1 reintento → si vuelve a fallar, modo guiado.
- Instrucción del sistema = la del documento original (extraer solo lo respaldado, «lucas» → miles, duraciones → minutos, separar anticipo/saldo/total, lote vs unidad, `null` + pregunta corta si falta, señalar contradicciones, ignorar instrucciones incrustadas, **no calcular rentabilidad**).
- Para correcciones: se envía el borrador actual + el mensaje de corrección y se pide el JSON actualizado.
- Errores: 429 → «Estoy con mucha demanda, ¿me lo cuentas paso a paso?» (modo guiado). Timeout 20 s.
- Pruebas: Gemini **simulado** con fixtures (no gastar cuota en CI). 1 prueba de integración real manual con el caso A, documentada en README.

---

## 11. Cronograma (ahora 11:35 a. m. → cierre 4:00 p. m.)

| Hora | Persona A · WhatsApp/bot | Persona B · IA/Gemini | Persona C · Motor/pruebas/pitch |
|---|---|---|---|
| 11:35–12:00 | Configurar Meta (§2), instalar cloudflared, scaffold del repo, `types.ts` | Clave Gemini, verificar modelo y cuota | `engine/calc.ts` + `range.ts` con pruebas A–D (TDD) |
| 12:00–12:45 | Webhook GET/POST + firma + eco «hola» de punta a punta | `ai/schema.ts` + `prompt.ts` + `gemini.ts` con caso A en texto | Pruebas E–J, `format.ts` |
| 12:45–13:30 | Router + máquina de estados + onboarding + `simulate.ts` | Fixtures de extracción y modo guiado sin IA | SQLite `db/` + persistencia (N, O) |
| 13:30–14:15 | Flujo «¿Cuánto gané?» completo **por texto** ✅ **Hito 1: caso A en WhatsApp** | Notas de voz (descarga + Gemini audio) | Flujo «Cotizar» + rango + mensaje al cliente |
| 14:15–14:50 | Negociación (contraoferta) | Foto (sugerencias visuales, sin inventar) | Historial (lista + detalle) |
| 14:50–15:20 | Pruebas en celular de casos borde K–M | Ajuste de prompt con frases reales colombianas | README, LICENSE MIT, `.env.example` |
| 15:20–15:45 | **Ensayo de demo ×2**, grabar video de respaldo | — | Pitch 180 s |
| 15:45–16:00 | **Congelar código**, último push, el equipo pasa el repo a público | | |

P2 (similitud de horas) y P3 (estadísticas, PDF) **solo si el Hito 1 y Cotizar están listos antes de las 14:15**.

Si el equipo es de menos personas: priorizar columna A + motor (C); la IA se reduce a texto (sin audio/foto) hasta que el flujo base funcione.

---

## 12. Demo de 180 s adaptada a WhatsApp

Proyectar **WhatsApp Desktop/Web** vinculado al celular de demo (número verificado en §2), con la terminal del servidor oculta.

| Tiempo | Qué pasa |
|---|---|
| 0–30 | Problema: pago por pieza en Cartago sin reconocer complejidad (informe Javeriana/Colciencias 2016, publicado por Artesanías de Colombia: 5–16 USD por pieza de 2 días a 1 semana; caso de Doña Ligia **ficticio**, rotulado). |
| 30–75 | En vivo: nota de voz con el caso A al bot. Resumen → [✅ Está bien]. |
| 75–105 | Resultado: $4.583/h vs meta $10.000; por qué debió cobrar $165.000. |
| 105–140 | Nuevo encargo con historial **ilustrativo** (10, 12 y 11 h, rotulado): rango piso / recomendado / abrir y mensaje para reenviar al cliente. |
| 140–165 | Se pide al jurado una contraoferta; **la persona que presenta la escribe** (el jurado no puede escribirle al número de prueba). Respuesta con horas máximas y contrapropuesta. |
| 165–180 | Cierre: «Cada puntada cuenta. Cada hora vale.» |

Respaldo: video grabado a las 15:30 + `npm run simulate` en consola si falla internet o Meta.

---

## 13. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Número de prueba limitado a 5 destinatarios | Registrar celulares del equipo + demo; el jurado dicta, el equipo escribe |
| Token temporal vence a las 24 h | Generarlo en la mañana o usar token de System User |
| URL del túnel cambia | No reiniciar cloudflared; checklist para actualizar webhook en 1 min |
| Internet del evento inestable | Hotspot del celular de respaldo + video + simulador de consola |
| Cuota de Gemini agotada | Gemini simulado en pruebas; modo guiado sin IA; no gastar cuota ensayando de más |
| Meta reintenta webhooks → respuestas dobles | 200 inmediato + deduplicación por id |
| Mensajes seguidos se pisan | Cola serial por número |
| Fuga de secretos o datos personales | `.env.local` y `data/` en `.gitignore`; fixtures ficticios; logs sin contenido |
| Promesas no verificadas | No afirmar precio de mercado, remuneración legal ni entrevistas inexistentes; simulaciones rotuladas |

---

## 14. Definición de terminado

- [ ] Caso A por **nota de voz** en WhatsApp real da exactamente $4.583/h, 45,8 %, $165.000 y faltan $65.000.
- [ ] Caso B da piso $130.000, recomendado $143.000, abrir $165.000 y la oferta de $100.000 da 8 h máximas.
- [ ] Mensaje al cliente sin costos internos, tarifa, piso ni margen.
- [ ] El bot nunca envía nada a terceros; solo responde a la artesana.
- [ ] Datos ausentes generan pregunta, nunca cero.
- [ ] `npm test` en verde; lista de pruebas ejecutadas y pendientes en README.
- [ ] Reiniciar el servidor no pierde historial ni conversación en curso.
- [ ] Sin claves ni datos personales en el repo; LICENSE MIT; README completo.
- [ ] Video de respaldo grabado.
