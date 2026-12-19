// Lectores locales (sin IA) para respuestas cortas en español colombiano:
// pesos («15 lucas», «quince mil», «$15.000»), duraciones («3 días de 4 horas») y listas de gastos.
// Sirven para responder preguntas puntuales sin gastar cuota de IA y para el modo sin IA.

export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const UNIDADES: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600,
  seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800,
  novecientos: 900, novecientas: 900,
};

/** Convierte secuencias de números escritos en palabras a dígitos: «veinticinco mil» → «25000». */
export function palabrasANumeros(texto: string): string {
  const tokens = normalizar(texto).split(' ');
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i]!;
    // Una secuencia empieza solo con una palabra-número; «mil» suelto (p. ej. «15 mil») se deja para RE_MONTO.
    if (!(t in UNIDADES)) {
      out.push(t);
      i++;
      continue;
    }
    let total = 0;
    let actual = 0;
    let j = i;
    let consumio = false;
    while (j < tokens.length) {
      const w = tokens[j]!;
      if (w in UNIDADES) {
        actual += UNIDADES[w]!;
      } else if (w === 'mil') {
        total += (actual || 1) * 1000;
        actual = 0;
      } else if (w === 'millon' || w === 'millones') {
        total = (total + (actual || 1)) * 1_000_000;
        actual = 0;
      } else if (w === 'y' && j + 1 < tokens.length && tokens[j + 1]! in UNIDADES && consumio) {
        // «treinta y cinco»
      } else {
        break;
      }
      consumio = true;
      j++;
    }
    out.push(String(total + actual));
    i = j;
  }
  return out.join(' ');
}

const MULTIPLICADOR: Record<string, number> = {
  mil: 1000, k: 1000, luca: 1000, lucas: 1000, millon: 1_000_000, millones: 1_000_000, palo: 1_000_000, palos: 1_000_000,
};

function aNumero(cifra: string): number {
  // «15.000» o «1.500.000» → miles; «1,5» o «1.5» → decimal.
  if (/^\d{1,3}([.,]\d{3})+$/.test(cifra)) return Number(cifra.replace(/[.,]/g, ''));
  return Number(cifra.replace(',', '.'));
}

const RE_MONTO = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(mil|k|lucas?|millon(?:es)?|palos?)?\b/g;

/** Todos los montos en COP que aparecen en el texto, en orden. */
export function montosCOP(texto: string): number[] {
  const t = palabrasANumeros(texto.replace(/\$/g, ' '));
  const out: number[] = [];
  for (const m of t.matchAll(RE_MONTO)) {
    const valor = aNumero(m[1]!) * (m[2] ? MULTIPLICADOR[m[2]]! : 1);
    if (Number.isFinite(valor)) out.push(Math.round(valor));
  }
  return out;
}

/** Primer monto en COP del texto, o null. «15 lucas» → 15000. */
export function parseCOP(texto: string): number | null {
  return montosCOP(texto)[0] ?? null;
}

/** «nada», «no», «ninguno», «cero»… */
export function esNada(texto: string): boolean {
  return /^(nada|ninguno|ninguna|no|cero|0|no gaste( nada)?|no tuve gastos|sin gastos|nada mas)\b/.test(normalizar(texto));
}

export function esSi(texto: string): boolean {
  return /^(si|sip|claro|listo|dale|ok|okey|de una|correcto|esta bien|eso es|asi es)\b/.test(normalizar(texto));
}

/** Entero positivo («3», «tres»), o null. */
export function parseEntero(texto: string): number | null {
  const m = palabrasANumeros(texto).match(/\b(\d+)\b/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

const RE_JORNADAS = /(\d+(?:[.,]\d+)?)\s*(dias?|tardes?|noches?|mananas?|jornadas?)\b/;
const RE_HORAS = /(\d+(?:[.,]\d+)?)\s*(horas?|hrs?|h)\b/;
const RE_MINUTOS = /(\d+)\s*(minutos?|mins?|min)\b/;

/**
 * Duración total en minutos, o null si no se puede saber.
 * «3 días, 4 horas cada día» → 720 · «hora y media» → 90 · «tres tardes» → null (falta cuánto cada tarde).
 */
export function parseDuracion(texto: string): number | null {
  let t = normalizar(texto)
    .replace(/\bmedia hora\b/g, '30 minutos')
    .replace(/\b(una?|\d+)\s*horas?\s*y\s*media\b/g, (_, n: string) => `${n === 'un' || n === 'una' ? 1 : n},5 horas`)
    .replace(/\bhora y media\b/g, '1,5 horas')
    .replace(/\b(\d+)\s*h\s*(\d{1,2})\b/g, '$1 horas $2 minutos');
  t = palabrasANumeros(t);

  const jornadas = t.match(RE_JORNADAS);
  const horas = t.match(RE_HORAS);
  const minutos = t.match(RE_MINUTOS);
  const n = (m: RegExpMatchArray | null) => (m ? Number(m[1]!.replace(',', '.')) : 0);

  let total: number;
  if (jornadas && horas) total = n(jornadas) * n(horas) * 60;
  else if (jornadas) return null;
  else if (horas || minutos) total = n(horas) * 60 + n(minutos);
  else return null;

  return total > 0 ? Math.round(total) : null;
}

const CATEGORIAS: [RegExp, 'transporte' | 'material'][] = [
  [/transport|bus|buseta|taxi|pasaje|moto|envio|domicilio|mototaxi/, 'transporte'],
  [/hilo|tela|aguja|bastidor|lentejuela|chaquira|mostacilla|cinta|boton|encaje|entretela|material|lino|algodon|dacron|seda/, 'material'],
];

export function categoriaGasto(nombre: string): 'material' | 'transporte' | 'otro' {
  const n = normalizar(nombre);
  for (const [re, cat] of CATEGORIAS) if (re.test(n)) return cat;
  return 'otro';
}

const RELLENO = /\b(en|de|del|el|la|los|las|por|gaste|gasté|pague|pagué|compre|compré|para|un|una|unos|unas|pesos|lo|que|me|costo|costaron|valio|valieron)\b/g;

/** «15 mil en hilos, 25 mil en tela y 5 mil de transporte» → lista de gastos. */
export function parseGastosLista(texto: string): { nombre: string; categoria: 'material' | 'transporte' | 'otro'; importeCOP: number }[] {
  const piezas = palabrasANumeros(texto.replace(/\$/g, ' '))
    .split(/,|;|\n|\by\b(?=[^,;]*\d)/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: { nombre: string; categoria: 'material' | 'transporte' | 'otro'; importeCOP: number }[] = [];
  for (const p of piezas) {
    const importe = parseCOP(p);
    if (importe === null) continue;
    const nombre = p
      .replace(RE_MONTO, ' ')
      .replace(RELLENO, ' ')
      .replace(/[^a-zñ ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const limpio = nombre ? nombre[0]!.toUpperCase() + nombre.slice(1) : 'Gasto';
    out.push({ nombre: limpio, categoria: categoriaGasto(limpio), importeCOP: importe });
  }
  return out;
}
