import type { BotReply } from '../types.js';
import { toGraphPayload } from './render.js';

export type WhatsAppConfig = {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
};

export class GraphError extends Error {
  constructor(public status: number, public detalle: string) {
    super(`Graph API respondió ${status}: ${detalle}`);
    this.name = 'GraphError';
  }
}

const TIMEOUT_MS = 15_000;
/** Tamaño máximo de media que aceptamos descargar (WhatsApp permite audio hasta 16 MB). */
export const MAX_MEDIA_BYTES = 16 * 1024 * 1024;

export function createWhatsAppClient(cfg: WhatsAppConfig, fetchImpl: typeof fetch = fetch) {
  const graph = `https://graph.facebook.com/${cfg.apiVersion}`;
  const auth = { Authorization: `Bearer ${cfg.token}` };

  async function post(body: Record<string, unknown>) {
    const res = await fetchImpl(`${graph}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new GraphError(res.status, await resumenError(res));
    return res.json() as Promise<unknown>;
  }

  /** Sube un archivo a WhatsApp y devuelve su id (Meta lo guarda 30 días). */
  async function uploadMedia(data: Buffer, mimeType: string): Promise<string> {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mimeType);
    form.append('file', new Blob([new Uint8Array(data)], { type: mimeType }), mimeType === 'image/png' ? 'tarjeta.png' : 'tarjeta.jpg');
    const res = await fetchImpl(`${graph}/${cfg.phoneNumberId}/media`, {
      method: 'POST',
      headers: auth,
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new GraphError(res.status, await resumenError(res));
    const { id } = (await res.json()) as { id?: string };
    if (!id) throw new GraphError(502, 'La subida de media no devolvió id');
    return id;
  }

  return {
    /** Envía una respuesta del bot a un número. Las imágenes se suben primero y se envían por id. */
    async send(to: string, reply: BotReply) {
      if (reply.type === 'image') return post(toGraphPayload(to, reply, await uploadMedia(reply.data, reply.mimeType)));
      return post(toGraphPayload(to, reply));
    },

    /** Marca el mensaje como leído (palomitas azules). */
    markRead(messageId: string) {
      return post({ messaging_product: 'whatsapp', status: 'read', message_id: messageId });
    },

    /** Descarga un audio o imagen recibido. Se mantiene solo en memoria. */
    async downloadMedia(mediaId: string): Promise<{ data: Buffer; mimeType: string }> {
      const meta = await fetchImpl(`${graph}/${mediaId}`, { headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!meta.ok) throw new GraphError(meta.status, await resumenError(meta));
      const info = (await meta.json()) as { url?: string; mime_type?: string; file_size?: number };
      if (!info.url) throw new GraphError(502, 'La respuesta de media no trae URL');
      if (info.file_size && info.file_size > MAX_MEDIA_BYTES) throw new GraphError(413, 'Archivo demasiado grande');

      const file = await fetchImpl(info.url, { headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!file.ok) throw new GraphError(file.status, await resumenError(file));
      const data = Buffer.from(await file.arrayBuffer());
      if (data.byteLength > MAX_MEDIA_BYTES) throw new GraphError(413, 'Archivo demasiado grande');
      return { data, mimeType: info.mime_type ?? file.headers.get('content-type') ?? 'application/octet-stream' };
    },
  };
}

export type WhatsAppClient = ReturnType<typeof createWhatsAppClient>;

/** Extrae el mensaje de error de Graph sin volcar todo el cuerpo a los logs. */
async function resumenError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: { message?: string; code?: number } };
    return j.error ? `${j.error.code ?? ''} ${j.error.message ?? ''}`.trim() : res.statusText;
  } catch {
    return res.statusText;
  }
}
