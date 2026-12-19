// Propuesta de valor: argumentos para defender el precio cuando el cliente quiere regatear.
// Determinista: solo usa datos que dio la artesana (producto, horas, materiales, técnica).
// No afirma precios de mercado, calidades que no conoce ni exclusividad.
import { normalizar } from '../bot/entender.js';
import { cop, duracion } from './format.js';

/** Técnicas que se reconocen en el relato o el producto, con una frase sencilla para el cliente. */
const TECNICAS: { clave: RegExp; nombre: string; frase: string }[] = [
  { clave: /\bcalad/, nombre: 'calado', frase: 'el calado se hace a mano, sacando y rematando hilos de la tela' },
  { clave: /\bdeshilad/, nombre: 'deshilado', frase: 'el deshilado se trabaja hilo por hilo, a mano' },
  { clave: /\brellen/, nombre: 'relleno', frase: 'el relleno son puntadas muy juntas que cubren toda la figura' },
  { clave: /punto de cruz/, nombre: 'punto de cruz', frase: 'en punto de cruz cada cruz se hace puntada por puntada' },
  { clave: /punto de sombra/, nombre: 'punto de sombra', frase: 'el punto de sombra se borda por el revés para que se transparente' },
  { clave: /\balforz/, nombre: 'alforzas', frase: 'las alforzas se doblan y cosen una por una' },
  { clave: /\brand(a|as)\b/, nombre: 'randa', frase: 'la randa es un tejido de aguja que toma tiempo y paciencia' },
  { clave: /\b(pedreria|piedras|canutillo|lentejuela)/, nombre: 'aplicaciones', frase: 'las aplicaciones se cosen una por una' },
  { clave: /\b(nombre|iniciales|monograma|letras)\b/, nombre: 'personalizado con nombre o iniciales', frase: 'lleva un detalle personalizado que no tiene ninguna otra pieza' },
];

export function detectarTecnicas(...textos: (string | null | undefined)[]): string[] {
  const n = normalizar(textos.filter(Boolean).join(' '));
  return TECNICAS.filter((t) => t.clave.test(n)).map((t) => t.nombre);
}

export type DatosValor = {
  producto: string;
  cantidad: number;
  minutos: number;
  /** Nombres de los materiales que pone la artesana (sin importes). */
  materiales: string[];
  tecnicas: string[];
  precioCOP: number;
};

const lista = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

/** Consejos privados para la artesana, del más útil al menos. */
export function tipsValor(d: DatosValor): string[] {
  const tips: string[] = [];
  const horas = d.minutos / 60;
  if (horas >= 2)
    tips.push(
      `⏱️ *Habla de tu tiempo.* Son ${duracion(d.minutos)} de trabajo a mano${horas >= 8 ? ` (más de ${Math.floor(horas / 8)} jornada${horas >= 16 ? 's' : ''} de 8 horas)` : ''}. La gente no se imagina cuánto toma.`,
    );
  tips.push(
    d.tecnicas.length
      ? `🪡 *Nombra la técnica:* ${lista(d.tecnicas)}. Explica que es bordado a mano y no de máquina.`
      : '🪡 *Di que es bordado a mano*, no de máquina. Si usas una técnica especial (calado, relleno, punto de cruz…), nómbrala.',
  );
  tips.push('🤝 *En vez de rebajar, cambia algo:* diseño más sencillo, menos colores, más días de entrega o un anticipo para empezar.');
  if (d.cantidad > 1) tips.push(`🧾 *Si el total asusta, habla por pieza:* ${d.cantidad} piezas a ${cop(Math.ceil(d.precioCOP / d.cantidad / 100) * 100)} cada una.`);
  if (d.materiales.length) tips.push(`🧵 *Cuenta qué materiales pones tú:* ${lista(d.materiales.map((m) => m.toLowerCase()))}. Si son de buena calidad, dilo.`);
  tips.push('🎨 *Es hecho a pedido:* el diseño y los colores son a su gusto. Eso no se consigue en un almacén.');
  tips.push('📷 *Muestra fotos* de trabajos anteriores o del avance: ver el detalle convence más que explicarlo.');
  return tips;
}

/** Frases de valor para el cliente (van dentro de la cotización). Sin costos ni tarifa. */
export function lineasValor(d: Omit<DatosValor, 'precioCOP'>): string[] {
  const frases = TECNICAS.filter((t) => d.tecnicas.includes(t.nombre)).map((t) => t.frase);
  const l = [`Bordado a mano, puntada por puntada: unas *${duracion(d.minutos)} de trabajo*.`];
  if (frases.length) l.push(`${frases[0]!.charAt(0).toUpperCase()}${frases[0]!.slice(1)}${frases[1] ? `, y ${frases[1]}` : ''}.`);
  if (d.materiales.length) l.push(`Yo pongo los materiales: ${lista(d.materiales.map((m) => m.toLowerCase()))}.`);
  l.push('Diseño y colores a tu gusto: una pieza hecha especialmente para ti.');
  return l;
}

/** Mensaje de valor suelto para reenviar al cliente (comando «tips» con cotización). */
export function mensajeValorCliente(d: DatosValor): string {
  return [
    `🧵 *Sobre ${d.cantidad > 1 ? `las ${d.cantidad} piezas` : 'tu pedido'}: ${d.producto.toLowerCase()}*`,
    '',
    ...lineasValor(d),
    '',
    `Por eso el valor es *${cop(d.precioCOP)}*. 🌸`,
  ].join('\n');
}

/** Frase corta para sumar a una contrapropuesta. */
export function recordatorioValor(d: Pick<DatosValor, 'minutos' | 'tecnicas'>): string {
  return `Es bordado a mano${d.tecnicas[0] ? ` con ${d.tecnicas[0]}` : ''} y lleva unas ${duracion(d.minutos)} de trabajo.`;
}

/** Notas cortas para la tarjeta del estado (máx. 3). La nota de la artesana, si la hay, va primero. */
export function notasTarjeta(d: Omit<DatosValor, 'precioCOP'>, notaPropia?: string): string[] {
  const notas: string[] = [];
  const propia = notaPropia?.trim().replace(/\s+/g, ' ');
  if (propia) notas.push(propia.charAt(0).toUpperCase() + propia.slice(1));
  const tecnica = TECNICAS.find((t) => d.tecnicas.includes(t.nombre));
  if (tecnica) notas.push(tecnica.frase.charAt(0).toUpperCase() + tecnica.frase.slice(1));
  notas.push(`Unas ${duracion(d.minutos)} de trabajo, puntada por puntada`);
  notas.push('Diseño y colores a tu gusto');
  return notas.slice(0, 3);
}
