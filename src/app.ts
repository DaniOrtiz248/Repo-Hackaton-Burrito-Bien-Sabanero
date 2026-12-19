import express, { type Request } from 'express';
import type { BotReply, InboundMessage } from './types.js';
import { parseWebhook } from './whatsapp/parse.js';
import { firmaValida } from './whatsapp/signature.js';
import { createDedupe, createKeyedQueue } from './bot/queue.js';

type RequestConRaw = Request & { rawBody?: Buffer };

export type AppDeps = {
  verifyToken: string;
  appSecret: string;
  /** avisar envía un mensaje intermedio («Escuchando tu audio…») antes de la respuesta final. */
  handle: (msg: InboundMessage, avisar: (reply: BotReply) => Promise<unknown>) => Promise<BotReply[]>;
  send: (to: string, reply: BotReply) => Promise<unknown>;
  markRead?: (messageId: string) => Promise<unknown>;
  log?: (evento: string, datos?: Record<string, unknown>) => void;
};

/** Oculta el número: solo los últimos 4 dígitos llegan a los logs. */
export const enmascarar = (tel: string) => `…${tel.slice(-4)}`;

export function createApp(deps: AppDeps) {
  const log = deps.log ?? ((evento, datos) => console.log(`[${new Date().toISOString()}] ${evento}`, datos ?? ''));
  const enqueue = createKeyedQueue();
  const esNuevo = createDedupe();
  const app = express();

  // Guardamos el cuerpo crudo: la firma de Meta se calcula sobre los bytes exactos.
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RequestConRaw).rawBody = Buffer.from(buf);
      },
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Verificación del webhook al registrarlo en Meta.
  app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token === deps.verifyToken && typeof challenge === 'string') {
      log('webhook.verificado');
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    log('webhook.verificacion_rechazada', {
      mode: typeof mode === 'string' ? mode : null,
      token: typeof token === 'string' ? (token.length ? `largo ${token.length}` : 'vacío') : 'ausente',
      agente: (req.get('user-agent') ?? '').slice(0, 60),
      ip: req.get('cf-connecting-ip') ?? req.ip,
    });
    res.sendStatus(403);
  });

  app.post('/webhook', (req, res) => {
    const raw = (req as RequestConRaw).rawBody;
    if (!raw || !firmaValida(raw, req.get('x-hub-signature-256'), deps.appSecret)) {
      log('webhook.firma_invalida');
      res.sendStatus(401);
      return;
    }

    // Responder de inmediato: Meta reintenta si tardamos.
    res.sendStatus(200);

    for (const msg of parseWebhook(req.body)) {
      if (!esNuevo(msg.id)) {
        log('mensaje.duplicado', { id: msg.id });
        continue;
      }
      void enqueue(msg.from, () => procesar(msg));
    }
  });

  async function procesar(msg: InboundMessage) {
    const inicio = Date.now();
    log('mensaje.recibido', { de: enmascarar(msg.from), tipo: msg.kind });
    try {
      deps.markRead?.(msg.id).catch((e) => log('mensaje.marcar_leido_fallo', { error: String(e) }));
      const respuestas = await deps.handle(msg, (r) => deps.send(msg.from, r));
      for (const r of respuestas) await deps.send(msg.from, r);
      log('mensaje.respondido', { de: enmascarar(msg.from), respuestas: respuestas.length, ms: Date.now() - inicio });
    } catch (e) {
      log('mensaje.error', { de: enmascarar(msg.from), error: e instanceof Error ? e.message : String(e) });
      try {
        await deps.send(msg.from, {
          type: 'text',
          body: 'Uy, algo se me enredó 🧶 Lo que me contaste no se perdió. ¿Me lo repites en un momentico?',
        });
      } catch {
        /* sin red hacia Meta: ya quedó en el log */
      }
    }
  }

  return app;
}
