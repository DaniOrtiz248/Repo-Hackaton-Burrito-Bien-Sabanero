import type { InboundMessage } from '../types.js';

// Forma mínima del payload de webhook de WhatsApp Cloud API que usamos.
type RawMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  audio?: { id?: string; mime_type?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
  button?: { text?: string; payload?: string };
};

type RawValue = {
  messaging_product?: string;
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: RawMessage[];
};

type RawWebhook = {
  object?: string;
  entry?: { changes?: { field?: string; value?: RawValue }[] }[];
};

/**
 * Convierte el webhook de Meta en mensajes normalizados.
 * Ignora estados (entregado/leído) y cualquier cosa que no sea un mensaje.
 */
export function parseWebhook(body: unknown): InboundMessage[] {
  const payload = body as RawWebhook;
  if (payload?.object !== 'whatsapp_business_account') return [];
  const out: InboundMessage[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') continue;
      const value = change.value ?? {};
      const nombres = new Map((value.contacts ?? []).map((c) => [c.wa_id, c.profile?.name]));

      for (const m of value.messages ?? []) {
        if (!m.id || !m.from) continue;
        const base = {
          id: m.id,
          from: m.from,
          profileName: nombres.get(m.from) ?? undefined,
          timestamp: m.timestamp ? Number(m.timestamp) : undefined,
        };
        out.push({ ...base, ...contenido(m) });
      }
    }
  }
  return out;
}

function contenido(m: RawMessage): Omit<InboundMessage, 'id' | 'from' | 'profileName' | 'timestamp'> {
  switch (m.type) {
    case 'text':
      return { kind: 'text', text: m.text?.body ?? '' };
    case 'audio':
      return m.audio?.id
        ? { kind: 'audio', media: { id: m.audio.id, mimeType: m.audio.mime_type ?? 'audio/ogg' } }
        : { kind: 'unsupported' };
    case 'image':
      return m.image?.id
        ? {
            kind: 'image',
            text: m.image.caption,
            media: { id: m.image.id, mimeType: m.image.mime_type ?? 'image/jpeg' },
          }
        : { kind: 'unsupported' };
    case 'interactive': {
      const b = m.interactive?.button_reply;
      if (b?.id) return { kind: 'button', replyId: b.id, replyTitle: b.title };
      const l = m.interactive?.list_reply;
      if (l?.id) return { kind: 'list', replyId: l.id, replyTitle: l.title };
      return { kind: 'unsupported' };
    }
    case 'button':
      return { kind: 'button', replyId: m.button?.payload ?? m.button?.text ?? '', replyTitle: m.button?.text };
    default:
      return { kind: 'unsupported' };
  }
}
