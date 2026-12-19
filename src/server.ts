import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createWhatsAppClient } from './whatsapp/client.js';
import { createBot } from './bot/bot.js';
import { openDb } from './db/sqlite.js';
import { createRepo } from './db/repo.js';
import { createGeminiExtractor } from './ai/gemini.js';
import { createGeminiRedactor } from './ai/redactor.js';

const config = loadConfig();

const whatsapp = createWhatsAppClient({
  token: config.WHATSAPP_TOKEN,
  phoneNumberId: config.WHATSAPP_PHONE_NUMBER_ID,
  apiVersion: config.GRAPH_API_VERSION,
});

const extractor = config.GEMINI_API_KEY
  ? createGeminiExtractor({ apiKey: config.GEMINI_API_KEY, model: config.GEMINI_MODEL })
  : null;

const bot = createBot({
  repo: createRepo(openDb(config.DB_PATH)),
  extractor,
  redactor: config.GEMINI_API_KEY ? createGeminiRedactor({ apiKey: config.GEMINI_API_KEY, model: config.GEMINI_MODEL }) : null,
  descargarMedia: whatsapp.downloadMedia,
});

const app = createApp({
  verifyToken: config.WHATSAPP_VERIFY_TOKEN,
  appSecret: config.WHATSAPP_APP_SECRET,
  handle: bot.handle,
  send: whatsapp.send,
  markRead: whatsapp.markRead,
});

app.listen(config.PORT, () => {
  console.log(`Puntada Justa escuchando en http://localhost:${config.PORT}`);
  console.log(`Webhook: POST/GET http://localhost:${config.PORT}/webhook`);
  console.log(extractor ? `IA: Gemini (${config.GEMINI_MODEL})` : 'IA: desactivada (sin GEMINI_API_KEY) → modo guiado');
  console.log(`Base de datos: ${config.DB_PATH}`);
  console.log(`Abre el túnel en otra pestaña: cloudflared tunnel --url http://localhost:${config.PORT}`);
});
