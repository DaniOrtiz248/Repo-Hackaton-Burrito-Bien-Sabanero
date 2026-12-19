import type { BotReply, InboundMessage } from '../types.js';

// Router provisional: saluda y muestra el menú para la prueba de humo de punta a punta.
// Los flujos reales (onboarding, «¿Cuánto gané?», cotizar, negociar, historial) se conectan aquí.

export const MENU: BotReply = {
  type: 'buttons',
  body: '¿Qué quieres hacer?',
  buttons: [
    { id: 'menu.gane', title: '💰 ¿Cuánto gané?' },
    { id: 'menu.cotizar', title: '🧾 Cotizar' },
    { id: 'menu.trabajos', title: '📒 Mis trabajos' },
  ],
};

export async function handleMessage(msg: InboundMessage): Promise<BotReply[]> {
  const nombre = msg.profileName ? `, ${msg.profileName}` : '';

  if (msg.kind === 'unsupported') {
    return [{ type: 'text', body: 'Por ahora entiendo texto, audios y fotos 🙏' }];
  }

  if (msg.kind === 'button' || msg.kind === 'list') {
    return [{ type: 'text', body: `Elegiste «${msg.replyTitle ?? msg.replyId}». Esta parte todavía la estamos bordando 🧵` }, MENU];
  }

  return [
    {
      type: 'text',
      body: `¡Hola${nombre}! Soy *Puntada Justa* 🧵\nTe ayudo a saber cuánto te queda por hora y a cotizar tus bordados.\n_Cada puntada cuenta. Cada hora vale._`,
    },
    MENU,
  ];
}
