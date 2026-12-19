import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { parseWebhook } from '../src/whatsapp/parse.js';
import { firmaValida, firmar } from '../src/whatsapp/signature.js';
import { toGraphPayload } from '../src/whatsapp/render.js';
import { createApp } from '../src/app.js';
import type { BotReply, InboundMessage } from '../src/types.js';
import * as fx from './fixtures/webhooks.js';

describe('parseWebhook', () => {
  it('texto con nombre de perfil', () => {
    expect(parseWebhook(fx.texto('hola'))).toEqual([
      { id: 'wamid.TEXTO1', from: fx.NUM, profileName: 'Ligia (ficticia)', timestamp: 1798300000, kind: 'text', text: 'hola' },
    ]);
  });
  it('nota de voz con media id y mime', () => {
    const [m] = parseWebhook(fx.audio);
    expect(m?.kind).toBe('audio');
    expect(m?.media).toEqual({ id: 'MEDIA_AUDIO', mimeType: 'audio/ogg; codecs=opus' });
  });
  it('imagen con caption', () => {
    const [m] = parseWebhook(fx.imagen);
    expect(m).toMatchObject({ kind: 'image', text: 'Así quedó la blusa', media: { id: 'MEDIA_IMG' } });
  });
  it('botón y lista', () => {
    expect(parseWebhook(fx.boton)[0]).toMatchObject({ kind: 'button', replyId: 'menu.gane' });
    expect(parseWebhook(fx.lista)[0]).toMatchObject({ kind: 'list', replyId: 'job.7', replyTitle: 'Blusa calado' });
  });
  it('sticker es no soportado; estados y basura se ignoran', () => {
    expect(parseWebhook(fx.sticker)[0]?.kind).toBe('unsupported');
    expect(parseWebhook(fx.estado)).toEqual([]);
    expect(parseWebhook({})).toEqual([]);
    expect(parseWebhook(null)).toEqual([]);
  });
});

describe('firma X-Hub-Signature-256', () => {
  const secreto = 'secreto-de-prueba';
  const cuerpo = Buffer.from('{"a":1}');
  it('acepta la firma correcta', () => expect(firmaValida(cuerpo, firmar(cuerpo, secreto), secreto)).toBe(true));
  it('rechaza firma ausente, mal formada o de otro secreto', () => {
    expect(firmaValida(cuerpo, undefined, secreto)).toBe(false);
    expect(firmaValida(cuerpo, 'sha256=zz', secreto)).toBe(false);
    expect(firmaValida(cuerpo, firmar(cuerpo, 'otro'), secreto)).toBe(false);
  });
  it('rechaza cuerpo alterado', () => {
    expect(firmaValida(Buffer.from('{"a":2}'), firmar(cuerpo, secreto), secreto)).toBe(false);
  });
});

describe('toGraphPayload', () => {
  it('texto', () => {
    expect(toGraphPayload(fx.NUM, { type: 'text', body: 'hola' })).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: fx.NUM,
      type: 'text',
      text: { body: 'hola', preview_url: false },
    });
  });
  it('botones: máximo 3 y títulos ≤ 20 caracteres', () => {
    const p = toGraphPayload(fx.NUM, {
      type: 'buttons',
      body: 'x',
      buttons: [1, 2, 3, 4].map((i) => ({ id: `b${i}`, title: `Un título demasiado largo ${i}` })),
    }) as any;
    expect(p.interactive.action.buttons).toHaveLength(3);
    for (const b of p.interactive.action.buttons) expect(Array.from(b.reply.title as string).length).toBeLessThanOrEqual(20);
  });
  it('lista: máximo 10 filas', () => {
    const p = toGraphPayload(fx.NUM, {
      type: 'list',
      body: 'x',
      button: 'Ver',
      rows: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, title: `Fila ${i}` })),
    }) as any;
    expect(p.interactive.action.sections[0].rows).toHaveLength(10);
  });
});

describe('servidor del webhook', () => {
  const secreto = 'secreto-de-prueba';
  const verifyToken = 'token-verificacion-123';
  const enviados: { to: string; reply: BotReply }[] = [];
  const manejados: InboundMessage[] = [];
  let server: Server;
  let url: string;

  beforeAll(async () => {
    const app = createApp({
      verifyToken,
      appSecret: secreto,
      handle: async (m) => {
        manejados.push(m);
        return [{ type: 'text', body: 'ok' }];
      },
      send: async (to, reply) => enviados.push({ to, reply }),
      markRead: async () => undefined,
      log: () => undefined,
    });
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  const postFirmado = (payload: unknown, firma?: string) => {
    const body = JSON.stringify(payload);
    return fetch(`${url}/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': firma ?? firmar(body, secreto) },
      body,
    });
  };
  const esperar = () => new Promise((r) => setTimeout(r, 50));

  it('GET verifica con el token correcto y devuelve el challenge', async () => {
    const ok = await fetch(`${url}/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=4242`);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('4242');
    const mal = await fetch(`${url}/webhook?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=4242`);
    expect(mal.status).toBe(403);
  });

  it('POST sin firma válida → 401 y no procesa', async () => {
    const res = await postFirmado(fx.texto('hola', 'wamid.MAL'), 'sha256=00');
    expect(res.status).toBe(401);
    await esperar();
    expect(manejados.find((m) => m.id === 'wamid.MAL')).toBeUndefined();
  });

  it('POST firmado → 200, procesa y responde a la remitente', async () => {
    const res = await postFirmado(fx.texto('hola', 'wamid.OK1'));
    expect(res.status).toBe(200);
    await esperar();
    expect(manejados.filter((m) => m.id === 'wamid.OK1')).toHaveLength(1);
    expect(enviados.at(-1)).toEqual({ to: fx.NUM, reply: { type: 'text', body: 'ok' } });
  });

  it('reintento de Meta con el mismo id se procesa una sola vez', async () => {
    await postFirmado(fx.texto('hola', 'wamid.DUP'));
    await postFirmado(fx.texto('hola', 'wamid.DUP'));
    await esperar();
    expect(manejados.filter((m) => m.id === 'wamid.DUP')).toHaveLength(1);
  });

  it('estados de entrega no generan respuesta', async () => {
    const antes = enviados.length;
    expect((await postFirmado(fx.estado)).status).toBe(200);
    await esperar();
    expect(enviados.length).toBe(antes);
  });
});

describe('envío de imágenes', () => {
  it('sube la imagen a /media y luego la envía por id', async () => {
    const { createWhatsAppClient } = await import('../src/whatsapp/client.js');
    const llamadas: { url: string; body: unknown }[] = [];
    const fetchFalso = (async (url: string, init?: RequestInit) => {
      llamadas.push({ url, body: init?.body });
      const json = url.endsWith('/media') ? { id: 'MEDIA123' } : { messages: [{ id: 'wamid.x' }] };
      return new Response(JSON.stringify(json), { status: 200 });
    }) as unknown as typeof fetch;
    const wa = createWhatsAppClient({ token: 't', phoneNumberId: 'PNID', apiVersion: 'v23.0' }, fetchFalso);
    await wa.send('570000000001', { type: 'image', data: Buffer.from([0xff, 0xd8]), mimeType: 'image/jpeg' });
    expect(llamadas.map((l) => l.url)).toEqual([
      'https://graph.facebook.com/v23.0/PNID/media',
      'https://graph.facebook.com/v23.0/PNID/messages',
    ]);
    expect(llamadas[0]!.body).toBeInstanceOf(FormData);
    expect(JSON.parse(String(llamadas[1]!.body))).toMatchObject({ type: 'image', image: { id: 'MEDIA123' } });
  });
});
