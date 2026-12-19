// Textos del bot en español colombiano. Frases cortas, claras y con estados en texto (no solo emojis).
import type { BotReply } from '../types.js';
import type { CalcResult } from '../engine/calc.js';
import { cop, duracion, pct } from '../engine/format.js';
import { gastosPropios, type Borrador } from './borrador.js';

export const LEMA = '_Cada puntada cuenta. Cada hora vale._';

export const MENU: BotReply = {
  type: 'buttons',
  body: '¿Qué quieres hacer?',
  buttons: [
    { id: 'menu.gane', title: '💰 ¿Cuánto gané?' },
    { id: 'menu.cotizar', title: '🧾 Cotizar' },
    { id: 'menu.trabajos', title: '📒 Mis trabajos' },
  ],
};

export const BIENVENIDA: BotReply[] = [
  {
    type: 'text',
    body: `¡Hola! Soy *Puntada Justa* 🧵\nTe ayudo a saber cuánto te queda por cada hora de bordado y a cotizar tus encargos con margen para negociar.\n${LEMA}`,
  },
  {
    type: 'buttons',
    body:
      'Antes de empezar: para entender tus audios y fotos uso *Gemini de Google*. En su versión gratuita, Google puede usar lo que le envío para mejorar sus productos. *No guardo tus audios.*\n\nSi prefieres, funciono sin IA: te pregunto todo paso a paso por escrito.',
    buttons: [
      { id: 'consent.si', title: '✅ Acepto' },
      { id: 'consent.no', title: '✍️ Sin IA' },
    ],
  },
];

export const PREGUNTA_TARIFA =
  '¿Cuánto quieres ganar por *cada hora* de trabajo?\n\nEjemplo: si quieres $50.000 por un día de 5 horas, son $10.000 por hora. Puedes escribir «10 mil» o «10 lucas».';

export const PREGUNTA_RECARGO: BotReply = {
  type: 'buttons',
  body:
    '¿Quieres sumar un recargo a tus cotizaciones? Sirve para imprevistos, diseño o entregas rápidas. Lo puedes cambiar después.',
  buttons: [
    { id: 'recargo.0', title: 'Sin recargo' },
    { id: 'recargo.10', title: '10 %' },
    { id: 'recargo.20', title: '20 %' },
  ],
};

export const AYUDA = `Puedo ayudarte con:
💰 *¿Cuánto gané?* Me cuentas un trabajo que ya entregaste y te digo cuánto te quedó por hora.
🧾 *Cotizar*: te doy un rango de precio para un encargo nuevo.
📒 *Mis trabajos*: tu historial.

Palabras que entiendo en cualquier momento:
• *menú* para volver al inicio
• *cancelar* para dejar lo que estás haciendo
• *mi tarifa* para cambiar cuánto quieres ganar por hora
• *borrar mis datos* para eliminar todo lo tuyo`;

export const PEDIR_RELATO =
  'Cuéntame por audio 🎤 o por escrito: *qué hiciste, cuánto te demoraste, qué gastaste y cuánto te pagaron*.\n\nEjemplo: «Hice una blusa, me demoré tres días, cuatro horas cada día. Gasté 15 mil en hilos y 25 mil en tela. Me pagaron 100 mil».';

export const PEDIR_CORRECCION =
  '¿Qué cambio? Escríbemelo o dímelo en audio. Por ejemplo: «la tela fue 30 mil», «fueron 10 horas» o «me pagaron 120 mil».';

export const NO_ENTENDI = 'No te entendí bien 🙈';

export const SIN_IA_AUDIO = 'En modo sin IA no puedo escuchar audios ni ver fotos 🙏 ¿Me lo escribes?';

export function botonesConfirmar(body: string): BotReply {
  return {
    type: 'buttons',
    body,
    buttons: [
      { id: 'gane.ok', title: '✅ Está bien' },
      { id: 'gane.corregir', title: '✏️ Corregir' },
      { id: 'gane.cancelar', title: '❌ Cancelar' },
    ],
  };
}

export function resumen(b: Borrador): string {
  const l: string[] = ['Esto entendí 👇', ''];
  l.push(`🧵 *Producto:* ${b.producto}${b.cantidad && b.cantidad > 1 ? ` (${b.cantidad} piezas)` : ''}`);
  l.push(`⏱️ *Tiempo:* ${b.minutos ? duracion(b.minutos) : 'falta'}`);
  if (b.gastos.length === 0) l.push('🛒 *Gastos:* ninguno');
  else {
    l.push('🛒 *Gastos:*');
    for (const g of b.gastos) {
      const valor = g.aportadoPorCliente ? 'lo puso el cliente' : g.importeCOP === null ? 'falta' : cop(g.importeCOP);
      l.push(`   • ${g.nombre}: ${valor}`);
    }
    if (b.gastos.some((g) => !g.aportadoPorCliente)) l.push(`   Total tus gastos: ${cop(gastosPropios(b))}`);
  }
  l.push(`💵 *Te pagaron:* ${b.pagoCOP === null ? 'falta' : cop(b.pagoCOP)}`);

  const v = b.visual;
  if (v && (v.tecnica || v.complejidad || v.colores)) {
    const partes = [
      v.tecnica && `técnica ${v.tecnica}`,
      v.complejidad && `complejidad ${v.complejidad}`,
      v.cobertura && `cobertura ${v.cobertura}`,
      v.colores && `${v.colores} colores`,
    ].filter(Boolean);
    l.push('', `📷 En la foto veo: ${partes.join(', ')}. Confírmalo, es solo una sugerencia.`);
  }
  if (b.contradicciones.length) l.push('', `⚠️ Revisa: ${b.contradicciones.join('; ')}`);
  l.push('', '¿Está bien?');
  return l.join('\n');
}

const ESTADO: Record<CalcResult['estado'], string> = {
  alcanza: '✅ *Alcanzaste tu meta.*',
  cerca: '🟡 *Estás cerca de tu meta.*',
  debajo: '🔻 *Quedaste por debajo de tu meta.*',
  no_cubre_gastos: '⛔ *No alcanzó ni para cubrir los gastos.*',
};

export function resultado(r: CalcResult, b: Borrador, tarifaHoraCOP: number): string {
  const C = gastosPropios(b);
  const l: string[] = [];
  l.push(`*${b.producto}* · ${duracion(b.minutos!)} de trabajo`);
  l.push(`Te pagaron ${cop(b.pagoCOP!)} y gastaste ${cop(C)}.`);

  if (r.disponibleCOP < 0) {
    l.push(`No te quedó nada para pagar tu trabajo: perdiste ${cop(-r.disponibleCOP)}.`, '');
  } else {
    l.push(`Te quedaron ${cop(r.disponibleCOP)} para pagar tus horas.`, '');
    l.push(`👉 *Te quedaron ${cop(r.remuneracionHoraCOP)} por hora.*`);
  }
  l.push(`Tu meta es ${cop(tarifaHoraCOP)} por hora: llegaste al ${pct(Math.max(r.cumplimientoPct, 0))}.`);
  l.push(ESTADO[r.estado], '');

  l.push(`Para cumplir tu meta debiste cobrar *${cop(r.baseCOP)}*`);
  l.push(`(gastos ${cop(C)} + ${duracion(b.minutos!)} × ${cop(tarifaHoraCOP)}).`);
  if (r.brechaCOP < 0) l.push(`Te faltaron *${cop(-r.brechaCOP)}*.`);
  else if (r.brechaCOP > 0) l.push(`Cobraste ${cop(r.brechaCOP)} por encima de tu meta. 🎉`);

  if (r.cantidad > 1) {
    l.push('', `Por pieza: ${duracion(r.minutosPorUnidad)} y ${cop(r.pagoPorUnidadCOP)} de pago.`);
  }
  l.push('', 'Lo guardé en *Mis trabajos* 📒');
  return l.join('\n');
}

export const DESPUES_DE_RESULTADO: BotReply = {
  type: 'buttons',
  body: '¿Qué sigue?',
  buttons: [
    { id: 'menu.gane', title: '💰 Registrar otro' },
    { id: 'menu.cotizar', title: '🧾 Cotizar' },
    { id: 'menu.inicio', title: '🏠 Menú' },
  ],
};
