import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createWhatsAppClient } from './whatsapp/client.js';
import { handleMessage } from './bot/router.js';

const config = loadConfig();

const whatsapp = createWhatsAppClient({
  token: config.WHATSAPP_TOKEN,
  phoneNumberId: config.WHATSAPP_PHONE_NUMBER_ID,
  apiVersion: config.GRAPH_API_VERSION,
});

const app = createApp({
  verifyToken: config.WHATSAPP_VERIFY_TOKEN,
  appSecret: config.WHATSAPP_APP_SECRET,
  handle: handleMessage,
  send: whatsapp.send,
  markRead: whatsapp.markRead,
});

app.listen(config.PORT, () => {
  console.log(`Puntada Justa escuchando en http://localhost:${config.PORT}`);
  console.log(`Webhook: POST/GET http://localhost:${config.PORT}/webhook`);
  console.log(`Abre el túnel en otra pestaña: cloudflared tunnel --url http://localhost:${config.PORT}`);
});
