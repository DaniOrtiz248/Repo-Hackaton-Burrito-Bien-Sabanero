// Máquina de estados de la conversación. Devuelve respuestas abstractas (BotReply):
// no sabe nada de WhatsApp, así que también corre en pruebas y en el simulador de consola.
import type { BotReply, InboundMessage } from '../types.js';
import type { Repo, Usuario } from '../db/repo.js';
import { ExtractorError, type Extractor } from '../ai/extractor.js';
import { calcularTrabajo, EntradaInvalida } from '../engine/calc.js';
import { cop, duracion } from '../engine/format.js';
import { esSi, normalizar, parseCOP } from './entender.js';
import {
  aExtraccion,
  borradorVacio,
  corregirLocal,
  desdeExtraccion,
  gastosPropios,
  pendiente,
  relatoLocal,
  responderLocal,
  unir,
  type Borrador,
  type Campo,
} from './borrador.js';
import * as T from './copy.js';

export type BotDeps = {
  repo: Repo;
  /** null = sin clave de Gemini: el bot funciona en modo guiado. */
  extractor: Extractor | null;
  descargarMedia?: (mediaId: string) => Promise<{ data: Buffer; mimeType: string }>;
};

type Avisar = (reply: BotReply) => Promise<unknown>;
type Ctx = { msg: InboundMessage; user: Usuario | null; state: string; data: Record<string, unknown>; avisar: Avisar };

const texto = (s: string): BotReply => ({ type: 'text', body: s });

const MOTIVO: Record<string, string> = {
  cuota: 'la IA está con mucha demanda',
  red: 'no tengo conexión con la IA',
  formato: 'no pude leer bien ese mensaje',
  config: 'la IA no está configurada',
};

export function createBot(deps: BotDeps) {
  const { repo } = deps;

  const usaIA = (u: Usuario | null) => !!deps.extractor && u?.consentAI === true;
  const listo = (u: Usuario | null): u is Usuario => !!u && u.consentAI !== null && !!u.nombre && !!u.tarifaHoraCOP;

  async function handle(msg: InboundMessage, avisar: Avisar = async () => undefined): Promise<BotReply[]> {
    const user = repo.getUser(msg.from);
    const ses = repo.getSession(msg.from);
    const ctx: Ctx = { msg, user, state: ses?.state ?? 'nuevo', data: ses?.data ?? {}, avisar };

    if (msg.kind === 'unsupported') return [texto('Por ahora entiendo texto, audios y fotos 🙏')];

    if (!listo(user) || ctx.state.startsWith('onb.')) return onboarding(ctx);

    const global = comandoGlobal(ctx, user);
    if (global) return global;

    if (msg.kind === 'button' || msg.kind === 'list') return boton(ctx, user, msg.replyId ?? '');

    switch (ctx.state) {
      case 'gane.relato':
        return recibirRelato(ctx, user);
      case 'gane.pregunta':
        return responderPregunta(ctx, user);
      case 'gane.confirmar':
      case 'gane.corregir':
        return corregir(ctx, user);
      case 'cfg.tarifa':
        return cambiarTarifa(ctx, user);
      default:
        return enMenu(ctx, user);
    }
  }

  // ───────────── Primera vez ─────────────
  function onboarding(ctx: Ctx): BotReply[] {
    const { msg } = ctx;
    const t = msg.text?.trim() ?? '';
    const id = msg.replyId ?? '';

    switch (ctx.state) {
      case 'onb.consent': {
        const si = id === 'consent.si' || (msg.kind === 'text' && esSi(t));
        const no = id === 'consent.no' || /sin ia|^no\b/.test(normalizar(t));
        if (!si && !no) return [T.BIENVENIDA[1]!];
        repo.updateUser(msg.from, { consentAI: si });
        repo.setSession(msg.from, 'onb.nombre');
        const extra = si ? '' : 'Listo, trabajo sin IA ✍️\n\n';
        return [
          texto(
            msg.profileName
              ? `${extra}¿Te llamo *${msg.profileName}*? Responde «sí» o escríbeme cómo quieres que te llame.`
              : `${extra}¿Cómo te llamo?`,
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
    if (/^(mi tarifa|cambiar tarifa|tarifa)$/.test(n)) {
      repo.setSession(ctx.msg.from, 'cfg.tarifa');
      return [texto(`Tu meta actual es ${cop(user.tarifaHoraCOP!)} por hora.\n\n${T.PREGUNTA_TARIFA}`)];
    }
    if (/^borrar mis datos$/.test(n)) {
      return [
        {
          type: 'buttons',
          body: '¿Seguro? Voy a borrar tu nombre, tu tarifa y todos tus trabajos. *No se puede deshacer.*',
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
    if (id === 'menu.gane') return empezarGane(ctx, user);
    if (id === 'menu.cotizar')
      return irAlMenu(ctx, 'La cotización con rango para regatear la estamos terminando de bordar 🧵 Muy pronto.');
    if (id === 'menu.trabajos') return misTrabajos(ctx);
    if (id.startsWith('job.')) return detalleTrabajo(ctx, Number(id.slice(4)));
    if (id === 'borrar.si') {
      repo.deleteUserData(ctx.msg.from);
      return [texto('Listo, borré todos tus datos. Si me vuelves a escribir empezamos de cero. 🌸')];
    }
    if (id === 'borrar.no') return irAlMenu(ctx, 'Perfecto, no borré nada.');

    if (ctx.state === 'gane.confirmar' || ctx.state === 'gane.corregir') {
      const b = ctx.data.b as Borrador;
      if (id === 'gane.ok') return finalizarGane(ctx, user, b);
      if (id === 'gane.corregir') {
        repo.setSession(ctx.msg.from, 'gane.corregir', { b });
        return [texto(T.PEDIR_CORRECCION)];
      }
      if (id === 'gane.cancelar') return irAlMenu(ctx, 'Listo, no guardé nada.');
    }
    return irAlMenu(ctx, 'Ese botón ya no está activo.');
  }

  // ───────────── Menú ─────────────
  async function enMenu(ctx: Ctx, user: Usuario): Promise<BotReply[]> {
    const { msg } = ctx;
    // Un audio o una foto desde el menú se toma como el relato de un trabajo terminado.
    if (msg.kind === 'audio' || msg.kind === 'image') return recibirRelato(ctx, user);

    const n = normalizar(msg.text ?? '');
    if (/\b(gane|ganancia|cuanto me quedo)\b/.test(n)) return empezarGane(ctx, user);
    if (/\b(cotiz|cuanto cobro|cuanto cobrar)/.test(n)) return boton(ctx, user, 'menu.cotizar');
    if (/\b(trabajos|historial)\b/.test(n)) return misTrabajos(ctx);
    // Si parece un relato (trae tiempo o plata), se procesa directo.
    if (/\b(hora|dia|tarde|demore|gaste|pagaron|mil|lucas)/.test(n) && n.length > 25) return recibirRelato(ctx, user);

    const saludo = /^(hola|buenas|buenos|buen dia|hey|ola)/.test(n) ? `¡Hola, ${user.nombre}! 🌸` : undefined;
    return irAlMenu(ctx, saludo);
  }

  // ───────────── ¿Cuánto gané? ─────────────
  function empezarGane(ctx: Ctx, user: Usuario): BotReply[] {
    if (usaIA(user)) {
      repo.setSession(ctx.msg.from, 'gane.relato');
      return [texto(T.PEDIR_RELATO)];
    }
    return avanzar(ctx, borradorVacio(), 'Vamos paso a paso ✍️');
  }

  async function recibirRelato(ctx: Ctx, user: Usuario): Promise<BotReply[]> {
    const { msg } = ctx;
    const t = msg.text?.trim() ?? '';
    const conMedia = msg.kind === 'audio' || msg.kind === 'image';

    if (!usaIA(user)) {
      if (conMedia) return [texto(T.SIN_IA_AUDIO)];
      return avanzar(ctx, relatoLocal(t));
    }

    await ctx.avisar(texto(msg.kind === 'audio' ? 'Escuchando tu audio… 🎧' : 'Estoy revisando… ⏳'));
    try {
      const media = conMedia ? await descargar(msg) : undefined;
      const e = await deps.extractor!.extract({ modo: 'trabajo_terminado', etapa: 'captura', texto: t || undefined, media });
      return avanzar(ctx, desdeExtraccion(e, t || undefined));
    } catch (e) {
      const motivo = e instanceof ExtractorError ? MOTIVO[e.motivo] : 'algo falló';
      if (conMedia) {
        repo.setSession(msg.from, 'gane.relato');
        return [texto(`Uy, ${motivo} y no pude ${msg.kind === 'audio' ? 'escuchar el audio' : 'ver la foto'} 🙏 ¿Me lo escribes?`)];
      }
      return avanzar(ctx, relatoLocal(t), `Uy, ${motivo}. No te preocupes: te pregunto paso a paso.`);
    }
  }

  async function responderPregunta(ctx: Ctx, user: Usuario): Promise<BotReply[]> {
    const b = ctx.data.b as Borrador;
    const campo = ctx.data.campo as Campo;
    const t = ctx.msg.text?.trim() ?? '';

    if (ctx.msg.kind === 'text') {
      const local = responderLocal(b, campo, t);
      if (local) return avanzar(ctx, local);
    }
    if (usaIA(user)) {
      const nuevo = await conIA(ctx, b);
      if (nuevo) {
        const sigue = pendiente(nuevo);
        if (sigue?.campo === campo) return [texto(`${T.NO_ENTENDI}\n\n${sigue.pregunta}`)];
        return avanzar(ctx, nuevo);
      }
    } else if (ctx.msg.kind !== 'text') return [texto(T.SIN_IA_AUDIO)];

    return [texto(`${T.NO_ENTENDI}\n\n${pendiente(b)?.pregunta ?? ''}`)];
  }

  async function corregir(ctx: Ctx, user: Usuario): Promise<BotReply[]> {
    const b = ctx.data.b as Borrador;
    if (ctx.msg.kind === 'text' && esSi(ctx.msg.text ?? '') && ctx.state === 'gane.confirmar') return finalizarGane(ctx, user, b);

    let nuevo: Borrador | null = null;
    if (ctx.msg.kind === 'text') nuevo = corregirLocal(b, ctx.msg.text ?? '');
    if (!nuevo && usaIA(user)) nuevo = await conIA(ctx, b);
    if (!nuevo) {
      repo.setSession(ctx.msg.from, 'gane.corregir', { b });
      return [texto(`${T.NO_ENTENDI}\n\n${T.PEDIR_CORRECCION}`)];
    }
    return avanzar(ctx, nuevo);
  }

  /** Pide a la IA actualizar el borrador con la respuesta (texto o audio). null si falla. */
  async function conIA(ctx: Ctx, b: Borrador): Promise<Borrador | null> {
    try {
      const media = ctx.msg.kind === 'audio' || ctx.msg.kind === 'image' ? await descargar(ctx.msg) : undefined;
      if (media) await ctx.avisar(texto('Escuchando… 🎧'));
      const p = ctx.state === 'gane.pregunta' ? pendiente(b) : null;
      const e = await deps.extractor!.extract({
        modo: 'trabajo_terminado',
        etapa: p ? 'captura' : 'correccion',
        campoPendiente: p?.campo ?? null,
        preguntaAnterior: p?.pregunta ?? null,
        texto: ctx.msg.text?.trim() || undefined,
        media,
        borrador: aExtraccion(b),
      });
      return unir(b, desdeExtraccion(e));
    } catch {
      return null;
    }
  }

  /** Pregunta lo que falta o, si está completo, muestra el resumen para confirmar. */
  function avanzar(ctx: Ctx, b: Borrador, antes?: string): BotReply[] {
    const out: BotReply[] = antes ? [texto(antes)] : [];
    const p = pendiente(b);
    if (p) {
      repo.setSession(ctx.msg.from, 'gane.pregunta', { b, campo: p.campo });
      out.push(texto(p.pregunta));
      return out;
    }
    repo.setSession(ctx.msg.from, 'gane.confirmar', { b });
    out.push(T.botonesConfirmar(T.resumen(b)));
    return out;
  }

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
