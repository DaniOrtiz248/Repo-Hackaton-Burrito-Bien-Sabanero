import type { BotReply } from '../types.js';

// Límites de la WhatsApp Cloud API.
export const LIMITES = {
  texto: 4096,
  cuerpoInteractivo: 1024,
  botones: 3,
  tituloBoton: 20,
  textoBotonLista: 20,
  filasLista: 10,
  tituloFila: 24,
  descripcionFila: 72,
  idRespuesta: 256,
} as const;

function cortar(s: string, max: number): string {
  const chars = Array.from(s); // respeta emojis
  return chars.length <= max ? s : chars.slice(0, max - 1).join('') + '…';
}

/** Traduce una respuesta abstracta del bot al JSON que espera POST /{phone-number-id}/messages.
 *  Para imágenes, `mediaId` es el id que devolvió la subida a /{phone-number-id}/media. */
export function toGraphPayload(to: string, reply: BotReply, mediaId?: string): Record<string, unknown> {
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to };

  switch (reply.type) {
    case 'image':
      if (!mediaId) throw new Error('Falta el id de la imagen subida');
      return { ...base, type: 'image', image: { id: mediaId, ...(reply.caption ? { caption: cortar(reply.caption, 1024) } : {}) } };

    case 'text':
      return { ...base, type: 'text', text: { body: cortar(reply.body, LIMITES.texto), preview_url: false } };

    case 'buttons':
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: cortar(reply.body, LIMITES.cuerpoInteractivo) },
          action: {
            buttons: reply.buttons.slice(0, LIMITES.botones).map((b) => ({
              type: 'reply',
              reply: { id: b.id.slice(0, LIMITES.idRespuesta), title: cortar(b.title, LIMITES.tituloBoton) },
            })),
          },
        },
      };

    case 'list':
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'list',
          body: { text: cortar(reply.body, LIMITES.cuerpoInteractivo) },
          action: {
            button: cortar(reply.button, LIMITES.textoBotonLista),
            sections: [
              {
                rows: reply.rows.slice(0, LIMITES.filasLista).map((r) => ({
                  id: r.id.slice(0, LIMITES.idRespuesta),
                  title: cortar(r.title, LIMITES.tituloFila),
                  ...(r.description ? { description: cortar(r.description, LIMITES.descripcionFila) } : {}),
                })),
              },
            ],
          },
        },
      };
  }
}
