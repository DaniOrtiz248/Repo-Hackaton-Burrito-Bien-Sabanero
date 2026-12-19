import type { DB } from './sqlite.js';

export type Usuario = {
  phone: string;
  nombre: string | null;
  tarifaHoraCOP: number | null;
  recargoPct: number;
  margenRegateoPct: number;
  /** null = todavía no ha respondido el aviso de privacidad. */
  consentAI: boolean | null;
};

export type Sesion = { state: string; data: Record<string, unknown> };

export type GastoGuardado = { nombre: string; categoria: string; importeCOP: number };

export type TrabajoNuevo = {
  producto: string;
  cantidad: number;
  minutos: number;
  pagoCOP: number;
  gastosCOP: number;
  tarifaHoraCOP: number;
  remuneracionHoraCOP: number;
  cumplimientoPct: number;
  estado: string;
  tecnica?: string | null;
  complejidad?: string | null;
  cobertura?: string | null;
  colores?: number | null;
  ilustrativo?: boolean;
  gastos: GastoGuardado[];
};

export type Trabajo = Omit<TrabajoNuevo, 'gastos'> & { id: number; fecha: string; gastos: GastoGuardado[] };

export type CotizacionNueva = {
  producto: string;
  cantidad: number;
  minutosEstimados: number;
  gastosCOP: number;
  tarifaHoraCOP: number;
  recargoPct: number;
  margenRegateoPct: number;
  pisoCOP: number;
  recomendadoCOP: number;
  abrirCOP: number;
  gastos: GastoGuardado[];
  /** Técnicas o detalles reconocidos (para la propuesta de valor). */
  tecnicas?: string[];
  /** id de WhatsApp de la foto de la pieza (no guardamos la foto, solo su id). */
  fotoMediaId?: string | null;
};

export type Cotizacion = CotizacionNueva & {
  id: number;
  fecha: string;
  plazo: string | null;
  precioFinalCOP: number | null;
  estado: string;
};

type FilaCotizacion = {
  id: number;
  fecha: string;
  producto: string;
  cantidad: number;
  minutos_estimados: number;
  gastos_cop: number;
  tarifa_hora_cop: number;
  recargo_pct: number;
  margen_regateo_pct: number;
  piso_cop: number;
  recomendado_cop: number;
  abrir_cop: number;
  precio_final_cop: number | null;
  plazo: string | null;
  estado: string;
  detalles: string | null;
  foto_media_id: string | null;
};

type FilaUsuario = {
  phone: string;
  nombre: string | null;
  tarifa_hora_cop: number | null;
  recargo_pct: number;
  margen_regateo_pct: number;
  consent_ai: number | null;
};

type FilaTrabajo = {
  id: number;
  fecha: string;
  producto: string;
  cantidad: number;
  minutos: number;
  pago_cop: number;
  gastos_cop: number;
  tarifa_hora_cop: number;
  remuneracion_hora_cop: number;
  cumplimiento_pct: number;
  estado: string;
  tecnica: string | null;
  complejidad: string | null;
  cobertura: string | null;
  colores: number | null;
  ilustrativo: number;
};

export function createRepo(db: DB) {
  const q = {
    getUser: db.prepare<[string], FilaUsuario>('SELECT * FROM users WHERE phone = ?'),
    insertUser: db.prepare('INSERT OR IGNORE INTO users (phone) VALUES (?)'),
    getSession: db.prepare<[string], { state: string; data_json: string }>('SELECT state, data_json FROM sessions WHERE phone = ?'),
    setSession: db.prepare(
      `INSERT INTO sessions (phone, state, data_json, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(phone) DO UPDATE SET state = excluded.state, data_json = excluded.data_json, updated_at = excluded.updated_at`,
    ),
    insertJob: db.prepare(
      `INSERT INTO jobs (phone, producto, cantidad, minutos, pago_cop, gastos_cop, tarifa_hora_cop,
         remuneracion_hora_cop, cumplimiento_pct, estado, tecnica, complejidad, cobertura, colores, ilustrativo)
       VALUES (@phone, @producto, @cantidad, @minutos, @pagoCOP, @gastosCOP, @tarifaHoraCOP,
         @remuneracionHoraCOP, @cumplimientoPct, @estado, @tecnica, @complejidad, @cobertura, @colores, @ilustrativo)`,
    ),
    insertExpense: db.prepare('INSERT INTO expenses (job_id, nombre, categoria, importe_cop) VALUES (?, ?, ?, ?)'),
    listJobs: db.prepare<[string, number], FilaTrabajo>('SELECT * FROM jobs WHERE phone = ? ORDER BY id DESC LIMIT ?'),
    getJob: db.prepare<[string, number], FilaTrabajo>('SELECT * FROM jobs WHERE phone = ? AND id = ?'),
    insertQuote: db.prepare(
      `INSERT INTO quotes (phone, producto, cantidad, minutos_estimados, gastos_cop, tarifa_hora_cop, recargo_pct,
         margen_regateo_pct, piso_cop, recomendado_cop, abrir_cop, detalles, foto_media_id)
       VALUES (@phone, @producto, @cantidad, @minutosEstimados, @gastosCOP, @tarifaHoraCOP, @recargoPct,
         @margenRegateoPct, @pisoCOP, @recomendadoCOP, @abrirCOP, @detalles, @fotoMediaId)`,
    ),
    insertQuoteExpense: db.prepare('INSERT INTO expenses (quote_id, nombre, categoria, importe_cop) VALUES (?, ?, ?, ?)'),
    getQuote: db.prepare<[string, number], FilaCotizacion>('SELECT * FROM quotes WHERE phone = ? AND id = ?'),
    quoteExpenses: db.prepare<[number], { nombre: string; categoria: string; importe_cop: number }>(
      'SELECT nombre, categoria, importe_cop FROM expenses WHERE quote_id = ? ORDER BY id',
    ),
    expensesOf: db.prepare<[number], { nombre: string; categoria: string; importe_cop: number }>(
      'SELECT nombre, categoria, importe_cop FROM expenses WHERE job_id = ? ORDER BY id',
    ),
  };

  const aTrabajo = (f: FilaTrabajo): Trabajo => ({
    id: f.id,
    fecha: f.fecha,
    producto: f.producto,
    cantidad: f.cantidad,
    minutos: f.minutos,
    pagoCOP: f.pago_cop,
    gastosCOP: f.gastos_cop,
    tarifaHoraCOP: f.tarifa_hora_cop,
    remuneracionHoraCOP: f.remuneracion_hora_cop,
    cumplimientoPct: f.cumplimiento_pct,
    estado: f.estado,
    tecnica: f.tecnica,
    complejidad: f.complejidad,
    cobertura: f.cobertura,
    colores: f.colores,
    ilustrativo: f.ilustrativo === 1,
    gastos: q.expensesOf.all(f.id).map((g) => ({ nombre: g.nombre, categoria: g.categoria, importeCOP: g.importe_cop })),
  });

  const columnas: Record<string, string> = {
    nombre: 'nombre',
    tarifaHoraCOP: 'tarifa_hora_cop',
    recargoPct: 'recargo_pct',
    margenRegateoPct: 'margen_regateo_pct',
    consentAI: 'consent_ai',
  };

  return {
    getUser(phone: string): Usuario | null {
      const f = q.getUser.get(phone);
      if (!f) return null;
      return {
        phone: f.phone,
        nombre: f.nombre,
        tarifaHoraCOP: f.tarifa_hora_cop,
        recargoPct: f.recargo_pct,
        margenRegateoPct: f.margen_regateo_pct,
        consentAI: f.consent_ai === null ? null : f.consent_ai === 1,
      };
    },

    updateUser(phone: string, patch: Partial<Omit<Usuario, 'phone'>>): void {
      q.insertUser.run(phone);
      for (const [k, v] of Object.entries(patch)) {
        const col = columnas[k];
        if (!col) continue;
        const valor = typeof v === 'boolean' ? (v ? 1 : 0) : v;
        db.prepare(`UPDATE users SET ${col} = ? WHERE phone = ?`).run(valor, phone);
      }
    },

    getSession(phone: string): Sesion | null {
      const f = q.getSession.get(phone);
      return f ? { state: f.state, data: JSON.parse(f.data_json) as Record<string, unknown> } : null;
    },

    setSession(phone: string, state: string, data: Record<string, unknown> = {}): void {
      q.setSession.run(phone, state, JSON.stringify(data));
    },

    saveJob(phone: string, t: TrabajoNuevo): number {
      return db.transaction(() => {
        const { lastInsertRowid } = q.insertJob.run({
          phone,
          ...t,
          tecnica: t.tecnica ?? null,
          complejidad: t.complejidad ?? null,
          cobertura: t.cobertura ?? null,
          colores: t.colores ?? null,
          ilustrativo: t.ilustrativo ? 1 : 0,
        });
        const id = Number(lastInsertRowid);
        for (const g of t.gastos) q.insertExpense.run(id, g.nombre, g.categoria, g.importeCOP);
        return id;
      })();
    },

    listJobs(phone: string, limit = 10): Trabajo[] {
      return q.listJobs.all(phone, limit).map(aTrabajo);
    },

    getJob(phone: string, id: number): Trabajo | null {
      const f = q.getJob.get(phone, id);
      return f ? aTrabajo(f) : null;
    },

    saveQuote(phone: string, c: CotizacionNueva): number {
      return db.transaction(() => {
        const { gastos: _g, tecnicas, ...fila } = c;
        const { lastInsertRowid } = q.insertQuote.run({
          phone,
          ...fila,
          fotoMediaId: fila.fotoMediaId ?? null,
          detalles: JSON.stringify(tecnicas ?? []),
        });
        const id = Number(lastInsertRowid);
        for (const g of c.gastos) q.insertQuoteExpense.run(id, g.nombre, g.categoria, g.importeCOP);
        return id;
      })();
    },

    getQuote(phone: string, id: number): Cotizacion | null {
      const f = q.getQuote.get(phone, id);
      if (!f) return null;
      return {
        id: f.id,
        fecha: f.fecha,
        producto: f.producto,
        cantidad: f.cantidad,
        minutosEstimados: f.minutos_estimados,
        gastosCOP: f.gastos_cop,
        tarifaHoraCOP: f.tarifa_hora_cop,
        recargoPct: f.recargo_pct,
        margenRegateoPct: f.margen_regateo_pct,
        pisoCOP: f.piso_cop,
        recomendadoCOP: f.recomendado_cop,
        abrirCOP: f.abrir_cop,
        precioFinalCOP: f.precio_final_cop,
        plazo: f.plazo,
        estado: f.estado,
        tecnicas: f.detalles ? (JSON.parse(f.detalles) as string[]) : [],
        fotoMediaId: f.foto_media_id,
        gastos: q.quoteExpenses.all(f.id).map((g) => ({ nombre: g.nombre, categoria: g.categoria, importeCOP: g.importe_cop })),
      };
    },

    updateQuote(phone: string, id: number, patch: { plazo?: string; estado?: string; precioFinalCOP?: number; fotoMediaId?: string }): void {
      if (patch.fotoMediaId !== undefined)
        db.prepare('UPDATE quotes SET foto_media_id = ? WHERE phone = ? AND id = ?').run(patch.fotoMediaId, phone, id);
      if (patch.plazo !== undefined) db.prepare('UPDATE quotes SET plazo = ? WHERE phone = ? AND id = ?').run(patch.plazo, phone, id);
      if (patch.estado !== undefined) db.prepare('UPDATE quotes SET estado = ? WHERE phone = ? AND id = ?').run(patch.estado, phone, id);
      if (patch.precioFinalCOP !== undefined)
        db.prepare('UPDATE quotes SET precio_final_cop = ? WHERE phone = ? AND id = ?').run(patch.precioFinalCOP, phone, id);
    },

    /** Borra todo lo de esta persona (derecho a eliminar sus datos). */
    deleteUserData(phone: string): void {
      db.transaction(() => {
        db.prepare('DELETE FROM jobs WHERE phone = ?').run(phone);
        db.prepare('DELETE FROM quotes WHERE phone = ?').run(phone);
        db.prepare('DELETE FROM sessions WHERE phone = ?').run(phone);
        db.prepare('DELETE FROM users WHERE phone = ?').run(phone);
      })();
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;
