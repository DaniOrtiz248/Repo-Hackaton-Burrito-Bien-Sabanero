// Borrador de un trabajo terminado mientras se conversa: qué se sabe, qué falta y cómo se completa.
import type { Extraction } from '../types.js';
import {
  esNada,
  normalizar,
  parseCOP,
  parseDuracion,
  parseEntero,
  parseGastosLista,
} from './entender.js';

export type Categoria = 'material' | 'transporte' | 'otro';

export type GastoBorrador = {
  nombre: string;
  categoria: Categoria;
  /** null = todavía no se sabe cuánto se consumió. */
  importeCOP: number | null;
  aportadoPorCliente: boolean;
};

export type Borrador = {
  producto: string | null;
  cantidad: number | null;
  minutos: number | null;
  gastos: GastoBorrador[];
  /** true cuando la artesana ya dijo qué gastó (aunque sea «nada»). */
  gastosDichos: boolean;
  pagoCOP: number | null;
  /** Solo en cotización: lo que ofrece el cliente, si ya lo dijo. */
  ofertaCOP?: number | null;
  /** Preguntas redactadas por la IA para un campo (p. ej. minutos → «¿cuántas horas cada tarde?»). */
  preguntasIA?: Partial<Record<Campo, string>>;
  contradicciones: string[];
  porConfirmar: string[];
  visual?: Extraction['sugerenciasVisuales'];
  /** Relato original, para completar respuestas como «4 horas cada tarde». */
  relato?: string;
  /** id de WhatsApp de una foto de la pieza que mandó (para la imagen del estado). */
  fotoId?: string;
};

export type Campo = 'producto' | 'cantidad' | 'minutos' | 'gastos' | 'pago' | `gasto:${number}`;
export type Pendiente = { campo: Campo; pregunta: string };

export const borradorVacio = (relato?: string): Borrador => ({
  producto: null,
  cantidad: null,
  minutos: null,
  gastos: [],
  gastosDichos: false,
  pagoCOP: null,
  contradicciones: [],
  porConfirmar: [],
  relato,
});

/** Pago total sin duplicar anticipos: si hay total, manda el total; si no, anticipo + saldo. */
export function pagoDesde(pagos: Extraction['pagos']): number | null {
  const total = pagos.find((p) => p.tipo === 'total');
  if (total) return total.importeCOP;
  if (pagos.length === 0 || pagos.some((p) => p.importeCOP === null)) return null;
  return pagos.reduce((s, p) => s + (p.importeCOP ?? 0), 0);
}

/** Traduce el «campo» libre que devuelve la IA (p. ej. "gastos[1].importeCOP") a nuestro campo. */
export function campoDesdeIA(campo: string): Campo | null {
  const c = campo.toLowerCase();
  const gasto = c.match(/gastos\[(\d+)\]/);
  if (gasto) return `gasto:${Number(gasto[1])}`;
  if (/gasto/.test(c)) return 'gastos';
  if (/minut|tiempo|hora|durac/.test(c)) return 'minutos';
  if (/producto/.test(c)) return 'producto';
  if (/cantidad|eslote|lote/.test(c)) return 'cantidad';
  if (/pago/.test(c)) return 'pago';
  return null;
}

export function desdeExtraccion(e: Extraction, relato?: string): Borrador {
  const preguntasIA: Partial<Record<Campo, string>> = {};
  for (const f of e.faltantes) {
    const campo = campoDesdeIA(f.campo);
    if (campo && f.pregunta.trim()) preguntasIA[campo] = f.pregunta.trim();
  }
  return {
    producto: e.producto?.trim() ? e.producto.trim()[0]!.toUpperCase() + e.producto.trim().slice(1) : null,
    cantidad: e.cantidad,
    minutos: e.minutos && e.minutos > 0 ? e.minutos : null,
    gastos: e.gastos.map((g) => ({
      nombre: g.nombre,
      categoria: g.categoria,
      importeCOP: g.importeCOP,
      aportadoPorCliente: g.aportadoPorCliente,
    })),
    gastosDichos: e.gastos.length > 0,
    pagoCOP: e.modo === 'cotizacion' ? null : pagoDesde(e.pagos),
    ofertaCOP: e.ofertaCOP,
    preguntasIA,
    contradicciones: e.contradicciones,
    porConfirmar: e.porConfirmar,
    visual: e.sugerenciasVisuales,
    relato,
  };
}

/** Une un borrador nuevo (de la IA) con el anterior sin perder lo que ya se sabía. */
export function unir(viejo: Borrador, nuevo: Borrador): Borrador {
  return {
    producto: nuevo.producto ?? viejo.producto,
    cantidad: nuevo.cantidad ?? viejo.cantidad,
    minutos: nuevo.minutos ?? viejo.minutos,
    gastos: nuevo.gastosDichos ? nuevo.gastos : viejo.gastos,
    gastosDichos: nuevo.gastosDichos || viejo.gastosDichos,
    pagoCOP: nuevo.pagoCOP ?? viejo.pagoCOP,
    ofertaCOP: nuevo.ofertaCOP ?? viejo.ofertaCOP ?? null,
    preguntasIA: nuevo.preguntasIA,
    contradicciones: nuevo.contradicciones,
    porConfirmar: nuevo.porConfirmar,
    visual: nuevo.visual ?? viejo.visual,
    relato: viejo.relato,
    fotoId: nuevo.fotoId ?? viejo.fotoId,
  };
}

/** Lo primero que falta, con su pregunta. null = listo para confirmar. El orden lo decide el servidor. */
export function pendiente(b: Borrador): Pendiente | null {
  const p = (campo: Campo, porDefecto: string): Pendiente => ({ campo, pregunta: b.preguntasIA?.[campo] ?? porDefecto });

  if (!b.producto) return p('producto', '¿Qué bordaste? Por ejemplo: una blusa, un mantel, tres servilletas.');
  if (!b.cantidad) return p('cantidad', '¿Cuántas piezas fueron en total?');
  if (!b.minutos)
    return p('minutos', '¿Cuánto te demoraste en total? Si fueron varios días, dime cuántos días y cuántas horas cada día.');
  if (!b.gastosDichos)
    return p('gastos', '¿Qué gastaste para este trabajo? Dímelo así: «hilos 15 mil, tela 25 mil». Si no gastaste nada, escribe «nada».');
  const i = b.gastos.findIndex((g) => !g.aportadoPorCliente && g.importeCOP === null);
  if (i >= 0)
    return p(
      `gasto:${i}`,
      `¿Cuánto te costó lo que usaste de ${b.gastos[i]!.nombre.toLowerCase()}? Si usaste solo una parte, dime cuánto de eso gastaste.`,
    );
  if (b.pagoCOP === null) return p('pago', '¿Cuánto te pagaron en total por este trabajo?');
  return null;
}

/** El borrador en la forma del esquema Extraction, para mandarlo a la IA como contexto. */
export function aExtraccion(b: Borrador, modo: Extraction['modo'] = 'trabajo_terminado'): Extraction {
  return {
    modo,
    producto: b.producto,
    cantidad: b.cantidad,
    esLote: b.cantidad === null ? null : b.cantidad > 1,
    minutos: b.minutos,
    gastos: b.gastos.map((g) => ({
      nombre: g.nombre,
      categoria: g.categoria,
      importeCOP: g.importeCOP,
      consumido: null,
      aportadoPorCliente: g.aportadoPorCliente,
    })),
    pagos: b.pagoCOP === null || modo === 'cotizacion' ? [] : [{ tipo: 'total', importeCOP: b.pagoCOP }],
    ofertaCOP: b.ofertaCOP ?? null,
    sugerenciasVisuales: b.visual ?? null,
    faltantes: [],
    contradicciones: b.contradicciones,
    porConfirmar: b.porConfirmar,
  };
}

/** C: solo lo que puso la artesana (lo del cliente no cuenta). */
export function gastosPropios(b: Borrador): number {
  return b.gastos.filter((g) => !g.aportadoPorCliente).reduce((s, g) => s + (g.importeCOP ?? 0), 0);
}

const CUE_POR_JORNADA = /\bcada\b|\bpor (dia|tarde|noche|manana)\b|\bdiari|\bal dia\b/;

/** Intenta responder la pregunta pendiente sin IA. null = no se entendió. */
export function responderLocal(b: Borrador, campo: Campo, texto: string): Borrador | null {
  const t = texto.trim();
  if (!t) return null;

  switch (campo) {
    case 'producto':
      return { ...b, producto: (t[0]!.toUpperCase() + t.slice(1)).slice(0, 60) };
    case 'cantidad': {
      const n = parseEntero(t);
      return n ? { ...b, cantidad: n } : null;
    }
    case 'minutos': {
      const n = normalizar(t);
      let min: number | null = null;
      if (CUE_POR_JORNADA.test(n) && b.relato) min = parseDuracion(`${b.relato} ${t}`);
      min ??= parseDuracion(t);
      if (min === null && /^\d+([.,]\d+)?$/.test(n)) min = Math.round(Number(n.replace(',', '.')) * 60); // «12» = horas
      return min ? { ...b, minutos: min } : null;
    }
    case 'gastos': {
      if (esNada(t)) return { ...b, gastos: [], gastosDichos: true };
      const gastos = parseGastosLista(t);
      return gastos.length ? { ...b, gastos: gastos.map((g) => ({ ...g, aportadoPorCliente: false })), gastosDichos: true } : null;
    }
    case 'pago': {
      const v = parseCOP(t);
      return v !== null ? { ...b, pagoCOP: v } : null;
    }
    default: {
      const i = Number(campo.split(':')[1]);
      const v = esNada(t) ? 0 : parseCOP(t);
      if (v === null || !b.gastos[i]) return null;
      const gastos = b.gastos.map((g, j) => (j === i ? { ...g, importeCOP: v } : g));
      return { ...b, gastos };
    }
  }
}

/** Corrección libre sin IA: «la tela fue 30 mil», «fueron 10 horas», «me pagaron 120 mil». */
export function corregirLocal(b: Borrador, texto: string): Borrador | null {
  const n = normalizar(texto);
  const monto = parseCOP(texto);

  if (/\b(pag|cobr|dieron|recibi)/.test(n) && monto !== null) return { ...b, pagoCOP: monto };

  if (/\b(pieza|piezas|unidad|unidades|cantidad)\b/.test(n)) {
    const c = parseEntero(texto);
    if (c) return { ...b, cantidad: c };
  }

  const min = parseDuracion(texto);
  if (min) return { ...b, minutos: min };

  const nuevos = parseGastosLista(texto);
  if (nuevos.length) {
    const gastos = [...b.gastos];
    for (const g of nuevos) {
      const clave = normalizar(g.nombre);
      const i = gastos.findIndex((x) => normalizar(x.nombre).includes(clave) || clave.includes(normalizar(x.nombre)));
      if (i >= 0) gastos[i] = { ...gastos[i]!, importeCOP: g.importeCOP };
      else gastos.push({ ...g, aportadoPorCliente: false });
    }
    return { ...b, gastos, gastosDichos: true };
  }
  return null;
}

/** Lectura básica de un relato completo sin IA (respaldo si Gemini falla). */
export function relatoLocal(texto: string): Borrador {
  const b = borradorVacio(texto);
  b.minutos = parseDuracion(texto);
  const n = normalizar(texto);

  const oferta = n.match(/\b(me ofrecen|ofrecen|me ofrece|ofrece|ofrecio|me pagarian|pagaria)\b(.*)$/);
  if (oferta) b.ofertaCOP = parseCOP(oferta[2]!);

  const pago = n.match(/\b(me pagaron|pagaron|me dieron|cobre|recibi)\b(.*)$/);
  if (pago) b.pagoCOP = parseCOP(pago[2]!);

  const gasto = n.match(/\b(gaste|compre)\b(.*?)(\b(me pagaron|pagaron|me dieron|cobre|recibi)\b|$)/);
  if (gasto) {
    const lista = parseGastosLista(gasto[2]!);
    if (lista.length) {
      b.gastos = lista.map((g) => ({ ...g, aportadoPorCliente: false }));
      b.gastosDichos = true;
    }
  }
  return b;
}

/** Qué falta para cotizar un encargo nuevo. No pide pago: todavía no hay. */
export function pendienteCot(b: Borrador): Pendiente | null {
  const p = (campo: Campo, porDefecto: string): Pendiente => ({ campo, pregunta: b.preguntasIA?.[campo] ?? porDefecto });

  if (!b.producto) return p('producto', '¿Qué te encargaron? Por ejemplo: una blusa bordada, un mantel, 3 servilletas.');
  if (!b.cantidad) return p('cantidad', '¿Cuántas piezas son?');
  if (!b.gastosDichos)
    return p(
      'gastos',
      '¿Qué materiales o gastos pones tú y cuánto te cuestan? Dímelo así: «hilos 20 mil, transporte 5 mil». Si el cliente pone todo, escribe «nada».',
    );
  const i = b.gastos.findIndex((g) => !g.aportadoPorCliente && g.importeCOP === null);
  if (i >= 0) return p(`gasto:${i}`, `¿Cuánto te cuesta lo que vas a usar de ${b.gastos[i]!.nombre.toLowerCase()}?`);
  if (!b.minutos) return p('minutos', '¿Cuántas horas crees que te vas a demorar en total?');
  return null;
}
