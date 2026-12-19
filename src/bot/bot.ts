// Máquina de estados de la conversación. Devuelve respuestas abstractas (BotReply):
// no sabe nada de WhatsApp, así que también corre en pruebas y en el simulador de consola.
//
// «¿Cuánto gané?» (gane.*) y «Cotizar» (cot.*) comparten el mismo ciclo:
//   relato → preguntas por lo que falta → resumen para confirmar/corregir → cálculo determinista.
import type { BotReply, Extraction, InboundMessage } from '../types.js';
import type { Repo, Usuario } from '../db/repo.js';
import { ExtractorError, type Extractor } from '../ai/extractor.js';
import { calcularTrabajo, EntradaInvalida } from '../engine/calc.js';
import { calcularRango, evaluarOferta, redondearPrecio } from '../engine/range.js';
import { sugerirMinutos } from '../engine/similarity.js';
import { ESTILO_DEFECTO, renderTarjeta, type Estilo } from '../imagen/tarjeta.js';
import { pulirLocal, type Redactor } from '../ai/redactor.js';
import { detectarTecnicas, lineasValor, notasTarjeta, mensajeValorCliente, recordatorioValor, tipsValor, type DatosValor } from '../engine/valor.js';
import { cop, duracion } from '../engine/format.js';
import { esNada, esSi, normalizar, parseCOP } from './entender.js';
import {
  aExtraccion,
  borradorVacio,
  corregirLocal,
  desdeExtraccion,
  gastosPropios,
  pendiente,
  pendienteCot,
  relatoLocal,
  responderLocal,
  unir,
  type Borrador,
  type Campo,
  type Pendiente,
} from './borrador.js';
import * as T from './copy.js';

export type BotDeps = {
  repo: Repo;
  /** null = sin clave de Gemini: el bot funciona en modo guiado. */
  extractor: Extractor | null;
  /** Pule lo que cuenta la artesana para la tarjeta. null = limpieza local. */
  redactor?: Redactor | null;
  descargarMedia?: (mediaId: string) => Promise<{ data: Buffer; mimeType: string }>;
};

type Modo = T.Modo;
type Avisar = (reply: BotReply) => Promise<unknown>;
type Ctx = { msg: InboundMessage; user: Usuario | null; state: string; data: Record<string, unknown>; avisar: Avisar };

const texto = (s: string): BotReply => ({ type: 'text', body: s });
const modoIA = (m: Modo): Extraction['modo'] => (m === 'gane' ? 'trabajo_terminado' : 'cotizacion');
const faltaPara = (m: Modo, b: Borrador): Pendiente | null => (m === 'gane' ? pendiente(b) : pendienteCot(b));

const MOTIVO: Record<string, string> = {
  cuota: 'la IA está con mucha demanda',
  red: 'no tengo conexión con la IA',
  formato: 'no pude leer bien ese mensaje',
  config: 'la IA no está configurada',
};

const PLAZO =
  /\b(dias?|semanas?|mes|meses|lunes|martes|miercoles|jueves|viernes|sabado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|manana|pasado|entrega|a convenir)\b/;
const DINERO = /(\bmil\b|lucas|\$|\bk\b|ofrec|pag|plata|millon|palo)/;

/** Trabajos de ejemplo FICTICIOS para la demo de sugerencia de horas (rotulados como ilustrativos). */
const EJEMPLOS = [
  { producto: 'Blusa calado', minutos: 600, fecha: '2026-11-20' },
  { producto: 'Blusa calado', minutos: 720, fecha: '2026-11-28' },
  { producto: 'Blusa calado', minutos: 660, fecha: '2026-12-06' },
];

export function createBot(deps: BotDeps) {
  const { repo } = deps;

  const usaIA = (u: Usuario | null) => !!deps.extractor && u?.consentAI === true;
  const listo = (u: Usuario | null): u is Usuario => !!u && u.consentAI !== null && !!u.nombre && !!u.tarifaHoraCOP;

  async function handle(msg: InboundMessage, avisar: Avisar = async () => undefined): Promise<BotReply[]> {
    const user = repo.getUser(msg.from);
    const ses = repo.getSession(msg.from);
    const ctx: Ctx = { msg, user, state: ses?.state ?? 'nuevo', data: ses?.data ?? {}, avisar };

    if (msg.kind === 'unsupported') return [texto('Por ahora entiendo texto, audios y fotos 🙏')];

    // «reiniciar»: borra todo de este número y arranca de cero, sin confirmar (útil para demos).
    if (msg.kind === 'text' && /^(reiniciar|empezar de nuevo|empezar de cero)$/.test(normalizar(msg.text ?? ''))) {
      repo.deleteUserData(msg.from);
      return onboarding({ ...ctx, user: null, state: 'nuevo', data: {} });
    }

    if (!listo(user) || ctx.state.startsWith('onb.')) return onboarding(ctx);

    const global = comandoGlobal(ctx, user);
    if (global) return global;

    if (msg.kind === 'button' || msg.kind === 'list') return boton(ctx, user, msg.replyId ?? '');

    const [modo, etapa] = ctx.state.split('.') as [string, string | undefined];
    if (modo === 'gane' || modo === 'cot') {
      const m = modo as Modo;
      switch (etapa) {
        case 'relato':
          return recibirRelato(ctx, user, m);
        case 'pregunta':
          return responderPregunta(ctx, user, m);
        case 'confirmar':
        case 'corregir':
          return corregir(ctx, user, m);
        case 'plazo':
          return recibirPlazo(ctx, user);
        case 'foto':
        case 'listo':
        case 'notas':
          // Una foto después de cotizar = imagen para el estado, sin tocar botones.
          if (msg.kind === 'image' && msg.media && ctx.data.qid) {
            repo.updateQuote(msg.from, ctx.data.qid as number, { fotoMediaId: msg.media.id });
            return prepararImagen(ctx, user, ctx.data.qid as number, msg.media.id, msg.text);
          }
          if (etapa === 'foto') return [texto(T.PEDIR_FOTO)];
          if (etapa === 'notas') return notasPropias(ctx, user);
          return recibirOferta(ctx, user);
        case 'oferta':
          return recibirOferta(ctx, user);
      }
    }
    if (ctx.state === 'cfg.tarifa') return cambiarTarifa(ctx, user);
    return enMenu(ctx, user);
  }

  // ───────────── Primera vez ─────────────
  function onboarding(ctx: Ctx): BotReply[] {
    const { msg } = ctx;
    const t = msg.text?.trim() ?? '';
    const id = msg.replyId ?? '';

    switch (ctx.state) {
      case 'onb.consent': {
        // Solo se informa del uso de IA; cualquier respuesta continúa.
        repo.updateUser(msg.from, { consentAI: true });
        repo.setSession(msg.from, 'onb.nombre');
        return [
          texto(
            msg.profileName
              ? `¿Te llamo *${msg.profileName}*? Responde «sí» o escríbeme cómo quieres que te llame.`
              : '¿Cómo te llamo?',
          ),
        ];
      }
      case 'onb.nombre': {
        if (!t) return [texto('¿Cómo te llamo?')];
        const nombre = esSi(t) && msg.profileName ? msg.profileName : t.replace(/^(me llamo|soy|dime)\s+/i, '');
        repo.updateUser(msg.from, { nombre: nombre.slice(0, 40) });
        repo.setSession(msg.from, 'onb.tarifa');
        return [texto(`Mucho gusto, ${nombre.slice(0, 40)} 🌸\n\n${T.PREGUNTA_TARIFA}`)];
      }
      case 'onb.tarifa': {
        const tarifa = leerTarifa(t);
        if (!tarifa) return [texto(`${T.NO_ENTENDI}\n\n${T.PREGUNTA_TARIFA}`)];
        repo.updateUser(msg.from, { tarifaHoraCOP: tarifa });
        repo.setSession(msg.from, 'onb.recargo');
        return [texto(`Tu meta: *${cop(tarifa)} por hora*.`), T.PREGUNTA_RECARGO];
      }
      case 'onb.recargo': {
        const recargo = id.startsWith('recargo.') ? Number(id.split('.')[1]) : parseCOP(t);
        if (recargo === null || !Number.isFinite(recargo) || recargo < 0 || recargo > 100) return [T.PREGUNTA_RECARGO];
        repo.updateUser(msg.from, { recargoPct: recargo });
        repo.setSession(msg.from, 'menu');
        const u = repo.getUser(msg.from)!;
        return [
          texto(
            `¡Listo, ${u.nombre}! 🧵\nTu meta es ${cop(u.tarifaHoraCOP!)} por hora${recargo ? ` y sumo ${recargo} % de recargo a tus cotizaciones` : ''}.\nCuando cotices te doy un rango con ${u.margenRegateoPct} % de margen para regatear.\n\nEscribe *ayuda* cuando quieras ver lo que sé hacer.`,
          ),
          T.MENU,
        ];
      }
      default:
        repo.updateUser(msg.from, {});
        repo.setSession(msg.from, 'onb.consent');
        return T.BIENVENIDA;
    }
  }

  // ───────────── Comandos en cualquier momento ─────────────
  function comandoGlobal(ctx: Ctx, user: Usuario): BotReply[] | null {
    if (ctx.msg.kind !== 'text') return null;
    const n = normalizar(ctx.msg.text ?? '');
    if (/^(menu|inicio|volver)$/.test(n)) return irAlMenu(ctx);
    if (/^(cancelar|cancela|salir)$/.test(n)) return irAlMenu(ctx, 'Listo, lo dejamos ahí.');
    if (/^(ayuda|help|\?)$/.test(n)) return [texto(T.AYUDA), T.MENU];
    // «quiero cambiar el valor de mi hora a 50000», «mi tarifa es 15 mil»: cambia de una vez.
    if (/\b(tarifa|valor de (mi|la) hora|cobro por hora|meta por hora|gano por hora|mi hora)\b/.test(n) && /\d|mil|lucas/.test(n)) {
      const tarifa = leerTarifa(n.replace(/.*\b(a|en|es|por|de)\s+(?=\$?\d|[a-z]+ mil)/, ''));
      if (tarifa) {
        repo.updateUser(ctx.msg.from, { tarifaHoraCOP: tarifa });
        return irAlMenu(ctx, `Listo, ${user.nombre}: tu nueva meta es *${cop(tarifa)} por hora*.`);
      }
    }
    if (/^(mi tarifa|cambiar tarifa|tarifa|cambiar (el )?valor de (mi|la) hora)$/.test(n)) {
      repo.setSession(ctx.msg.from, 'cfg.tarifa');
      return [texto(`Tu meta actual es ${cop(user.tarifaHoraCOP!)} por hora.\n\n${T.PREGUNTA_TARIFA}`)];
    }
    if (/^cargar ejemplos$/.test(n)) return cargarEjemplos(ctx, user);
    if (/^(tips|consejos|defender (el |mi )?precio|como defender (el |mi )?precio)$/.test(n))
      return defenderPrecio(ctx, ctx.data.qid as number | undefined);
    if (/^borrar mis datos$/.test(n)) {
      return [
        {
          type: 'buttons',
          body: '¿Seguro? Voy a borrar tu nombre, tu tarifa, tus trabajos y tus cotizaciones. *No se puede deshacer.*',
          buttons: [
            { id: 'borrar.si', title: '🗑️ Sí, borrar todo' },
            { id: 'borrar.no', title: 'No, déjalo' },
          ],
        },
      ];
    }
    return null;
  }

  function irAlMenu(ctx: Ctx, antes?: string): BotReply[] {
    repo.setSession(ctx.msg.from, 'menu');
    return antes ? [texto(antes), T.MENU] : [T.MENU];
  }

  // ───────────── Botones ─────────────
  async function boton(ctx: Ctx, user: Usuario, id: string): Promise<BotReply[]> {
    if (id === 'menu.inicio') return irAlMenu(ctx);
    if (id === 'menu.gane') return empezar(ctx, user, 'gane');
    if (id === 'menu.cotizar') return empezar(ctx, user, 'cot');
    if (id === 'menu.trabajos') return misTrabajos(ctx);
    if (id.startsWith('job.')) return detalleTrabajo(ctx, Number(id.slice(4)));
    if (id === 'borrar.si') {
      repo.deleteUserData(ctx.msg.from);
      return [texto('Listo, borré todos tus datos. Si me vuelves a escribir empezamos de cero. 🌸')];
    }
    if (id === 'borrar.no') return irAlMenu(ctx, 'Perfecto, no borré nada.');

    // Cotización ya calculada: mensaje al cliente y negociación.
    const qid = ctx.data.qid as number | undefined;
    if (id === 'cot.valor') return defenderPrecio(ctx, qid);
    if (qid && (id === 'cot.cliente' || id === 'cot.oferta')) {
      if (id === 'cot.oferta') {
        repo.setSession(ctx.msg.from, 'cot.oferta', { qid });
        return [texto(T.PEDIR_OFERTA)];
      }
      return mensajeParaCliente(ctx, user, qid);
    }
    if (qid && id === 'cot.imagen') {
      const q = repo.getQuote(ctx.msg.from, qid);
      if (q?.fotoMediaId) return prepararImagen(ctx, user, qid, q.fotoMediaId);
      repo.setSession(ctx.msg.from, 'cot.foto', { qid });
      return [texto(T.PEDIR_FOTO)];
    }
    if (qid && id.startsWith('img.')) {
      const mediaId = (ctx.data.mediaId as string | undefined) ?? repo.getQuote(ctx.msg.from, qid)?.fotoMediaId ?? undefined;
      if (!mediaId) {
        repo.setSession(ctx.msg.from, 'cot.foto', { qid });
        return [texto(T.PEDIR_FOTO)];
      }
      if (id === 'img.usar') return generarImagen(ctx, user, qid, mediaId, notasRecomendadas(ctx.msg.from, qid));
      if (id === 'img.contar') {
        repo.setSession(ctx.msg.from, 'cot.notas', { qid, mediaId });
        return [texto(T.PEDIR_DETALLE)];
      }
      if (id === 'img.estilo') {
        const actual = (ctx.data.estilo as Estilo | undefined) ?? ESTILO_DEFECTO;
        const notas = (ctx.data.notas as string[] | undefined) ?? notasRecomendadas(ctx.msg.from, qid);
        return generarImagen(ctx, user, qid, mediaId, notas, actual === 'galeria' ? 'noche' : 'galeria');
      }
    }
    if (qid && id === 'cot.plazo') {
      repo.setSession(ctx.msg.from, 'cot.plazo', { qid });
      return [texto(T.PEDIR_PLAZO)];
    }

    // Sugerencia de horas por historial.
    if (ctx.state === 'cot.pregunta' && (id === 'cot.usar_sugerido' || id === 'cot.otro_tiempo')) {
      const b = ctx.data.b as Borrador;
      if (id === 'cot.usar_sugerido' && typeof ctx.data.sugeridoMin === 'number')
        return avanzar(ctx, { ...b, minutos: ctx.data.sugeridoMin }, 'cot');
      repo.setSession(ctx.msg.from, 'cot.pregunta', { b, campo: 'minutos', sinSugerencia: true });
      return [texto('¿Cuántas horas crees que te vas a demorar en total?')];
    }

    // Confirmar / corregir / cancelar el resumen.
    const [modo, etapa] = ctx.state.split('.');
    const [bm, accion] = id.split('.');
    if ((modo === 'gane' || modo === 'cot') && bm === modo && (etapa === 'confirmar' || etapa === 'corregir')) {
      const m = modo as Modo;
      const b = ctx.data.b as Borrador;
      if (accion === 'ok') return m === 'gane' ? finalizarGane(ctx, user, b) : finalizarCot(ctx, user, b);
      if (accion === 'corregir') {
        repo.setSession(ctx.msg.from, `${m}.corregir`, { b });
        return [texto(T.PEDIR_CORRECCION)];
      }
      if (accion === 'cancelar') return irAlMenu(ctx, 'Listo, no guardé nada.');
    }
    return irAlMenu(ctx, 'Ese botón ya no está activo.');
  }

  // ───────────── Menú ─────────────
  async function enMenu(ctx: Ctx, user: Usuario): Promise<BotReply[]> {
    const { msg } = ctx;
    // Un audio o una foto desde el menú se toma como el relato de un trabajo terminado.
    if (msg.kind === 'audio' || msg.kind === 'image') return recibirRelato(ctx, user, 'gane');

    const n = normalizar(msg.text ?? '');
    if (/\b(gane|ganancia|cuanto me quedo)\b/.test(n)) return empezar(ctx, user, 'gane');
    if (/\b(cotiz|cuanto cobro|cuanto cobrar|encargo)/.test(n)) return empezar(ctx, user, 'cot');
    if (/\b(trabajos|historial)\b/.test(n)) return misTrabajos(ctx);
    // Si parece un relato (trae tiempo o plata), se procesa directo.
    if (/\b(hora|dia|tarde|demore|gaste|pagaron|mil|lucas)/.test(n) && n.length > 25) return recibirRelato(ctx, user, 'gane');

    const saludo = /^(hola|buenas|buenos|buen dia|hey|ola)/.test(n) ? `¡Hola, ${user.nombre}! 🌸` : undefined;
    return irAlMenu(ctx, saludo);
  }

  // ───────────── Ciclo compartido: relato → preguntas → confirmación ─────────────
  function empezar(ctx: Ctx, user: Usuario, m: Modo): BotReply[] {
    if (usaIA(user)) {
      repo.setSession(ctx.msg.from, `${m}.relato`);
      return [texto(m === 'gane' ? T.PEDIR_RELATO : T.PEDIR_ENCARGO)];
    }
    return avanzar(ctx, borradorVacio(), m, 'Vamos paso a paso ✍️');
  }

  async function recibirRelato(ctx: Ctx, user: Usuario, m: Modo): Promise<BotReply[]> {
    const { msg } = ctx;
    const t = msg.text?.trim() ?? '';
    const conMedia = msg.kind === 'audio' || msg.kind === 'image';

    if (!usaIA(user)) {
      if (conMedia) return [texto(T.SIN_IA_AUDIO)];
      return avanzar(ctx, relatoLocal(t), m);
    }

    await ctx.avisar(texto(msg.kind === 'audio' ? 'Escuchando tu audio… 🎧' : 'Estoy revisando… ⏳'));
    try {
      const media = conMedia ? await descargar(msg) : undefined;
      const e = await deps.extractor!.extract({ modo: modoIA(m), etapa: 'captura', texto: t || undefined, media });
      const fotoId = msg.kind === 'image' ? msg.media?.id : undefined;
      return avanzar(ctx, { ...desdeExtraccion(e, t || undefined), fotoId }, m);
    } catch (e) {
      const motivo = e instanceof ExtractorError ? MOTIVO[e.motivo] : 'algo falló';
      if (conMedia) {
        repo.setSession(msg.from, `${m}.relato`);
        return [texto(`Uy, ${motivo} y no pude ${msg.kind === 'audio' ? 'escuchar el audio' : 'ver la foto'} 🙏 ¿Me lo escribes?`)];
      }
      return avanzar(ctx, relatoLocal(t), m, `Uy, ${motivo}. No te preocupes: te pregunto paso a paso.`);
    }
  }

  async function responderPregunta(ctx: Ctx, user: Usuario, m: Modo): Promise<BotReply[]> {
    const b = ctx.data.b as Borrador;
    const campo = ctx.data.campo as Campo;
    const t = ctx.msg.text?.trim() ?? '';

    if (ctx.msg.kind === 'text') {
      const local = responderLocal(b, campo, t);
      if (local) return avanzar(ctx, local, m);
    }
    if (usaIA(user)) {
      const nuevo = await conIA(ctx, b, m);
      if (nuevo) {
        const sigue = faltaPara(m, nuevo);
        if (sigue?.campo === campo) return [texto(`${T.NO_ENTENDI}\n\n${sigue.pregunta}`)];
        return avanzar(ctx, nuevo, m);
      }
    } else if (ctx.msg.kind !== 'text') return [texto(T.SIN_IA_AUDIO)];

    return [texto(`${T.NO_ENTENDI}\n\n${faltaPara(m, b)?.pregunta ?? ''}`)];
  }

  async function corregir(ctx: Ctx, user: Usuario, m: Modo): Promise<BotReply[]> {
    const b = ctx.data.b as Borrador;
    if (ctx.msg.kind === 'text' && esSi(ctx.msg.text ?? '') && ctx.state.endsWith('.confirmar'))
      return m === 'gane' ? finalizarGane(ctx, user, b) : finalizarCot(ctx, user, b);

    let nuevo: Borrador | null = null;
    if (ctx.msg.kind === 'text') nuevo = corregirLocal(b, ctx.msg.text ?? '');
    if (!nuevo && usaIA(user)) nuevo = await conIA(ctx, b, m);
    if (!nuevo) {
      repo.setSession(ctx.msg.from, `${m}.corregir`, { b });
      return [texto(`${T.NO_ENTENDI}\n\n${T.PEDIR_CORRECCION}`)];
    }
    return avanzar(ctx, nuevo, m);
  }

  /** Pide a la IA actualizar el borrador con la respuesta (texto o audio). null si falla. */
  async function conIA(ctx: Ctx, b: Borrador, m: Modo): Promise<Borrador | null> {
    try {
      const media = ctx.msg.kind === 'audio' || ctx.msg.kind === 'image' ? await descargar(ctx.msg) : undefined;
      if (media) await ctx.avisar(texto('Escuchando… 🎧'));
      const p = ctx.state.endsWith('.pregunta') ? faltaPara(m, b) : null;
      const e = await deps.extractor!.extract({
        modo: modoIA(m),
        etapa: p ? 'captura' : 'correccion',
        campoPendiente: p?.campo ?? null,
        preguntaAnterior: p?.pregunta ?? null,
        texto: ctx.msg.text?.trim() || undefined,
        media,
        borrador: aExtraccion(b, modoIA(m)),
      });
      return unir(b, desdeExtraccion(e));
    } catch {
      return null;
    }
  }

  /** Pregunta lo que falta o, si está completo, muestra el resumen para confirmar. */
  function avanzar(ctx: Ctx, b: Borrador, m: Modo, antes?: string): BotReply[] {
    const out: BotReply[] = antes ? [texto(antes)] : [];
    const p = faltaPara(m, b);
    if (p) {
      // Cotizar: antes de pedir las horas, sugerirlas con trabajos propios parecidos.
      if (m === 'cot' && p.campo === 'minutos' && !ctx.data.sinSugerencia && b.producto && b.cantidad) {
        const s = sugerirMinutos(repo.listJobs(ctx.msg.from, 50), b.producto, b.cantidad);
        if (s) {
          repo.setSession(ctx.msg.from, 'cot.pregunta', { b, campo: 'minutos', sugeridoMin: s.minutos });
          out.push(T.preguntaSugerencia(s, b.cantidad));
          return out;
        }
      }
      repo.setSession(ctx.msg.from, `${m}.pregunta`, { b, campo: p.campo });
      out.push(texto(p.pregunta));
      return out;
    }
    repo.setSession(ctx.msg.from, `${m}.confirmar`, { b });
    out.push(T.botonesConfirmar(T.resumen(b, m), m));
    return out;
  }

  // ───────────── ¿Cuánto gané? ─────────────
  function finalizarGane(ctx: Ctx, user: Usuario, b: Borrador): BotReply[] {
    const tarifa = user.tarifaHoraCOP!;
    try {
      const r = calcularTrabajo({
        pagoCOP: b.pagoCOP!,
        gastosCOP: gastosPropios(b),
        minutos: b.minutos!,
        tarifaHoraCOP: tarifa,
        cantidad: b.cantidad ?? 1,
      });
      repo.saveJob(ctx.msg.from, {
        producto: b.producto!,
        cantidad: r.cantidad,
        minutos: b.minutos!,
        pagoCOP: b.pagoCOP!,
        gastosCOP: gastosPropios(b),
        tarifaHoraCOP: tarifa,
        remuneracionHoraCOP: r.remuneracionHoraCOP,
        cumplimientoPct: r.cumplimientoPct,
        estado: r.estado,
        tecnica: b.visual?.tecnica,
        complejidad: b.visual?.complejidad,
        cobertura: b.visual?.cobertura,
        colores: b.visual?.colores,
        gastos: b.gastos
          .filter((g) => !g.aportadoPorCliente)
          .map((g) => ({ nombre: g.nombre, categoria: g.categoria, importeCOP: g.importeCOP ?? 0 })),
      });
      repo.setSession(ctx.msg.from, 'menu');
      return [texto(T.resultado(r, b, tarifa)), T.DESPUES_DE_RESULTADO];
    } catch (e) {
      if (e instanceof EntradaInvalida) {
        repo.setSession(ctx.msg.from, 'gane.corregir', { b });
        return [texto(`Hay un dato que no cuadra (${e.message}). ${T.PEDIR_CORRECCION}`)];
      }
      throw e;
    }
  }

  // ───────────── Cotizar ─────────────
  function finalizarCot(ctx: Ctx, user: Usuario, b: Borrador): BotReply[] {
    const C = gastosPropios(b);
    try {
      const rango = calcularRango({
        gastosCOP: C,
        minutos: b.minutos!,
        tarifaHoraCOP: user.tarifaHoraCOP!,
        recargoPct: user.recargoPct,
        margenRegateoPct: user.margenRegateoPct,
      });
      const qid = repo.saveQuote(ctx.msg.from, {
        producto: b.producto!,
        cantidad: b.cantidad ?? 1,
        minutosEstimados: b.minutos!,
        gastosCOP: C,
        tarifaHoraCOP: user.tarifaHoraCOP!,
        recargoPct: user.recargoPct,
        margenRegateoPct: user.margenRegateoPct,
        pisoCOP: rango.mostrar.pisoCOP,
        recomendadoCOP: rango.mostrar.recomendadoCOP,
        abrirCOP: rango.mostrar.abrirCOP,
        tecnicas: detectarTecnicas(b.producto, b.relato, b.visual?.tecnica),
        fotoMediaId: b.fotoId ?? null,
        gastos: b.gastos
          .filter((g) => !g.aportadoPorCliente)
          .map((g) => ({ nombre: g.nombre, categoria: g.categoria, importeCOP: g.importeCOP ?? 0 })),
      });
      repo.setSession(ctx.msg.from, 'cot.listo', { qid });
      const tips = tipsValor(datosValor(repo.getQuote(ctx.msg.from, qid)!)).slice(0, 4);
      const out: BotReply[] = [
        texto(
          `${T.rangoTexto({
            producto: b.producto!,
            cantidad: b.cantidad ?? 1,
            minutos: b.minutos!,
            gastosCOP: C,
            tarifaHoraCOP: user.tarifaHoraCOP!,
            recargoPct: user.recargoPct,
            margenRegateoPct: user.margenRegateoPct,
            rango,
          })}\n\n${T.tipsTexto(tips)}`,
        ),
      ];
      // Todo en un solo toque: rango y consejos (privados) + cotización lista para reenviar.
      // Si en el relato ya venía una oferta del cliente, se evalúa en vez de cotizar.
      if (b.ofertaCOP) return [...out, ...evaluarYResponder(ctx, qid, b.ofertaCOP)];
      return [...out, ...mensajeParaCliente(ctx, user, qid)];
    } catch (e) {
      if (e instanceof EntradaInvalida || e instanceof RangeError) {
        repo.setSession(ctx.msg.from, 'cot.corregir', { b });
        return [texto(`Hay un dato que no cuadra (${e.message}). ${T.PEDIR_CORRECCION}`)];
      }
      throw e;
    }
  }

  function recibirPlazo(ctx: Ctx, user: Usuario): BotReply[] {
    const qid = ctx.data.qid as number;
    const t = (ctx.msg.text ?? '').trim();
    if (!t) return [texto(T.PEDIR_PLAZO)];
    const plazo = esNada(t) || /no se|a convenir|todavia no/.test(normalizar(t)) ? 'a convenir' : t.slice(0, 60);
    repo.updateQuote(ctx.msg.from, qid, { plazo });
    return mensajeParaCliente(ctx, user, qid);
  }

  function mensajeParaCliente(ctx: Ctx, user: Usuario, qid: number): BotReply[] {
    const q = repo.getQuote(ctx.msg.from, qid);
    if (!q) return irAlMenu(ctx, 'No encontré esa cotización.');
    repo.updateQuote(ctx.msg.from, qid, { estado: 'enviada', precioFinalCOP: q.abrirCOP });
    repo.setSession(ctx.msg.from, 'cot.listo', { qid });
    return [
      texto(
        T.mensajeCliente({
          artesana: user.nombre!,
          producto: q.producto,
          cantidad: q.cantidad,
          precioCOP: q.abrirCOP,
          plazo: q.plazo ?? 'a convenir',
          valor: lineasValor(datosValor(q)),
        }),
      ),
      {
        type: 'buttons',
        body: T.INSTRUCCION_REENVIO,
        buttons: [
          { id: 'cot.oferta', title: '🤝 Me ofrecen menos' },
          { id: 'cot.imagen', title: '🖼️ Imagen estado' },
          { id: 'menu.inicio', title: '🏠 Menú' },
        ],
      },
    ];
  }

  async function recibirOferta(ctx: Ctx, user: Usuario): Promise<BotReply[]> {
    const qid = ctx.data.qid as number;
    const n = normalizar(ctx.msg.text ?? '');
    // Después de cotizar se puede escribir la fecha de entrega sin tocar ningún botón.
    if (ctx.state === 'cot.listo' && ctx.msg.kind === 'text' && PLAZO.test(n) && !DINERO.test(n)) {
      repo.updateQuote(ctx.msg.from, qid, { plazo: (ctx.msg.text ?? '').trim().slice(0, 60) });
      return mensajeParaCliente(ctx, user, qid);
    }
    let oferta: number | null = ctx.msg.kind === 'text' ? parseCOP(ctx.msg.text ?? '') : null;
    // «100» a secas en una oferta = $100.000 (así se dice en Colombia).
    if (oferta !== null && oferta > 0 && oferta < 1000) oferta *= 1000;

    if (oferta === null && ctx.msg.kind !== 'text' && usaIA(user)) {
      const q = repo.getQuote(ctx.msg.from, qid);
      try {
        const media = await descargar(ctx.msg);
        const e = await deps.extractor!.extract({
          modo: 'cotizacion',
          etapa: 'negociacion',
          campoPendiente: 'ofertaCOP',
          preguntaAnterior: T.PEDIR_OFERTA,
          media,
          texto: ctx.msg.text?.trim() || undefined,
          borrador: q
            ? { ...aExtraccion({ ...borradorVacio(), producto: q.producto, cantidad: q.cantidad, minutos: q.minutosEstimados }, 'cotizacion') }
            : null,
        });
        oferta = e.ofertaCOP;
      } catch {
        /* se pide por escrito abajo */
      }
    }

    if (oferta === null) {
      if (ctx.state === 'cot.listo') return irAlMenu(ctx); // texto suelto después de cotizar: vuelve al menú
      return [texto(`${T.NO_ENTENDI}\n\n${T.PEDIR_OFERTA}`)];
    }
    return evaluarYResponder(ctx, qid, oferta);
  }

  function evaluarYResponder(ctx: Ctx, qid: number, ofertaCOP: number): BotReply[] {
    const q = repo.getQuote(ctx.msg.from, qid);
    if (!q) return irAlMenu(ctx, 'No encontré esa cotización.');
    const rango = calcularRango({
      gastosCOP: q.gastosCOP,
      minutos: q.minutosEstimados,
      tarifaHoraCOP: q.tarifaHoraCOP,
      recargoPct: q.recargoPct,
      margenRegateoPct: q.margenRegateoPct,
    });
    const ev = evaluarOferta({ ofertaCOP, gastosCOP: q.gastosCOP, minutos: q.minutosEstimados, tarifaHoraCOP: q.tarifaHoraCOP, rango });
    const contra = Math.max(redondearPrecio((ofertaCOP + rango.recomendadoCOP) / 2), ofertaCOP);
    repo.updateQuote(ctx.msg.from, qid, { estado: 'negociando' });
    repo.setSession(ctx.msg.from, 'cot.listo', { qid });
    return [
      texto(T.evaluacion({ ofertaCOP, ev, rango, gastosCOP: q.gastosCOP, minutosEstimados: q.minutosEstimados })),
      texto(
        T.contrapropuesta({
          franja: ev.franja,
          ofertaCOP,
          producto: q.producto,
          contraCOP: contra,
          recomendadoCOP: rango.mostrar.recomendadoCOP,
          valor: recordatorioValor({ minutos: q.minutosEstimados, tecnicas: q.tecnicas ?? [] }),
        }),
      ),
      T.BOTONES_DESPUES_OFERTA,
    ];
  }

  // ───────────── Propuesta de valor ─────────────
  /** Consejos para la artesana + mensaje de valor para reenviar al cliente. Sin cotización: consejos generales. */
  function defenderPrecio(ctx: Ctx, qid: number | undefined): BotReply[] {
    const q = qid ? repo.getQuote(ctx.msg.from, qid) : null;
    if (!q) {
      return [texto(T.tipsTexto(T.TIPS_GENERALES)), texto('Cuando cotices un encargo te doy consejos para ese trabajo y un mensaje listo para tu cliente.'), T.MENU];
    }
    const d = datosValor(q);
    repo.setSession(ctx.msg.from, 'cot.listo', { qid: q.id });
    return [texto(T.tipsTexto(tipsValor(d))), texto(mensajeValorCliente(d)), T.BOTONES_DESPUES_VALOR];
  }

  // ───────────── Imagen para el estado ─────────────
  function notasRecomendadas(phone: string, qid: number): string[] {
    const q = repo.getQuote(phone, qid);
    return q ? notasTarjeta(datosValor(q)) : [];
  }

  /** Con foto: si trae texto, se pule y se arma; si no, ofrece notas recomendadas o contar algo. */
  async function prepararImagen(ctx: Ctx, user: Usuario, qid: number, mediaId: string, textoFoto?: string): Promise<BotReply[]> {
    if (textoFoto?.trim()) return notasPropias({ ...ctx, data: { qid, mediaId } }, user, textoFoto);
    repo.setSession(ctx.msg.from, 'cot.notas', { qid, mediaId });
    return [T.elegirNotas(notasRecomendadas(ctx.msg.from, qid))];
  }

  /** Lo que la artesana cuenta (texto o audio) se pule y se suma a las recomendadas. */
  async function notasPropias(ctx: Ctx, user: Usuario, textoDirecto?: string): Promise<BotReply[]> {
    const qid = ctx.data.qid as number;
    const mediaId = ctx.data.mediaId as string;
    const q = repo.getQuote(ctx.msg.from, qid);
    if (!q) return irAlMenu(ctx, 'No encontré esa cotización.');
    const t = textoDirecto ?? (ctx.msg.kind === 'text' ? ctx.msg.text ?? '' : '');
    const esAudio = !textoDirecto && ctx.msg.kind === 'audio';

    let propias: string[] = [];
    if (deps.redactor && usaIA(user) && (t.trim() || esAudio)) {
      await ctx.avisar(texto(esAudio ? 'Escuchando… 🎧' : 'Dejándolo bonito… ✍️'));
      try {
        propias = await deps.redactor.pulir({ producto: q.producto, texto: t || undefined, media: esAudio ? await descargar(ctx.msg) : undefined });
      } catch {
        propias = [];
      }
    }
    if (propias.length === 0 && t.trim()) propias = pulirLocal(t);
    if (propias.length === 0) {
      repo.setSession(ctx.msg.from, 'cot.notas', { qid, mediaId });
      return [texto(esAudio ? 'No alcancé a entender el audio 🙏 ¿Me lo escribes?' : `${T.NO_ENTENDI}\n\n${T.PEDIR_DETALLE}`)];
    }
    const recomendadas = notasRecomendadas(ctx.msg.from, qid).filter((r) => !propias.some((p) => p.toLowerCase() === r.toLowerCase()));
    return generarImagen(ctx, user, qid, mediaId, [...propias, ...recomendadas].slice(0, 3));
  }

  /** Renderiza la tarjeta: plantilla del servidor + foto real + notas + precio. Nada se guarda. */
  async function generarImagen(ctx: Ctx, user: Usuario, qid: number, mediaId: string, notas: string[], estilo: Estilo = ESTILO_DEFECTO): Promise<BotReply[]> {
    const q = repo.getQuote(ctx.msg.from, qid);
    if (!q) return irAlMenu(ctx, 'No encontré esa cotización.');
    repo.setSession(ctx.msg.from, 'cot.listo', { qid, mediaId, notas, estilo });
    await ctx.avisar(texto(T.ARMANDO_IMAGEN));
    const precioCOP = q.precioFinalCOP ?? q.abrirCOP;
    try {
      if (!deps.descargarMedia) throw new Error('Sin descarga de media');
      const { data } = await deps.descargarMedia(mediaId);
      const imagen = await renderTarjeta({ foto: data, titulo: q.producto, notas, precioCOP, artesana: user.nombre!, estilo });
      return [
        { type: 'image', data: imagen, mimeType: 'image/jpeg' },
        T.despuesImagen(notas),
        texto(T.textoEstado({ producto: q.producto, artesana: user.nombre!, precioCOP })),
      ];
    } catch {
      repo.setSession(ctx.msg.from, 'cot.foto', { qid });
      return [texto('Uy, no pude armar la imagen con esa foto 🙏 ¿Me la mandas otra vez?')];
    }
  }

  /** Datos de la propuesta de valor. En negociación se defiende el recomendado; antes, el precio para abrir. */
  function datosValor(q: NonNullable<ReturnType<Repo['getQuote']>>): DatosValor {
    return {
      producto: q.producto,
      cantidad: q.cantidad,
      minutos: q.minutosEstimados,
      materiales: q.gastos.filter((g) => g.categoria === 'material').map((g) => g.nombre),
      tecnicas: q.tecnicas ?? [],
      precioCOP: q.estado === 'negociando' ? q.recomendadoCOP : q.abrirCOP,
    };
  }

  // ───────────── Mis trabajos ─────────────
  function misTrabajos(ctx: Ctx): BotReply[] {
    const trabajos = repo.listJobs(ctx.msg.from, 10);
    repo.setSession(ctx.msg.from, 'menu');
    if (trabajos.length === 0) return [texto('Todavía no tienes trabajos guardados. Empieza con «¿Cuánto gané?» 💰'), T.MENU];
    return [
      {
        type: 'list',
        body: `Tus últimos ${trabajos.length} trabajos 📒`,
        button: 'Ver trabajos',
        rows: trabajos.map((j) => ({
          id: `job.${j.id}`,
          title: `${j.ilustrativo ? '(Ej.) ' : ''}${j.producto}`,
          description: `${j.fecha} · ${cop(j.remuneracionHoraCOP)}/h · ${duracion(j.minutos)}`,
        })),
      },
    ];
  }

  function detalleTrabajo(ctx: Ctx, id: number): BotReply[] {
    const j = repo.getJob(ctx.msg.from, id);
    if (!j) return irAlMenu(ctx, 'No encontré ese trabajo.');
    const gastos = j.gastos.length ? j.gastos.map((g) => `   • ${g.nombre}: ${cop(g.importeCOP)}`).join('\n') : '   ninguno';
    return [
      texto(
        `*${j.producto}*${j.cantidad > 1 ? ` (${j.cantidad} piezas)` : ''}${j.ilustrativo ? ' · ejemplo ilustrativo' : ''}\n📅 ${j.fecha}\n⏱️ ${duracion(j.minutos)}\n🛒 Gastos:\n${gastos}\n💵 Pago: ${cop(j.pagoCOP)}\n👉 ${cop(j.remuneracionHoraCOP)} por hora (meta ${cop(j.tarifaHoraCOP)})`,
      ),
      T.MENU,
    ];
  }

  /** Carga 3 trabajos FICTICIOS rotulados como ilustrativos, para mostrar la sugerencia de horas. */
  function cargarEjemplos(ctx: Ctx, user: Usuario): BotReply[] {
    for (const e of EJEMPLOS) {
      const r = calcularTrabajo({ pagoCOP: 150_000, gastosCOP: 30_000, minutos: e.minutos, tarifaHoraCOP: user.tarifaHoraCOP! });
      repo.saveJob(ctx.msg.from, {
        producto: e.producto,
        cantidad: 1,
        minutos: e.minutos,
        pagoCOP: 150_000,
        gastosCOP: 30_000,
        tarifaHoraCOP: user.tarifaHoraCOP!,
        remuneracionHoraCOP: r.remuneracionHoraCOP,
        cumplimientoPct: r.cumplimientoPct,
        estado: r.estado,
        ilustrativo: true,
        gastos: [{ nombre: 'Hilos y tela', categoria: 'material', importeCOP: 30_000 }],
      });
    }
    return irAlMenu(
      ctx,
      'Cargué 3 trabajos de *ejemplo ilustrativo* (ficticios): blusas calado de 10, 12 y 11 horas. Aparecen marcados «(Ej.)» en Mis trabajos.',
    );
  }

  // ───────────── Configuración ─────────────
  function cambiarTarifa(ctx: Ctx, user: Usuario): BotReply[] {
    const tarifa = leerTarifa(ctx.msg.text ?? '');
    if (!tarifa) return [texto(`${T.NO_ENTENDI}\n\n${T.PREGUNTA_TARIFA}`)];
    repo.updateUser(ctx.msg.from, { tarifaHoraCOP: tarifa });
    return irAlMenu(ctx, `Listo, ${user.nombre}: tu nueva meta es *${cop(tarifa)} por hora*.`);
  }

  async function descargar(msg: InboundMessage) {
    if (!msg.media || !deps.descargarMedia) throw new ExtractorError('config', 'Sin descarga de media');
    try {
      return await deps.descargarMedia(msg.media.id);
    } catch (e) {
      throw new ExtractorError('red', e instanceof Error ? e.message : String(e));
    }
  }

  return { handle };
}

/** «10 mil», «10 lucas», «10000», y «10» a secas = $10.000 (así se dice en Colombia). */
export function leerTarifa(t: string): number | null {
  let v = parseCOP(t);
  if (v === null || v <= 0) return null;
  if (v < 1000) v *= 1000;
  return v <= 1_000_000 ? v : null;
}
