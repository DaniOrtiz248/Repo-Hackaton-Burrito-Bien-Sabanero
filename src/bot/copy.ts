// Textos del bot en español colombiano. Frases cortas, claras y con estados en texto (no solo emojis).
import type { BotReply } from '../types.js';
import type { CalcResult } from '../engine/calc.js';
import type { EvaluacionOferta, Rango } from '../engine/range.js';
import type { Sugerencia } from '../engine/similarity.js';
import { cop, duracion, horas, pct } from '../engine/format.js';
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
      'Antes de empezar: para entender tus audios y fotos uso *Gemini de Google*. En su versión gratuita, Google puede usar lo que le envío para mejorar sus productos. *No guardo tus audios.*',
    buttons: [{ id: 'consent.si', title: '✅ Entendido' }],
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
• *tips* para ver cómo defender tu precio
• *reiniciar* para borrar todo y empezar de cero
• *borrar mis datos* para eliminar todo lo tuyo`;

export const PEDIR_RELATO =
  'Cuéntame por audio 🎤 o por escrito: *qué hiciste, cuánto te demoraste, qué gastaste y cuánto te pagaron*.\n\nEjemplo: «Hice una blusa, me demoré tres días, cuatro horas cada día. Gasté 15 mil en hilos y 25 mil en tela. Me pagaron 100 mil».';

export const PEDIR_CORRECCION =
  '¿Qué cambio? Escríbemelo o dímelo en audio. Por ejemplo: «la tela fue 30 mil», «fueron 10 horas» o «me pagaron 120 mil».';

export const NO_ENTENDI = 'No te entendí bien 🙈';

export const SIN_IA_AUDIO = 'En modo sin IA no puedo escuchar audios ni ver fotos 🙏 ¿Me lo escribes?';

export type Modo = 'gane' | 'cot';

export function botonesConfirmar(body: string, m: Modo = 'gane'): BotReply {
  return {
    type: 'buttons',
    body,
    buttons: [
      { id: `${m}.ok`, title: m === 'cot' ? '✅ Calcular rango' : '✅ Está bien' },
      { id: `${m}.corregir`, title: '✏️ Corregir' },
      { id: `${m}.cancelar`, title: '❌ Cancelar' },
    ],
  };
}

export function resumen(b: Borrador, m: Modo = 'gane'): string {
  const l: string[] = [m === 'cot' ? 'Este es el encargo 👇' : 'Esto entendí 👇', ''];
  l.push(`🧵 *Producto:* ${b.producto}${b.cantidad && b.cantidad > 1 ? ` (${b.cantidad} piezas)` : ''}`);
  l.push(`⏱️ *${m === 'cot' ? 'Tiempo estimado' : 'Tiempo'}:* ${b.minutos ? duracion(b.minutos) : 'falta'}`);
  if (b.gastos.length === 0) l.push('🛒 *Gastos:* ninguno');
  else {
    l.push('🛒 *Gastos:*');
    for (const g of b.gastos) {
      const valor = g.aportadoPorCliente ? 'lo puso el cliente' : g.importeCOP === null ? 'falta' : cop(g.importeCOP);
      l.push(`   • ${g.nombre}: ${valor}`);
    }
    if (b.gastos.some((g) => !g.aportadoPorCliente)) l.push(`   Total tus gastos: ${cop(gastosPropios(b))}`);
  }
  if (m === 'gane') l.push(`💵 *Te pagaron:* ${b.pagoCOP === null ? 'falta' : cop(b.pagoCOP)}`);
  else if (b.ofertaCOP) l.push(`🤝 *El cliente ofrece:* ${cop(b.ofertaCOP)}`);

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
  l.push('', m === 'cot' ? '¿Calculo tu rango de precio?' : '¿Está bien?');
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

// ───────────── Cotizar ─────────────

export const PEDIR_ENCARGO =
  'Cuéntame del encargo por audio 🎤, texto o foto 📷: *qué es, cuántas piezas, qué materiales pones tú y cuánto te cuestan*. Si ya sabes cuántas horas te tomará, dímelo también.\n\nEjemplo: «Me encargaron una blusa, la tela la pone la clienta. Yo pongo hilos por 20 mil. Me demoro unas 11 horas».';

export function preguntaSugerencia(s: Sugerencia, cantidad: number): BotReply {
  const refs = s.referencias
    .map((r) => `   • ${r.producto}${r.ilustrativo ? ' (ejemplo ilustrativo)' : ''} · ${r.fecha}: ${duracion(r.minutosPorUnidad)} por pieza`)
    .join('\n');
  const rango =
    s.minPorUnidad === s.maxPorUnidad
      ? duracion(s.minPorUnidad)
      : `entre ${duracion(s.minPorUnidad)} y ${duracion(s.maxPorUnidad)}`;
  return {
    type: 'buttons',
    body: `En trabajos tuyos parecidos te demoraste ${rango} por pieza:\n${refs}\n\nPara ${cantidad > 1 ? `${cantidad} piezas` : 'este encargo'} serían unas *${duracion(s.minutos)}*. ¿Uso ese tiempo?`,
    buttons: [
      { id: 'cot.usar_sugerido', title: `✅ Usar ${duracion(s.minutos)}` },
      { id: 'cot.otro_tiempo', title: '✏️ Otro tiempo' },
    ],
  };
}

export function rangoTexto(params: {
  producto: string;
  cantidad: number;
  minutos: number;
  gastosCOP: number;
  tarifaHoraCOP: number;
  recargoPct: number;
  margenRegateoPct: number;
  rango: Rango;
}): string {
  const r = params.rango.mostrar;
  return [
    `Tu rango para *${params.producto}*${params.cantidad > 1 ? ` (${params.cantidad} piezas)` : ''} 👇`,
    `⏱️ ${duracion(params.minutos)} · tus gastos ${cop(params.gastosCOP)} · tu meta ${cop(params.tarifaHoraCOP)}/h`,
    '',
    `🔻 *No bajes de:* ${cop(r.pisoCOP)}`,
    '   (cubre tus gastos y tus horas)',
    `✅ *Precio recomendado:* ${cop(r.recomendadoCOP)}${params.recargoPct ? ` (+${params.recargoPct} % de recargo)` : ''}`,
    `🗣️ *Para abrir la conversación:* ${cop(r.abrirCOP)}${params.margenRegateoPct ? ` (+${params.margenRegateoPct} % para regatear)` : ''}`,
    '',
    `Tienes hasta *${cop(r.margenNegociacionCOP)}* para rebajar sin perder.`,
    '_Esto es solo para ti. Al cliente le mando únicamente el precio._',
  ].join('\n');
}

export const BOTONES_COT: BotReply = {
  type: 'buttons',
  body: '¿Qué hacemos?',
  buttons: [
    { id: 'cot.cliente', title: '📤 Para el cliente' },
    { id: 'cot.oferta', title: '🤝 Me ofrecen menos' },
    { id: 'cot.valor', title: '💬 Defender precio' },
  ],
};

export const PEDIR_PLAZO =
  '¿Para cuándo lo puedes entregar? Por ejemplo: «en 8 días» o «el 24 de diciembre». Si todavía no sabes, escribe «a convenir».';

export function mensajeCliente(p: {
  artesana: string;
  producto: string;
  cantidad: number;
  precioCOP: number;
  plazo: string;
  /** Frases de valor (bordado a mano, horas, técnica, materiales). */
  valor: string[];
}): string {
  return [
    `🧵 *Cotización · ${p.artesana}*`,
    '',
    `*${p.producto}*${p.cantidad > 1 ? ` × ${p.cantidad} piezas` : ''}`,
    ...p.valor,
    '',
    `💵 *Valor total:* ${cop(p.precioCOP)}`,
    `📅 *Entrega:* ${p.plazo}`,
    '',
    'Precio válido por 8 días. El anticipo y la forma de pago los acordamos al confirmar.',
    '',
    LEMA,
  ].join('\n');
}

export const INSTRUCCION_REENVIO =
  '☝️ Ese mensaje es para tu cliente: mantenlo presionado y toca *Reenviar*. Si quieres cambiar algo, cópialo y edítalo. Yo no le escribo a nadie por ti.\n\n• ¿Te ofrece menos? Escríbeme cuánto, por ejemplo «100 mil».\n• ¿Ya sabes la fecha de entrega? Escríbela, por ejemplo «en 8 días».\n• ¿Imagen para tu estado? Toca 🖼️ o mándame la foto de la pieza.';

export const PEDIR_OFERTA = '¿Cuánto te ofrece el cliente por todo el encargo? Escríbelo o dímelo en audio.';

export function evaluacion(p: {
  ofertaCOP: number;
  ev: EvaluacionOferta;
  rango: Rango;
  gastosCOP: number;
  minutosEstimados: number;
}): string {
  const { ofertaCOP, ev, rango } = p;
  const porHora = `Con ${cop(ofertaCOP)} te quedarían *${cop(Math.max(ev.remuneracionHoraCOP, 0))} por hora*.`;
  switch (ev.franja) {
    case 'buen_trato':
      return `✅ *Buen trato.* ${cop(ofertaCOP)} cubre tu precio recomendado (${cop(rango.mostrar.recomendadoCOP)}).\n${porHora}`;
    case 'aceptable':
      return `🟡 *Aceptable.* Cubre tu meta, pero está por debajo del recomendado (${cop(rango.mostrar.recomendadoCOP)}).\n${porHora}\nPuedes aceptarlo o pedir un poco más.`;
    case 'no_alcanza_meta':
      return [
        `🔻 *No alcanza tu meta.* Te faltan ${cop(ev.faltanteCOP)} para llegar a lo mínimo (${cop(rango.mostrar.pisoCOP)}).`,
        porHora,
        `Por ese valor puedes trabajar *máximo ${horas(ev.horasMaximas)} horas* (tú calculaste ${duracion(p.minutosEstimados)}).`,
        '',
        'Ideas para ajustar el encargo: menos relleno, menos colores o un diseño más pequeño. O haz una contrapropuesta.',
      ].join('\n');
    case 'no_cubre_gastos':
      return `⛔ *No cubre ni tus gastos* (${cop(p.gastosCOP)}). Con esa oferta perderías plata.\nTe recomiendo no aceptarla así.`;
  }
}

export function contrapropuesta(p: {
  franja: EvaluacionOferta['franja'];
  ofertaCOP: number;
  producto: string;
  contraCOP: number;
  recomendadoCOP: number;
  /** Frase de valor («Es bordado a mano y lleva unas 11 h de trabajo.»). */
  valor: string;
}): string {
  switch (p.franja) {
    case 'buen_trato':
      return `Hola, ¡listo! Quedamos en ${cop(p.ofertaCOP)} por ${p.producto.toLowerCase()}. Te aviso cuando empiece. 🧵`;
    case 'aceptable':
      return `Hola, gracias por la propuesta. ${p.valor} ¿Lo dejamos en ${cop(p.contraCOP)}? Así incluye todos los detalles del diseño. 🧵`;
    case 'no_alcanza_meta':
      return `Hola, gracias por la propuesta. ${p.valor} Por ${cop(p.ofertaCOP)} te puedo hacer un diseño más sencillo (menos relleno o menos colores). Si mantenemos el diseño completo, te lo dejo en ${cop(p.recomendadoCOP)}. 🧵`;
    case 'no_cubre_gastos':
      return `Hola, gracias por escribirme. ${p.valor} Con ${cop(p.ofertaCOP)} no me alcanza ni para los materiales. Para hacerlo como lo quieres, el valor es ${cop(p.recomendadoCOP)}. 🧵`;
  }
}

export const BOTONES_DESPUES_OFERTA: BotReply = {
  type: 'buttons',
  body: 'Mensaje listo para reenviar ☝️ (puedes editarlo). Si te ofrece otra cifra, escríbemela.',
  buttons: [
    { id: 'cot.cliente', title: '📤 Cotización' },
    { id: 'cot.oferta', title: '🤝 Otra oferta' },
    { id: 'menu.inicio', title: '🏠 Menú' },
  ],
};

// ───────────── Propuesta de valor ─────────────

export function tipsTexto(tips: string[]): string {
  return ['*Cómo defender tu precio* 💪', '', ...tips].join('\n\n');
}

export const TIPS_GENERALES = [
  '🪡 *Di que es bordado a mano*, no de máquina, y nombra la técnica (calado, relleno, punto de cruz…).',
  '⏱️ *Habla de tu tiempo:* cuántas horas o días te toma una pieza.',
  '🎨 *Es hecho a pedido:* diseño y colores a gusto del cliente.',
  '📷 *Muestra fotos* de trabajos anteriores o del avance.',
  '🤝 *En vez de rebajar, cambia algo:* diseño más sencillo, menos colores, más días o un anticipo.',
];

export const BOTONES_DESPUES_VALOR: BotReply = {
  type: 'buttons',
  body: '☝️ El segundo mensaje es para tu cliente: mantenlo presionado y toca *Reenviar*, o cópialo y edítalo. Los consejos son solo para ti.',
  buttons: [
    { id: 'cot.oferta', title: '🤝 Me ofrecen menos' },
    { id: 'cot.cliente', title: '📤 Cotización' },
    { id: 'menu.inicio', title: '🏠 Menú' },
  ],
};

// ───────────── Imagen para el estado ─────────────

export const PEDIR_FOTO =
  '📷 Mándame una *foto de la pieza* (o del bordado). Si quieres, escribe en la misma foto lo que la gente debe saber, por ejemplo: «el cuello lo calé a mano».';

export const ARMANDO_IMAGEN = 'Armando tu imagen… 🎨';

export function textoEstado(p: { producto: string; artesana: string; precioCOP: number }): string {
  return `🧵 ${p.producto} · bordado a mano por ${p.artesana}\n💵 ${cop(p.precioCOP)}\nEscríbeme para tu pedido 🌸`;
}

export function elegirNotas(recomendadas: string[]): BotReply {
  return {
    type: 'buttons',
    body: `📝 Para tu imagen te recomiendo estas notas:\n${recomendadas.map((n) => `• ${n}`).join('\n')}\n\n¿Las uso, o me cuentas algo de la pieza para agregarlo? Puedes escribirlo o mandarme un audio 🎤. Yo lo dejo bien escrito.`,
    buttons: [
      { id: 'img.usar', title: '✅ Usar estas' },
      { id: 'img.contar', title: '✍️ Contar algo' },
    ],
  };
}

export const PEDIR_DETALLE =
  'Cuéntame qué quieres que la gente sepa de esta pieza: la técnica, un detalle que te guste, cuánto te demoraste… Escríbelo como te salga o mándame un audio 🎤.';

export function despuesImagen(notas: string[]): BotReply {
  return {
    type: 'buttons',
    body: `☝️ Así quedó, con estas notas:\n${notas.map((n) => `• ${n}`).join('\n')}\n\nGuárdala y súbela a tu *estado*, o reenvíala. Abajo te dejo el texto para copiar. ¿Otra foto? Mándamela.`,
    buttons: [
      { id: 'img.estilo', title: '🎨 Otro diseño' },
      { id: 'img.contar', title: '✍️ Cambiar notas' },
      { id: 'menu.inicio', title: '🏠 Menú' },
    ],
  };
}
