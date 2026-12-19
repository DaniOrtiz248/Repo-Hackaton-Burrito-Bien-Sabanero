import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const MIGRACION = `
CREATE TABLE IF NOT EXISTS users (
  phone               TEXT PRIMARY KEY,
  nombre              TEXT,
  tarifa_hora_cop     INTEGER,
  recargo_pct         INTEGER NOT NULL DEFAULT 10,
  margen_regateo_pct  INTEGER NOT NULL DEFAULT 15,
  consent_ai          INTEGER,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  phone       TEXT PRIMARY KEY,
  state       TEXT NOT NULL,
  data_json   TEXT NOT NULL DEFAULT '{}',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS jobs (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  phone                  TEXT NOT NULL,
  fecha                  TEXT NOT NULL DEFAULT (date('now', 'localtime')),
  producto               TEXT NOT NULL,
  cantidad               INTEGER NOT NULL,
  minutos                INTEGER NOT NULL,
  pago_cop               INTEGER NOT NULL,
  gastos_cop             INTEGER NOT NULL,
  tarifa_hora_cop        INTEGER NOT NULL,
  remuneracion_hora_cop  REAL NOT NULL,
  cumplimiento_pct       REAL NOT NULL,
  estado                 TEXT NOT NULL,
  tecnica                TEXT,
  complejidad            TEXT,
  cobertura              TEXT,
  colores                INTEGER,
  ilustrativo            INTEGER NOT NULL DEFAULT 0,
  created_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS jobs_phone ON jobs(phone, id DESC);

CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id       INTEGER REFERENCES jobs(id) ON DELETE CASCADE,
  quote_id     INTEGER REFERENCES quotes(id) ON DELETE CASCADE,
  nombre       TEXT NOT NULL,
  categoria    TEXT NOT NULL,
  importe_cop  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  phone                TEXT NOT NULL,
  fecha                TEXT NOT NULL DEFAULT (date('now', 'localtime')),
  producto             TEXT NOT NULL,
  cantidad             INTEGER NOT NULL,
  minutos_estimados    INTEGER NOT NULL,
  gastos_cop           INTEGER NOT NULL,
  tarifa_hora_cop      INTEGER NOT NULL,
  recargo_pct          INTEGER NOT NULL,
  margen_regateo_pct   INTEGER NOT NULL,
  piso_cop             INTEGER NOT NULL,
  recomendado_cop      INTEGER NOT NULL,
  abrir_cop            INTEGER NOT NULL,
  precio_final_cop     INTEGER,
  plazo                TEXT,
  estado               TEXT NOT NULL DEFAULT 'borrador',
  created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export type DB = Database.Database;

/** Abre (o crea) la base local. Usa ':memory:' en pruebas. */
export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(MIGRACION);
  // Columnas agregadas después de la primera versión (bases ya creadas).
  const cols = db.prepare<[], { name: string }>('PRAGMA table_info(quotes)').all().map((c) => c.name);
  if (!cols.includes('detalles')) db.exec('ALTER TABLE quotes ADD COLUMN detalles TEXT');
  if (!cols.includes('foto_media_id')) db.exec('ALTER TABLE quotes ADD COLUMN foto_media_id TEXT');
  return db;
}
