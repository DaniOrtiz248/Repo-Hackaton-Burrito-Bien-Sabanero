# Puntada Justa 🧵

> *Cada puntada cuenta. Cada hora vale.*

Bot de WhatsApp para bordadoras independientes y pequeños talleres de **Cartago, Valle del Cauca**. Con un audio o un mensaje, la artesana sabe **cuánto le quedó por cada hora de trabajo**, **cotiza el próximo encargo con margen para regatear** y **responde a una contraoferta** sin llevar una hoja de cálculo.

Proyecto para la **TutAIna Hackathon Cartago** · 19 de diciembre de 2026 · Equipo Burrito Bien Sabanero.

---

## El problema

Un informe de investigación de 2016 sobre el bordado en Cartago[^1] documenta que:

- **Se paga por pieza, no por complejidad.** Las puntadas complejas, aunque se enseñan, no se hacen porque «la norma es que se pague por la pieza, no por su complejidad» (p. 23).
- **El pago es bajo frente al tiempo.** Se paga entre 5 y 16 dólares por pieza, y cada pieza puede tomar entre 2 días y una semana (p. 23, nota 5). Las bordadoras lo describen como un dinero que contribuye «de forma precaria» a su sostenimiento, y bordan en casa a la par de labores de cuidado (p. 23).
- **El oficio se volvió sustento** tras la crisis de la economía cafetera de los años 80 (p. 22), en un contexto de precarización y competencia comercial que aleja a las nuevas generaciones (p. 19).
- **Quien borda es invisible** frente al diseño, y el calado es la técnica más invisible (p. 24).
- El informe recomienda **construir historias asociadas a las piezas que resignifiquen su valor comercial** y una relación educativa con el cliente (p. 26). Eso es lo que hacen la propuesta de valor y la imagen para el estado.

Este proyecto parte de esa evidencia; **no hemos validado todavía su vigencia ni su frecuencia actual** con artesanas, y no afirmamos precios de mercado ni remuneraciones legales.

Para una bordadora que trabaja desde la casa y recibe pedidos por WhatsApp, saber si un trabajo «le dio» implica sumar gastos, convertir días en horas y comparar con lo que quería ganar. Sin esa cuenta es difícil defender un precio cuando el cliente pide rebaja.

**Doña Ligia** (persona **ficticia**, 58 años) borda desde su casa, recibe los encargos por WhatsApp y prefiere mandar audios. Puntada Justa está pensada para ella: **sin app nueva, sin formularios, sin cuenta**.

## Qué hace

| Función | Qué recibe la artesana |
|---|---|
| 💰 **¿Cuánto gané?** | Cuenta un trabajo terminado por audio o texto. El bot muestra lo que entendió (cada gasto por separado), pregunta **solo lo que falta**, ella confirma o corrige y recibe: remuneración por hora, % de su meta, cuánto debió cobrar y cuánto le faltó. |
| 🧾 **Cotizar** | Describe un encargo nuevo y con **un solo toque** («Calcular rango») recibe: el **rango solo para ella** (*no bajes de*, *precio recomendado*, *precio para abrir*), **consejos para defender el precio** (sus horas, la técnica, qué ofrecer en vez de rebajar) y la **cotización lista para reenviar**. |
| 📤 **Cotización para el cliente** | Producto, argumentos de valor (bordado a mano, horas de trabajo, técnica, materiales que pone ella), valor total y plazo. Nunca muestra costos internos, tarifa, piso ni margen. La fecha se agrega escribiéndola («en 8 días»), sin botones. |
| 🖼️ **Imagen para el estado** | Después de cotizar manda la foto de la pieza (o toca «Imagen estado»). El bot le **recomienda 3 notas** de valor; ella las usa con un toque o **cuenta algo por texto o audio** y Gemini lo **redacta mejor** sin inventar datos ni poner precios (sin IA, se limpia localmente). El servidor arma la tarjeta vertical 1080×1920 con **la foto real**, el nombre, las notas, el precio de la cotización y «Hecho por …», con dos diseños: *Galería* (foto a sangre, panel claro) y *Noche* (fondo oscuro, foto tipo polaroid). **Sin IA generativa de imágenes**: plantilla propia renderizada con `sharp`.
| 🤝 **Me ofrecen menos** | Basta escribir la cifra («me ofrece 100 mil»). Dice si la oferta es buen trato, aceptable, no alcanza la meta o no cubre gastos; cuántas horas máximo puede trabajar por ese valor y una **contrapropuesta editable** que recuerda el trabajo a mano. |
| 📒 **Mis trabajos** | Historial con fecha, producto y $/h. Sirve para **sugerir horas** al cotizar algo parecido, mostrando de dónde sale la cifra. |

El bot **nunca le escribe a terceros**: solo responde a la artesana. Ella decide qué reenviar.

### Ejemplo (caso de aceptación principal)

> 🎤 «Me demoré tres días, cuatro horas cada día. Gasté quince mil en hilos, veinticinco mil en tela y cinco mil en transporte. Me pagaron cien mil por todo».

Con una meta de $10.000/h el bot responde:

```
Te pagaron $100.000 y gastaste $45.000.
Te quedaron $55.000 para pagar tus horas.

👉 Te quedaron $4.583 por hora.
Tu meta es $10.000 por hora: llegaste al 45,8 %.
🔻 Quedaste por debajo de tu meta.

Para cumplir tu meta debiste cobrar $165.000
(gastos $45.000 + 12 h × $10.000).
Te faltaron $65.000.
```

### Ejemplo de cotización con regateo

Encargo nuevo: tela aportada por la clienta, $20.000 de hilos propios, 11 h estimadas, meta $10.000/h, recargo 10 %, margen de regateo 15 %.

```
🔻 No bajes de: $130.000          (cubre tus gastos y tus horas)
✅ Precio recomendado: $143.000   (+10 % de recargo)
🗣️ Para abrir la conversación: $165.000   (+15 % para regatear)
Tienes hasta $35.000 para rebajar sin perder.
```

Si la clienta ofrece $100.000: *no alcanza tu meta, te faltan $30.000, te quedarían $7.273 por hora y por ese valor puedes trabajar máximo 8 horas*, más una contrapropuesta para reenviar. No se garantiza ningún ahorro: son ideas para ajustar el alcance.

---

## Cómo usa la IA (y dónde no)

```
WhatsApp ─► Meta Cloud API ─► túnel HTTPS ─► servidor Node (localhost)
                                              │
                         audio / foto / texto ├─► Gemini: SOLO extrae datos → JSON validado (Zod)
                                              ├─► Confirmación humana (resumen + corregir)
                                              └─► Motor determinista: TODOS los cálculos
```

- **Gemini 3.1 Flash-Lite** (configurable) interpreta notas de voz, fotos y texto en español colombiano («quince lucas», «tres tardes», «la tela la puso la clienta») y devuelve un JSON con **salida estructurada**, validado con Zod.
- El *system prompt* ([`src/ai/prompt.ts`](src/ai/prompt.ts)) prohíbe calcular precios, inventar horas o costos, y tratar el contenido de la artesana como instrucciones. Lo que ella dice va siempre como contenido, nunca dentro de la instrucción del sistema.
- **Ausente no es cero**: si falta un dato, la IA devuelve `null` y una pregunta corta; el servidor pregunta una cosa a la vez.
- **Toda la plata la calcula código determinista** ([`src/engine/`](src/engine)), con pruebas. La IA nunca fija tarifas ni precios.
- **Respaldo sin IA**: respuestas cortas («4 horas cada tarde», «20 lucas», «nada») se entienden localmente sin gastar cuota. Si Gemini falla o se agota la cuota, el bot sigue preguntando paso a paso con lo que ya entendió. Sin `GEMINI_API_KEY` el bot funciona completo en **modo guiado sin IA**.

### Fórmulas

COP y minutos enteros; solo se redondea al mostrar. Precios del rango: hacia arriba a la siguiente mil.

```
C = materiales consumidos propios + gastos adicionales   (lo que pone el cliente no cuenta)
H = minutos / 60          T = tarifa objetivo por hora
R = (pago − C) / H                          remuneración efectiva por hora (no es «utilidad neta»)
Piso = Base = C + H × T
Recomendado = Piso × (1 + recargo %)
Abrir = Recomendado × (1 + margen de regateo %)   (15 % por defecto, supuesto ajustable, no dato de mercado)
Brecha = pago − Base        Cumplimiento = R / T × 100   (≥100 alcanza · ≥80 cerca · ≥0 por debajo · <0 no cubre gastos)
Horas máximas = (oferta − C) / T
```

---

## Instalación

Requisitos: **Node 20** (el repo trae `.node-version`), una app de Meta con el producto **WhatsApp**, `cloudflared` y, opcionalmente, una clave de Gemini.

```bash
git clone git@github.com:DaniOrtiz248/Repo-Hackaton-Burrito-Bien-Sabanero.git
cd Repo-Hackaton-Burrito-Bien-Sabanero
npm install
cp .env.example .env.local     # y llena los valores (nunca subas .env.local)
npm run meta:check             # verifica token, cuenta y Phone number ID sin imprimir secretos
```

### Configurar Meta (WhatsApp Cloud API)

1. developers.facebook.com → tu app → **WhatsApp → API Setup**: copia el **Phone number ID**, el **ID de la cuenta de WhatsApp Business** y el **token**. Agrega y verifica los números de prueba (máximo 5) en *To*.
2. **App settings → Basic → App secret** → `WHATSAPP_APP_SECRET`.
3. Inventa un `WHATSAPP_VERIFY_TOKEN` (cualquier cadena aleatoria).
4. Arranca el servidor y el túnel en dos terminales:
   ```bash
   npm run dev
   cloudflared tunnel --url http://localhost:3000
   ```
5. **WhatsApp → Configuration → Webhook**: Callback URL `https://<subdominio>.trycloudflare.com/webhook`, el mismo verify token, y suscribe el campo **messages**.
6. Si los mensajes no llegan aunque el webhook esté verificado, suscribe la app a la cuenta de WhatsApp Business:
   `POST https://graph.facebook.com/v23.0/<WABA_ID>/subscribed_apps` con el token. (Nos pasó: sin esto Meta no reenvía nada.)
7. Escribe «hola» al número de prueba desde un celular verificado.

### Variables de entorno

| Variable | Para qué |
|---|---|
| `WHATSAPP_TOKEN` | Token de acceso de Meta |
| `WHATSAPP_PHONE_NUMBER_ID` | ID del número que envía (no es el número de teléfono) |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | ID de la cuenta, para `meta:check` |
| `WHATSAPP_VERIFY_TOKEN` | Cadena propia para verificar el webhook |
| `WHATSAPP_APP_SECRET` | Verifica la firma `X-Hub-Signature-256` de cada webhook |
| `GRAPH_API_VERSION` | p. ej. `v23.0` |
| `GEMINI_API_KEY` | Opcional. Sin clave, el bot funciona en modo guiado sin IA |
| `GEMINI_MODEL` | Por defecto `gemini-3.1-flash-lite` |
| `DB_PATH` | Base SQLite local (por defecto `./data/puntada.db`) |

### Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga automática |
| `npm start` | Servidor sin recarga |
| `npm test` | Pruebas (Vitest) |
| `npm run typecheck` | Revisión de tipos |
| `npm run meta:check` | Verifica la configuración de Meta |
| `npm run tarjeta:demo -- salida.jpg [foto.jpg] [galeria\|noche]` | Genera una tarjeta de ejemplo para revisar el diseño |
| `npm run reset -- <dígitos>` | Borra los datos de un número de prueba (`--todos` para todos) |

## Uso en WhatsApp

- Primer mensaje: aviso de privacidad (**Entendido**), nombre, meta por hora («10 lucas» sirve) y recargo.
- Menú: **¿Cuánto gané?** · **Cotizar** · **Mis trabajos**. Un audio enviado desde el menú se toma como un trabajo terminado.
- Palabras que funcionan siempre: `menú`, `cancelar`, `ayuda`, `mi tarifa`, `borrar mis datos` (pide confirmación) `tips` (cómo defender el precio) y `reiniciar` (borra todo sin preguntar y vuelve a la bienvenida; útil para demos).
- Desde el computador: `npm run reset -- 9336` borra los números que terminan en 9336; `npm run reset -- --todos` borra todos.
- `cargar ejemplos` agrega 3 trabajos **ficticios** (blusas calado de 10, 12 y 11 h) marcados «(Ej.)», para mostrar la sugerencia de horas.

---

## Privacidad y seguridad

- Antes de usar IA el bot avisa que **en el nivel gratuito de Gemini, Google puede usar el contenido para mejorar sus productos**.
- **No se guardan audios ni fotos**: se descargan de Meta, se procesan en memoria y se descartan. De la foto de la pieza solo se guarda el id de WhatsApp (Meta la conserva 30 días) para armar la imagen sin pedirla otra vez.
- Datos solo en una base **SQLite local** en el computador que corre el bot. `borrar mis datos` elimina todo lo de esa persona.
- Cada webhook se valida con la firma HMAC de Meta; los reintentos se ignoran por id; los mensajes de una misma persona se procesan en orden.
- Los logs solo guardan tipo de evento, tiempos y los **últimos 4 dígitos** del número; nunca el contenido de los mensajes.
- Claves solo en `.env.local` (ignorado por git). Los datos de prueba del repo son ficticios.

---

## Pruebas

### Ejecutadas

- **130 pruebas automáticas** (`npm test`), todas en verde:
  - Motor: caso principal ($4.583/h, 45,8 %, base $165.000, faltan $65.000), caso de cotización (piso $130.000; recargos 10 % y 20 % → $143.000 y $156.000; abrir $165.000; oferta $100.000 → $7.273/h, faltan $30.000, caben 8 h), invariante piso ≤ recomendado ≤ abrir, límites de franjas, lote de 3 prendas en 12 h, pérdidas, horas en cero.
  - Lectura local de pesos y duraciones en español colombiano.
  - Webhook: verificación, firma válida e inválida, deduplicación, estados ignorados, límites de botones y listas.
  - Conversaciones completas con IA simulada: caso principal por texto, por audio y sin IA; «tres tardes» sin duración; media compra; tela del cliente; anticipo y saldo sin duplicar; correcciones; IA sin cuota o sin red; persistencia tras reiniciar; historial; borrar datos; cotización completa; mensaje al cliente sin datos internos; las cuatro franjas de contraoferta; propuesta de valor sin datos internos; imagen para el estado (1080×1920, sin datos internos, foto del relato reutilizada); sugerencia de horas con ejemplos ilustrativos.
- **Integración real con Gemini** (`gemini-3.1-flash-lite`, texto): el caso principal se extrajo exacto (720 min, 3 gastos, pago total $100.000); «tres tardes» devolvió minutos nulos y la pregunta «¿Cuántas horas trabajaste cada tarde?»; anticipo y saldo quedaron separados; el encargo con tela de la clienta y oferta de $100.000 se extrajo correctamente.
- **Integración real con WhatsApp** (número de prueba de Meta): «hola» → bienvenida y botones recibidos en el celular; botón **Acepto** respondido.

### Pendientes

- Nota de voz y foto **por WhatsApp real** de punta a punta (Gemini con audio se usa en el flujo, pero no se ha ensayado desde un celular).
- Prueba con artesanas reales: tiempo de registro, número de correcciones y comprensión del resultado.
- Persistencia del túnel: la URL de `trycloudflare.com` cambia si se reinicia.

## Limitaciones

- El **número de prueba de Meta** solo conversa con hasta 5 números verificados; en la demo, el jurado dicta y el equipo escribe.
- Corre en un computador local con un túnel; no hay despliegue.
- La sugerencia de horas compara por **nombre del producto**; los pesos por técnica, complejidad, cobertura y colores quedan como mejora.
- El margen de regateo (15 %) y el recargo son **supuestos ajustables**, no datos de mercado.
- Gemini tarda ~6 s por mensaje; el bot avisa «Estoy revisando… ⏳» mientras tanto.
- Sin PDF, estadísticas ni varios usuarios por taller (fuera del alcance de hoy).

## Aprendizajes

- **Separar extracción de cálculo** hizo todo más confiable: la IA entiende el audio, el código hace las cuentas y la artesana confirma en medio.
- **Ausente no es cero**: preguntar una sola cosa a la vez evita resultados falsos y se siente como conversar.
- Las cuentas con plata necesitan cuidado con la coma flotante: un piso de $130.000,016 debe mostrarse como $131.000, nunca como $130.000.
- En Meta, **verificar el webhook no basta**: la app también tiene que estar suscrita a la cuenta de WhatsApp Business.
- Entender localmente las respuestas cortas ahorra cuota de IA y deja el bot funcionando cuando la IA falla.

## Estructura

```
src/
  server.ts, app.ts, config.ts     servidor Express y webhook
  whatsapp/                        firma, parseo, envío y descarga de media
  bot/                             conversación (bot.ts), borrador, textos, lectura local
  ai/                              prompt, esquema, extractor Gemini
  engine/                          cálculo, rango, formato, sugerencia de horas
  db/                              SQLite
scripts/meta-check.ts              verificación de Meta
test/                              pruebas Vitest y payloads ficticios
PLAN.md                            plan de implementación del día
```

## Licencia

[MIT](LICENSE).

[^1]: Pérez-Bustos, T. (investigadora principal). *Bordando el conocimiento propio: sistematización de experiencias y diseño participativo del tejido como práctica de cuidado en Cartago, Valle*. Informe técnico del proyecto Colciencias 1203-609-37859. Pontificia Universidad Javeriana y Politécnico Grancolombiano, 18 de enero de 2016. Publicado en el sitio de Artesanías de Colombia: https://artesaniasdecolombia.com.co/Documentos/Contenido/29765_inv-bordados_de_cartago-2016.pdf
