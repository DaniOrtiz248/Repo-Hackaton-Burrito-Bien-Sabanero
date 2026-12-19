import sharp from 'sharp';
import type { Redactor } from '../src/ai/redactor.js';
import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBot } from '../src/bot/bot.js';
import { openDb, type DB } from '../src/db/sqlite.js';
import { createRepo } from '../src/db/repo.js';
import { ExtractorError, type ExtractInput, type Extractor } from '../src/ai/extractor.js';
import type { BotReply, Extraction, InboundMessage } from '../src/types.js';

const NUM = '570000000001'; // ficticio

const CASO_A_TEXTO =
  'Hice una blusa. Me demoré tres días, cuatro horas cada día. Gasté quince mil en hilos, veinticinco mil en tela y cinco mil en transporte. Me pagaron cien mil por todo';

const extraccion = (e: Partial<Extraction>): Extraction => ({
  modo: 'trabajo_terminado',
  producto: null,
  cantidad: null,
  esLote: null,
  minutos: null,
  gastos: [],
  pagos: [],
  ofertaCOP: null,
  sugerenciasVisuales: null,
  faltantes: [],
  contradicciones: [],
  porConfirmar: [],
  ...e,
});

const CASO_A = extraccion({
  producto: 'Blusa',
  cantidad: 1,
  esLote: false,
  minutos: 720,
  gastos: [
    { nombre: 'Hilos', categoria: 'material', importeCOP: 15_000, consumido: 'total', aportadoPorCliente: false },
    { nombre: 'Tela', categoria: 'material', importeCOP: 25_000, consumido: 'total', aportadoPorCliente: false },
    { nombre: 'Transporte', categoria: 'transporte', importeCOP: 5_000, consumido: null, aportadoPorCliente: false },
  ],
  pagos: [{ tipo: 'total', importeCOP: 100_000 }],
});

/** IA simulada: devuelve las extracciones en orden y registra lo que recibió. */
function iaFalsa(...respuestas: (Extraction | Error)[]): Extractor & { llamadas: ExtractInput[] } {
  const llamadas: ExtractInput[] = [];
  return {
    llamadas,
    async extract(input) {
      llamadas.push(input);
      const r = respuestas.shift();
      if (!r) throw new ExtractorError('formato', 'sin más respuestas simuladas');
      if (r instanceof Error) throw r;
      return r;
    },
  };
}

/** Foto ficticia (un cuadro de color) para probar la tarjeta. */
const FOTO_FALSA = sharp({ create: { width: 600, height: 800, channels: 3, background: '#d9c3a5' } }).jpeg().toBuffer();

function conversacion(opts: { extractor?: Extractor | null; db?: DB; redactor?: Redactor | null } = {}) {
  const db = opts.db ?? openDb(':memory:');
  const repo = createRepo(db);
  const avisos: BotReply[] = [];
  const bot = createBot({
    repo,
    extractor: opts.extractor ?? null,
    redactor: opts.redactor ?? null,
    descargarMedia: async (id: string) =>
      id.startsWith('FOTO')
        ? { data: await FOTO_FALSA, mimeType: 'image/jpeg' }
        : { data: Buffer.from('audio-falso'), mimeType: 'audio/ogg; codecs=opus' },
  });
  let n = 0;
  const enviar = async (m: Omit<InboundMessage, 'id' | 'from'>) => {
    const r = await bot.handle({ id: `wamid.${++n}`, from: NUM, profileName: 'Ligia', ...m }, async (a) => avisos.push(a));
    return { replies: r, todo: r.map(cuerpo).join('\n---\n') };
  };
  return {
    db,
    repo,
    avisos,
    di: (text: string) => enviar({ kind: 'text', text }),
    toca: (replyId: string) => enviar({ kind: 'button', replyId }),
    audio: () => enviar({ kind: 'audio', media: { id: 'MEDIA', mimeType: 'audio/ogg; codecs=opus' } }),
    foto: (caption?: string, id = 'FOTO1') => enviar({ kind: 'image', text: caption, media: { id, mimeType: 'image/jpeg' } }),
    /** Onboarding completo con tarifa $10.000/h y recargo 10 %. */
    async registrarse(ia: boolean) {
      await this.di('hola');
      void ia; // sin extractor = sin IA
      await this.toca('consent.si');
      await this.di('sí');
      await this.di('10 lucas');
      return this.toca('recargo.10');
    },
  };
}

function cuerpo(r: BotReply): string {
  if (r.type === 'text') return r.body;
  if (r.type === 'image') return `[imagen ${r.mimeType}] ${r.caption ?? ''}`;
  if (r.type === 'buttons') return `${r.body} [${r.buttons.map((b) => b.id).join(' | ')}]`;
  return `${r.body} {${r.rows.map((x) => `${x.id}:${x.title}:${x.description}`).join(' | ')}}`;
}

function esperarResultadoCasoA(todo: string) {
  expect(todo).toContain('Te quedaron $55.000 para pagar tus horas');
  expect(todo).toContain('$4.583 por hora');
  expect(todo).toContain('45,8 %');
  expect(todo).toContain('Quedaste por debajo de tu meta');
  expect(todo).toContain('*$165.000*');
  expect(todo).toContain('(gastos $45.000 + 12 h × $10.000)');
  expect(todo).toContain('Te faltaron *$65.000*');
}

describe('onboarding', () => {
  it('pide consentimiento, nombre, tarifa y recargo; luego muestra el menú', async () => {
    const c = conversacion();
    const hola = await c.di('hola');
    expect(hola.todo).toContain('Puntada Justa');
    expect(hola.todo).toContain('Gemini');
    expect(hola.todo).toContain('No guardo tus audios');
    expect(hola.todo).toContain('consent.si');
    expect(hola.todo).not.toContain('Sin IA');

    expect((await c.toca('consent.si')).todo).toContain('¿Te llamo *Ligia*?');
    expect((await c.di('sí')).todo).toContain('por *cada hora*');
    expect((await c.di('no sé')).todo).toContain('No te entendí');
    expect((await c.di('10 lucas')).todo).toContain('$10.000 por hora');
    const fin = await c.toca('recargo.10');
    expect(fin.todo).toContain('menu.gane');
    expect(fin.todo).toContain('15 % de margen');

    expect(c.repo.getUser(NUM)).toMatchObject({ nombre: 'Ligia', tarifaHoraCOP: 10_000, recargoPct: 10, consentAI: true });
  });

  it('«10» a secas se entiende como $10.000', async () => {
    const c = conversacion();
    await c.di('hola');
    await c.toca('consent.si');
    await c.di('Ligia');
    expect((await c.di('10')).todo).toContain('$10.000 por hora');
  });
});

describe('¿Cuánto gané? — caso A', () => {
  it('con IA: relato → resumen con cada gasto → confirmar → resultado exacto y guardado', async () => {
    const ia = iaFalsa(CASO_A);
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);

    expect((await c.toca('menu.gane')).todo).toContain('por audio');
    const resumen = await c.di(CASO_A_TEXTO);
    expect(c.avisos.map(cuerpo)).toContain('Estoy revisando… ⏳');
    expect(resumen.todo).toContain('Hilos: $15.000');
    expect(resumen.todo).toContain('Tela: $25.000');
    expect(resumen.todo).toContain('Transporte: $5.000');
    expect(resumen.todo).toContain('Total tus gastos: $45.000');
    expect(resumen.todo).toContain('Te pagaron:* $100.000');
    expect(resumen.todo).toContain('gane.ok');

    const res = await c.toca('gane.ok');
    esperarResultadoCasoA(res.todo);
    expect(c.repo.listJobs(NUM)).toHaveLength(1);
    expect(c.repo.listJobs(NUM)[0]).toMatchObject({ producto: 'Blusa', minutos: 720, pagoCOP: 100_000, gastosCOP: 45_000 });
  });

  it('con IA por nota de voz desde el menú', async () => {
    const ia = iaFalsa(CASO_A);
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    const r = await c.audio();
    expect(c.avisos.map(cuerpo)).toContain('Escuchando tu audio… 🎧');
    expect(ia.llamadas[0]?.media?.mimeType).toBe('audio/ogg; codecs=opus');
    expect(r.todo).toContain('gane.ok');
    esperarResultadoCasoA((await c.toca('gane.ok')).todo);
  });

  it('sin IA: el relato escrito se lee localmente y solo pregunta lo que falta', async () => {
    const c = conversacion();
    await c.registrarse(false);
    const r1 = await c.di(CASO_A_TEXTO);
    expect(r1.todo).toContain('¿Qué bordaste?');
    expect((await c.di('Una blusa')).todo).toContain('¿Cuántas piezas');
    const r3 = await c.di('1');
    expect(r3.todo).toContain('Hilos: $15.000');
    expect(r3.todo).toContain('Transporte: $5.000');
    esperarResultadoCasoA((await c.toca('gane.ok')).todo);
  });

  it('sin IA: paso a paso desde cero', async () => {
    const c = conversacion();
    await c.registrarse(false);
    expect((await c.toca('menu.gane')).todo).toContain('¿Qué bordaste?');
    await c.di('blusa');
    await c.di('una');
    expect((await c.di('no me acuerdo')).todo).toContain('No te entendí');
    expect((await c.di('tres días, cuatro horas cada día')).todo).toContain('¿Qué gastaste');
    expect((await c.di('hilos 15 mil, tela 25 mil, transporte 5 mil')).todo).toContain('¿Cuánto te pagaron');
    expect((await c.di('cien mil')).todo).toContain('gane.ok');
    esperarResultadoCasoA((await c.toca('gane.ok')).todo);
  });

  it('sin IA, un audio pide escribir', async () => {
    const c = conversacion();
    await c.registrarse(false);
    expect((await c.audio()).todo).toContain('no puedo escuchar audios');
  });
});

describe('casos borde', () => {
  it('«tres tardes» sin duración: pregunta y combina «4 horas cada tarde» = 12 h', async () => {
    const ia = iaFalsa(
      extraccion({
        ...CASO_A,
        minutos: null,
        faltantes: [{ campo: 'minutos', pregunta: '¿Cuántas horas trabajaste cada tarde?' }],
      }),
    );
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    await c.toca('menu.gane');
    const r = await c.di('Hice una blusa en tres tardes. Gasté 15 mil en hilos, 25 en tela y 5 de transporte. Me pagaron cien mil');
    expect(r.todo).toContain('¿Cuántas horas trabajaste cada tarde?');
    const r2 = await c.di('4 horas cada tarde');
    expect(r2.todo).toContain('Tiempo:* 12 h');
    expect(ia.llamadas).toHaveLength(1); // la respuesta se entendió sin gastar IA
  });

  it('respuesta por audio a una pregunta: la IA recibe etapa, campo pendiente, pregunta y borrador', async () => {
    const sinMinutos = extraccion({
      ...CASO_A,
      minutos: null,
      faltantes: [{ campo: 'minutos', pregunta: '¿Cuántas horas trabajaste cada tarde?' }],
    });
    const ia = iaFalsa(sinMinutos, { ...CASO_A });
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    await c.toca('menu.gane');
    await c.di('Hice una blusa en tres tardes');
    const r = await c.audio();
    expect(ia.llamadas[1]).toMatchObject({
      modo: 'trabajo_terminado',
      etapa: 'captura',
      campoPendiente: 'minutos',
      preguntaAnterior: '¿Cuántas horas trabajaste cada tarde?',
      borrador: { producto: 'Blusa', minutos: null, pagos: [{ tipo: 'total', importeCOP: 100_000 }] },
    });
    expect(r.todo).toContain('Tiempo:* 12 h');
  });

  it('la pregunta redactada por la IA se usa para cualquier campo', async () => {
    const { campoDesdeIA } = await import('../src/bot/borrador.js');
    expect(campoDesdeIA('gastos[1].importeCOP')).toBe('gasto:1');
    expect(campoDesdeIA('pagos')).toBe('pago');
    expect(campoDesdeIA('minutos')).toBe('minutos');
    const ia = iaFalsa(
      extraccion({ ...CASO_A, pagos: [], faltantes: [{ campo: 'pagos', pregunta: '¿Cuánto te pagaron por la blusa?' }] }),
    );
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    await c.toca('menu.gane');
    expect((await c.di('relato')).todo).toContain('¿Cuánto te pagaron por la blusa?');
  });

  it('gasto sin importe (media compra): pregunta cuánto se consumió, no asume cero', async () => {
    const ia = iaFalsa(
      extraccion({
        ...CASO_A,
        gastos: [{ nombre: 'Tela', categoria: 'material', importeCOP: null, consumido: 'parcial', aportadoPorCliente: false }],
      }),
    );
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    await c.toca('menu.gane');
    expect((await c.di('relato')).todo).toContain('lo que usaste de tela');
    expect((await c.di('10 mil')).todo).toContain('Tela: $10.000');
  });

  it('tela aportada por el cliente no cuenta como gasto propio', async () => {
    const ia = iaFalsa(
      extraccion({
        ...CASO_A,
        gastos: [
          { nombre: 'Tela', categoria: 'material', importeCOP: null, consumido: null, aportadoPorCliente: true },
          { nombre: 'Hilos', categoria: 'material', importeCOP: 20_000, consumido: 'total', aportadoPorCliente: false },
        ],
      }),
    );
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    await c.toca('menu.gane');
    const r = await c.di('relato');
    expect(r.todo).toContain('Tela: lo puso el cliente');
    expect(r.todo).toContain('Total tus gastos: $20.000');
  });

  it('anticipo + saldo sin total se suman una sola vez; con total manda el total', async () => {
    const { pagoDesde } = await import('../src/bot/borrador.js');
    expect(pagoDesde([{ tipo: 'anticipo', importeCOP: 30_000 }, { tipo: 'saldo', importeCOP: 70_000 }])).toBe(100_000);
    expect(pagoDesde([{ tipo: 'total', importeCOP: 100_000 }, { tipo: 'anticipo', importeCOP: 30_000 }])).toBe(100_000);
    expect(pagoDesde([{ tipo: 'anticipo', importeCOP: 30_000 }, { tipo: 'saldo', importeCOP: null }])).toBeNull();
  });

  it('corrección en el resumen: «la tela fue 30 mil»', async () => {
    const c = conversacion({ extractor: iaFalsa(CASO_A) });
    await c.registrarse(true);
    await c.toca('menu.gane');
    await c.di(CASO_A_TEXTO);
    await c.toca('gane.corregir');
    const r = await c.di('la tela fue 30 mil');
    expect(r.todo).toContain('Tela: $30.000');
    expect(r.todo).toContain('Total tus gastos: $50.000');
  });

  it('pérdida: pago menor que gastos', async () => {
    const c = conversacion({
      extractor: iaFalsa(extraccion({ ...CASO_A, pagos: [{ tipo: 'total', importeCOP: 30_000 }] })),
    });
    await c.registrarse(true);
    await c.toca('menu.gane');
    await c.di('relato');
    const r = await c.toca('gane.ok');
    expect(r.todo).toContain('perdiste $15.000');
    expect(r.todo).toContain('No alcanzó ni para cubrir los gastos');
  });

  it('IA sin cuota: avisa y sigue paso a paso con lo que entendió localmente (no se pierde el relato)', async () => {
    const c = conversacion({ extractor: iaFalsa(new ExtractorError('cuota', '429')) });
    await c.registrarse(true);
    await c.toca('menu.gane');
    const r = await c.di(CASO_A_TEXTO);
    expect(r.todo).toContain('mucha demanda');
    expect(r.todo).toContain('¿Qué bordaste?');
    await c.di('blusa');
    const r2 = await c.di('1');
    expect(r2.todo).toContain('Hilos: $15.000');
    expect(r2.todo).toContain('Te pagaron:* $100.000');
  });

  it('audio con IA caída: pide escribirlo y sigue esperando el relato', async () => {
    const c = conversacion({ extractor: iaFalsa(new ExtractorError('red', 'sin red')) });
    await c.registrarse(true);
    await c.toca('menu.gane');
    expect((await c.audio()).todo).toContain('no pude escuchar el audio');
    expect(c.repo.getSession(NUM)?.state).toBe('gane.relato');
  });
});

describe('persistencia, historial y comandos', () => {
  it('la conversación y el historial sobreviven a un reinicio del servidor', async () => {
    const ruta = join(mkdtempSync(join(tmpdir(), 'puntada-')), 'test.db');
    const c1 = conversacion({ db: openDb(ruta) });
    await c1.registrarse(false);
    await c1.di(CASO_A_TEXTO);
    c1.db.close();

    const c2 = conversacion({ db: openDb(ruta) }); // «reinicio»
    expect((await c2.di('Blusa')).todo).toContain('¿Cuántas piezas');
    await c2.di('1');
    await c2.toca('gane.ok');
    c2.db.close();

    const c3 = conversacion({ db: openDb(ruta) });
    const lista = await c3.toca('menu.trabajos');
    expect(lista.todo).toContain('Blusa');
    expect(lista.todo).toContain('$4.583/h');
  });

  it('historial vacío y detalle de un trabajo', async () => {
    const c = conversacion({ extractor: iaFalsa(CASO_A) });
    await c.registrarse(true);
    expect((await c.toca('menu.trabajos')).todo).toContain('Todavía no tienes trabajos');
    await c.toca('menu.gane');
    await c.di(CASO_A_TEXTO);
    await c.toca('gane.ok');
    const id = c.repo.listJobs(NUM)[0]!.id;
    const det = await c.toca(`job.${id}`);
    expect(det.todo).toContain('Hilos: $15.000');
    expect(det.todo).toContain('$4.583 por hora');
  });

  it('cancelar, menú, ayuda y mi tarifa', async () => {
    const c = conversacion({ extractor: iaFalsa(CASO_A) });
    await c.registrarse(true);
    await c.toca('menu.gane');
    expect((await c.di('cancelar')).todo).toContain('menu.gane');
    expect(c.repo.getSession(NUM)?.state).toBe('menu');
    expect((await c.di('ayuda')).todo).toContain('borrar mis datos');
    await c.di('mi tarifa');
    expect((await c.di('12 mil')).todo).toContain('$12.000 por hora');
    expect(c.repo.getUser(NUM)?.tarifaHoraCOP).toBe(12_000);
  });

  it('borrar mis datos pide confirmación y borra todo', async () => {
    const c = conversacion({ extractor: iaFalsa(CASO_A) });
    await c.registrarse(true);
    await c.toca('menu.gane');
    await c.di(CASO_A_TEXTO);
    await c.toca('gane.ok');
    expect((await c.di('borrar mis datos')).todo).toContain('No se puede deshacer');
    await c.toca('borrar.si');
    expect(c.repo.getUser(NUM)).toBeNull();
    expect(c.repo.listJobs(NUM)).toHaveLength(0);
    expect((await c.di('hola')).todo).toContain('consent.si');
  });

  it('«reiniciar» borra todo sin preguntar y vuelve a la bienvenida, incluso a mitad del registro', async () => {
    const c = conversacion({ extractor: iaFalsa(CASO_A) });
    await c.registrarse(true);
    await c.di('cargar ejemplos');
    const r = await c.di('Reiniciar');
    expect(r.todo).toContain('Soy *Puntada Justa*');
    expect(c.repo.listJobs(NUM)).toHaveLength(0);
    expect(c.repo.getSession(NUM)?.state).toBe('onb.consent');
    await c.toca('consent.si');
    expect((await c.di('reiniciar')).todo).toContain('consent.si');
  });
});

// ───────────── Cotizar ─────────────

const CASO_B = extraccion({
  modo: 'cotizacion',
  producto: 'Blusa',
  cantidad: 1,
  esLote: false,
  minutos: 660,
  gastos: [
    { nombre: 'Tela', categoria: 'material', importeCOP: null, consumido: null, aportadoPorCliente: true },
    { nombre: 'Hilos', categoria: 'material', importeCOP: 20_000, consumido: 'total', aportadoPorCliente: false },
  ],
});

async function cotizarCasoB(oferta?: number) {
  const ia = iaFalsa(oferta ? { ...CASO_B, ofertaCOP: oferta } : CASO_B);
  const c = conversacion({ extractor: ia });
  await c.registrarse(true); // tarifa $10.000/h, recargo 10 %, margen 15 % por defecto
  await c.toca('menu.cotizar');
  const resumen = await c.di('Me encargaron una blusa, la tela la pone la clienta, yo pongo hilos por 20 mil, unas 11 horas');
  return { c, ia, resumen };
}

describe('Cotizar — caso B', () => {
  it('un solo toque en «Calcular rango»: rango y consejos para ella + cotización lista para reenviar', async () => {
    const { c, ia, resumen } = await cotizarCasoB();
    expect(ia.llamadas[0]).toMatchObject({ modo: 'cotizacion', etapa: 'captura' });
    expect(resumen.todo).toContain('Tela: lo puso el cliente');
    expect(resumen.todo).toContain('Tiempo estimado:* 11 h');
    expect(resumen.todo).not.toContain('Te pagaron');
    expect(resumen.todo).toContain('cot.ok');

    const r = await c.toca('cot.ok');
    const [privado, cliente] = r.replies.map((x) => (x.type === 'text' ? x.body : ''));
    expect(privado).toContain('*No bajes de:* $130.000');
    expect(privado).toContain('*Precio recomendado:* $143.000 (+10 % de recargo)');
    expect(privado).toContain('*Para abrir la conversación:* $165.000 (+15 % para regatear)');
    expect(privado).toContain('Tienes hasta *$35.000* para rebajar sin perder');
    expect(privado).toContain('Cómo defender tu precio');
    expect(privado).toContain('11 h de trabajo a mano');
    expect(privado).toContain('En vez de rebajar');

    expect(cliente).toContain('Cotización · Ligia');
    expect(cliente).toContain('Bordado a mano, puntada por puntada: unas *11 h de trabajo*');
    expect(cliente).toContain('Yo pongo los materiales: hilos');
    expect(cliente).toContain('*Valor total:* $165.000');
    expect(cliente).toContain('*Entrega:* a convenir');
    for (const interno of ['130.000', '143.000', '20.000', '10.000', 'No bajes', 'recargo', 'regatear', 'meta'])
      expect(cliente).not.toContain(interno);
    expect(r.todo).toContain('Reenviar');
    expect(r.todo).toContain('Yo no le escribo a nadie por ti');
    expect(r.replies).toHaveLength(3);
  });

  it('la fecha de entrega se escribe sin botones y regenera la cotización', async () => {
    const { c } = await cotizarCasoB();
    await c.toca('cot.ok');
    const r = await c.di('en 8 días');
    expect(r.todo).toContain('*Entrega:* en 8 días');
    expect(r.todo).toContain('*Valor total:* $165.000');
    expect((await c.toca('cot.plazo')).todo).toContain('¿Para cuándo lo puedes entregar?');
    expect((await c.di('el 24 de diciembre')).todo).toContain('*Entrega:* el 24 de diciembre');
  });

  it('la oferta se puede escribir directo después de cotizar, sin tocar botones', async () => {
    const { c } = await cotizarCasoB();
    await c.toca('cot.ok');
    const r = await c.di('me ofrece 100');
    expect(r.todo).toContain('No alcanza tu meta');
    expect(r.todo).toContain('Te faltan $30.000');
  });

  it("contraoferta de $100.000 (caso B'): no alcanza, $7.273/h, faltan $30.000, máximo 8 h", async () => {
    const { c } = await cotizarCasoB();
    await c.toca('cot.ok');
    expect((await c.toca('cot.oferta')).todo).toContain('¿Cuánto te ofrece el cliente');
    const r = await c.di('100 mil');
    expect(r.todo).toContain('No alcanza tu meta');
    expect(r.todo).toContain('Te faltan $30.000');
    expect(r.todo).toContain('*$7.273 por hora*');
    expect(r.todo).toContain('*máximo 8 horas* (tú calculaste 11 h)');
    expect(r.todo).toContain('te lo dejo en $143.000');
  });

  it('franjas: buen trato, aceptable (con contrapropuesta intermedia) y no cubre gastos', async () => {
    const { c } = await cotizarCasoB();
    await c.toca('cot.ok');
    await c.toca('cot.oferta');
    expect((await c.di('150 mil')).todo).toContain('Buen trato');
    await c.toca('cot.oferta');
    const aceptable = await c.di('135 mil');
    expect(aceptable.todo).toContain('Aceptable');
    expect(aceptable.todo).toContain('¿Lo dejamos en $139.000?');
    await c.toca('cot.oferta');
    expect((await c.di('15 mil')).todo).toContain('No cubre ni tus gastos');
  });

  it('si el relato ya trae la oferta del cliente, se evalúa apenas se calcula el rango', async () => {
    const { c, resumen } = await cotizarCasoB(100_000);
    expect(resumen.todo).toContain('El cliente ofrece:* $100.000');
    const r = await c.toca('cot.ok');
    expect(r.todo).toContain('*No bajes de:* $130.000');
    expect(r.todo).toContain('máximo 8 horas');
  });

  it('la cotización queda guardada con su rango', async () => {
    const { c } = await cotizarCasoB();
    await c.toca('cot.ok');
    const qid = c.repo.getSession(NUM)!.data.qid as number;
    expect(c.repo.getQuote(NUM, qid)).toMatchObject({ producto: 'Blusa', minutosEstimados: 660, gastosCOP: 20_000, pisoCOP: 130_000, recomendadoCOP: 143_000, abrirCOP: 165_000 });
  });

  it('sin IA: cotización paso a paso', async () => {
    const c = conversacion();
    await c.registrarse(false);
    expect((await c.toca('menu.cotizar')).todo).toContain('¿Qué te encargaron?');
    await c.di('Blusa');
    expect((await c.di('1')).todo).toContain('materiales o gastos pones tú');
    expect((await c.di('hilos 20 mil')).todo).toContain('¿Cuántas horas crees');
    expect((await c.di('11 horas')).todo).toContain('cot.ok');
    expect((await c.toca('cot.ok')).todo).toContain('$165.000');
  });
});

describe('Sugerencia de horas con trabajos propios', () => {
  it('con ejemplos ilustrativos de 10, 12 y 11 h sugiere 11 h, muestra procedencia y deja corregir', async () => {
    const c = conversacion();
    await c.registrarse(false);
    expect((await c.di('cargar ejemplos')).todo).toContain('ejemplo ilustrativo');
    await c.toca('menu.cotizar');
    await c.di('Blusas bordadas');
    await c.di('1');
    const s = await c.di('hilos 20 mil');
    expect(s.todo).toContain('entre 10 h y 12 h por pieza');
    expect(s.todo).toContain('Blusa calado (ejemplo ilustrativo)');
    expect(s.todo).toContain('unas *11 h*');
    expect((await c.toca('cot.usar_sugerido')).todo).toContain('Tiempo estimado:* 11 h');
  });

  it('«Otro tiempo» pregunta las horas y acepta la cifra de la artesana', async () => {
    const c = conversacion();
    await c.registrarse(false);
    await c.di('cargar ejemplos');
    await c.toca('menu.cotizar');
    await c.di('Blusa');
    await c.di('2');
    expect((await c.di('nada')).todo).toContain('Para 2 piezas serían unas *22 h*');
    expect((await c.toca('cot.otro_tiempo')).todo).toContain('¿Cuántas horas crees');
    expect((await c.di('20 horas')).todo).toContain('Tiempo estimado:* 20 h');
  });

  it('sin trabajos parecidos pide la estimación directamente', async () => {
    const { sugerirMinutos } = await import('../src/engine/similarity.js');
    expect(sugerirMinutos([], 'Mantel', 1)).toBeNull();
    expect(sugerirMinutos([{ producto: 'Blusa', fecha: 'x', cantidad: 1, minutos: 600 }], 'Mantel', 1)).toBeNull();
    expect(sugerirMinutos([{ producto: 'Blusa', fecha: 'x', cantidad: 3, minutos: 720 }], 'blusas', 2)?.minutos).toBe(480);
  });
});

describe('Defender el precio (propuesta de valor)', () => {
  it('con técnica: los consejos la nombran y la cotización la explica al cliente', async () => {
    const ia = iaFalsa({ ...CASO_B, producto: 'Blusa calada' });
    const c = conversacion({ extractor: ia });
    await c.registrarse(true);
    await c.toca('menu.cotizar');
    await c.di('Me encargaron una blusa calada, la tela la pone la clienta, hilos 20 mil, 11 horas');
    const r = await c.toca('cot.ok');
    const [privado, cliente] = r.replies.map((x) => (x.type === 'text' ? x.body : ''));
    expect(privado).toContain('*Nombra la técnica:* calado');
    expect(cliente).toContain('El calado se hace a mano');
    expect((await c.di('tips')).todo).toContain('el valor es *$165.000*');
  });

  it('en negociación defiende el recomendado y la contrapropuesta recuerda el trabajo a mano', async () => {
    const { c } = await cotizarCasoB();
    await c.toca('cot.ok');
    await c.toca('cot.oferta');
    const oferta = await c.di('100 mil');
    expect(oferta.todo).toContain('Es bordado a mano y lleva unas 11 h de trabajo.');
    expect((await c.di('tips')).todo).toContain('el valor es *$143.000*');
  });

  it('por varias piezas sugiere hablar del precio por pieza', async () => {
    const { tipsValor } = await import('../src/engine/valor.js');
    const tips = tipsValor({ producto: 'Servilletas', cantidad: 6, minutos: 600, materiales: [], tecnicas: [], precioCOP: 200_000 });
    expect(tips.join('\n')).toContain('6 piezas a $33.400 cada una');
    expect(tips.join('\n')).toContain('Di que es bordado a mano');
  });

  it('«tips» sin cotización da consejos generales', async () => {
    const c = conversacion();
    await c.registrarse(false);
    const r = await c.di('tips');
    expect(r.todo).toContain('Cómo defender tu precio');
    expect(r.todo).toContain('menu.cotizar');
  });

  it('reconoce técnicas sin confundir palabras', async () => {
    const { detectarTecnicas } = await import('../src/engine/valor.js');
    expect(detectarTecnicas('Mantel con calado y relleno', null)).toEqual(['calado', 'relleno']);
    expect(detectarTecnicas('Blusa', 'en punto de cruz con sus iniciales')).toEqual(['punto de cruz', 'personalizado con nombre o iniciales']);
    expect(detectarTecnicas('Blusa sencilla')).toEqual([]);
  });
});

describe('Cambiar la tarifa en una frase', () => {
  it.each([
    ['Quiero cambiar el valor de mi hora, a 50000', 50_000],
    ['mi tarifa es 15 mil', 15_000],
    ['cambiar tarifa a 12 lucas', 12_000],
  ])('«%s»', async (frase, esperado) => {
    const c = conversacion();
    await c.registrarse(false);
    const r = await c.di(frase);
    expect(r.todo).toContain('tu nueva meta');
    expect(c.repo.getUser(NUM)?.tarifaHoraCOP).toBe(esperado);
  });

  it('«mi tarifa» sin cifra sigue preguntando', async () => {
    const c = conversacion();
    await c.registrarse(false);
    expect((await c.di('mi tarifa')).todo).toContain('Tu meta actual es $10.000');
  });
});

describe('Imagen para el estado (render en el servidor)', () => {
  async function cotizada(redactor?: Redactor) {
    const ia = iaFalsa(CASO_B);
    const c = conversacion({ extractor: ia, redactor });
    await c.registrarse(true);
    await c.toca('menu.cotizar');
    await c.di('Me encargaron una blusa, la tela la pone la clienta, hilos 20 mil, 11 horas');
    await c.toca('cot.ok');
    return c;
  }
  async function esTarjeta(r: BotReply | undefined) {
    expect(r?.type).toBe('image');
    if (r?.type !== 'image') return;
    const meta = await sharp(r.data).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1080, 1920]);
  }

  it('foto → ofrece notas recomendadas → «Usar estas» → tarjeta 1080×1920 + texto para copiar', async () => {
    const c = await cotizada();
    expect((await c.toca('cot.imagen')).todo).toContain('Mándame una *foto de la pieza*');
    const eleccion = await c.foto();
    expect(eleccion.todo).toContain('te recomiendo estas notas');
    expect(eleccion.todo).toContain('Unas 11 h de trabajo, puntada por puntada');
    expect(eleccion.todo).toContain('img.usar');
    const r = await c.toca('img.usar');
    expect(c.avisos.map(cuerpo)).toContain('Armando tu imagen… 🎨');
    await esTarjeta(r.replies[0]);
    expect(r.todo).toContain('Blusa · bordado a mano por Ligia');
    expect(r.todo).toContain('$165.000');
    expect(r.todo).not.toContain('130.000');
  });

  it('lo que ella cuenta se pule con IA y va primero; se completa con las recomendadas', async () => {
    const llamadas: unknown[] = [];
    const redactor: Redactor = {
      async pulir(i) {
        llamadas.push(i);
        return ['Cuello calado a mano, hilo por hilo'];
      },
    };
    const c = await cotizada(redactor);
    await c.toca('cot.imagen');
    await c.foto();
    await c.toca('img.contar');
    const r = await c.di('pues el cuello lo cale yo misma a mano hilo x hilo');
    expect(llamadas[0]).toMatchObject({ producto: 'Blusa', texto: 'pues el cuello lo cale yo misma a mano hilo x hilo' });
    await esTarjeta(r.replies[0]);
    expect(r.todo).toContain('• Cuello calado a mano, hilo por hilo\n• Unas 11 h de trabajo');
    expect(r.todo).not.toContain('hilo x hilo');
  });

  it('se puede escribir directo sin tocar «Contar algo»', async () => {
    const c = await cotizada();
    await c.toca('cot.imagen');
    await c.foto();
    const r = await c.di('pues tiene flores en punto de cruz');
    await esTarjeta(r.replies[0]);
    expect(r.todo).toContain('• Tiene flores en punto de cruz');
  });

  it('texto escrito en la misma foto se usa de una vez', async () => {
    const c = await cotizada();
    const r = await c.foto('el cuello lo calé a mano');
    await esTarjeta(r.replies[0]);
    expect(r.todo).toContain('• El cuello lo calé a mano');
  });

  it('«Otro diseño» rehace la tarjeta con las mismas notas', async () => {
    const c = await cotizada();
    await c.foto();
    await c.toca('img.usar');
    const r = await c.toca('img.estilo');
    await esTarjeta(r.replies[0]);
    expect(c.repo.getSession(NUM)?.data.estilo).toBe('noche');
  });

  it('si la foto vino en el relato, «Imagen estado» no la vuelve a pedir', async () => {
    const c = conversacion({ extractor: iaFalsa(CASO_B) });
    await c.registrarse(true);
    await c.toca('menu.cotizar');
    await c.foto('blusa calada, hilos 20 mil, 11 horas', 'FOTO_RELATO');
    await c.toca('cot.ok');
    expect((await c.toca('cot.imagen')).todo).toContain('te recomiendo estas notas');
  });

  it('si la foto no se puede leer, la vuelve a pedir', async () => {
    const c = await cotizada();
    await c.foto(undefined, 'MALA');
    const r = await c.toca('img.usar');
    expect(r.todo).toContain('no pude armar la imagen');
    expect(c.repo.getSession(NUM)?.state).toBe('cot.foto');
  });
});

describe('pulido local de notas (sin IA)', () => {
  it('quita muletillas, pone mayúscula y no deja precios', async () => {
    const { pulirLocal, limpiarNota } = await import('../src/ai/redactor.js');
    expect(pulirLocal('pues tiene flores en punto de cruz. o sea lo hice en una semana')).toEqual([
      'Tiene flores en punto de cruz',
      'Lo hice en una semana',
    ]);
    expect(limpiarNota('vale 100 mil')).toBeNull();
  });
});
