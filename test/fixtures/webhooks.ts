// Payloads de webhook de WhatsApp FICTICIOS (números y ids inventados).

export const NUM = '570000000001';

const envolver = (messages: unknown[], contacts = [{ wa_id: NUM, profile: { name: 'Ligia (ficticia)' } }]) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'WABA_FICTICIA',
      changes: [
        {
          field: 'messages',
          value: { messaging_product: 'whatsapp', metadata: { phone_number_id: 'PNID' }, contacts, messages },
        },
      ],
    },
  ],
});

export const texto = (body: string, id = 'wamid.TEXTO1') =>
  envolver([{ from: NUM, id, timestamp: '1798300000', type: 'text', text: { body } }]);

export const audio = envolver([
  { from: NUM, id: 'wamid.AUDIO1', timestamp: '1798300001', type: 'audio', audio: { id: 'MEDIA_AUDIO', mime_type: 'audio/ogg; codecs=opus', voice: true } },
]);

export const imagen = envolver([
  { from: NUM, id: 'wamid.IMG1', timestamp: '1798300002', type: 'image', image: { id: 'MEDIA_IMG', mime_type: 'image/jpeg', caption: 'Así quedó la blusa' } },
]);

export const boton = envolver([
  { from: NUM, id: 'wamid.BTN1', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'menu.gane', title: '💰 ¿Cuánto gané?' } } },
]);

export const lista = envolver([
  { from: NUM, id: 'wamid.LST1', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'job.7', title: 'Blusa calado' } } },
]);

export const sticker = envolver([{ from: NUM, id: 'wamid.STK1', type: 'sticker', sticker: { id: 'X' } }]);

export const estado = {
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'wamid.X', status: 'read' }] } }] }],
};
