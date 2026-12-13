/**
 * Database: always PostgreSQL.
 *
 *  - DATABASE_URL set (e.g. a free Neon database)  -> real Postgres over the network.  Use this on Vercel.
 *  - DATABASE_URL empty                             -> PGlite: a full Postgres that runs inside Node
 *                                                      and saves to ./.data/pglite. Zero setup locally.
 *  - DATABASE_URL = "memory://"                     -> PGlite in memory (used by tests).
 *
 * Analogy: the same register book, either kept in a bank locker (Neon) or in your drawer (PGlite).
 * The code writes plain SQL and doesn't care which.
 *
 * Why not keep SQLite? On Vercel the disk is wiped between requests, so data must live in a
 * database server. Postgres is free on Neon and works identically locally via PGlite.
 */
import { config } from "./config";

export type Row = Record<string, any>;

export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Db extends Queryable {
  kind: "postgres" | "pglite";
  /** Run inside a transaction (all or nothing). */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** Run a query in a READ ONLY transaction with a time limit (used by "Ask your books"). */
  readOnly<T = Row>(sql: string, params?: unknown[], timeoutMs?: number): Promise<{ rows: T[]; fields: string[] }>;
  close(): Promise<void>;
}

// Postgres type ids (OIDs) we convert: NUMERIC -> number, INT8 (count) -> number, DATE -> "YYYY-MM-DD"
const NUMERIC = 1700, INT8 = 20, DATE = 1082, TIMESTAMPTZ = 1184, TIMESTAMP = 1114;
const toIso = (v: string) => new Date(v.includes("T") || v.includes("+") ? v : v + "Z").toISOString();

async function makePg(url: string): Promise<Db> {
  const pg = await import("pg");
  const types = pg.default.types;
  types.setTypeParser(NUMERIC, (v: string) => parseFloat(v));
  types.setTypeParser(INT8, (v: string) => parseInt(v, 10));
  types.setTypeParser(DATE, (v: string) => v);
  types.setTypeParser(TIMESTAMPTZ, (v: string) => toIso(v));
  types.setTypeParser(TIMESTAMP, (v: string) => toIso(v));
  const needsSsl = /sslmode=require|neon\.tech|supabase|render\.com/.test(url);
  const pool = new pg.default.Pool({
    connectionString: url,
    max: 3, // serverless: keep few connections; use Neon's "-pooler" URL
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    idleTimeoutMillis: 10_000,
  });
  return {
    kind: "postgres",
    async query(sql, params = []) {
      return (await pool.query(sql, params as unknown[])).rows;
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn({ query: async (s, p = []) => (await client.query(s, p as unknown[])).rows });
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
    async readOnly(sql, params = [], timeoutMs = 5000) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN READ ONLY");
        await client.query(`SET LOCAL statement_timeout = ${Math.floor(timeoutMs)}`);
        const res = await client.query(sql, params as unknown[]);
        return { rows: res.rows, fields: res.fields.map((f) => f.name) };
      } finally {
        await client.query("ROLLBACK").catch(() => {});
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function makePglite(dir: string | undefined): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) {
    const fs = await import("fs");
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new PGlite(dir);
  // Make PGlite's values look exactly like the pg driver's above (numbers, "YYYY-MM-DD", ISO timestamps).
  const fix = (res: { rows: any[]; fields: { name: string; dataTypeID: number }[] }) => {
    const conv = res.fields.filter((f) => [NUMERIC, INT8, DATE, TIMESTAMPTZ, TIMESTAMP].includes(f.dataTypeID));
    if (conv.length) {
      for (const row of res.rows) {
        for (const f of conv) {
          const v = row[f.name];
          if (v === null || v === undefined) continue;
          if (f.dataTypeID === NUMERIC || f.dataTypeID === INT8) row[f.name] = Number(v);
          else if (f.dataTypeID === DATE) row[f.name] = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
          else row[f.name] = v instanceof Date ? v.toISOString() : toIso(String(v));
        }
      }
    }
    return res.rows;
  };
  // PGlite is a single connection: queue work so transactions never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };
  return {
    kind: "pglite",
    query: (sql, params = []) => serial(async () => fix((await db.query(sql, params as unknown[])) as any)),
    tx: (fn) => serial(() => db.transaction(async (t) => fn({ query: async (s, p = []) => fix((await t.query(s, p as unknown[])) as any) }))),
    readOnly: (sql, params = []) =>
      serial(async () => {
        let out: { rows: any[]; fields: string[] } = { rows: [], fields: [] };
        await db.transaction(async (t) => {
          await t.query("SET TRANSACTION READ ONLY");
          const res = await t.query(sql, params as unknown[]);
          out = { rows: fix(res as any), fields: res.fields.map((f) => f.name) };
          await t.rollback();
        });
        return out;
      }),
    close: () => db.close(),
  };
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'queued',           -- queued | processing | approved | needs_review | rejected | failed
  source TEXT NOT NULL DEFAULT 'upload',           -- upload | email
  original_filename TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  vendor_name TEXT, vendor_gstin TEXT, buyer_name TEXT, buyer_gstin TEXT,
  invoice_number TEXT, invoice_date DATE,
  subtotal NUMERIC(14,2), cgst NUMERIC(14,2) NOT NULL DEFAULT 0, sgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst NUMERIC(14,2) NOT NULL DEFAULT 0, total NUMERIC(14,2),
  extraction_method TEXT, issues JSONB NOT NULL DEFAULT '[]', notes JSONB, raw_llm_json JSONB, error TEXT,
  duplicate_of INTEGER, attempts INTEGER NOT NULL DEFAULT 0, processing_started_at TIMESTAMPTZ,
  tally_exported_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), processed_at TIMESTAMPTZ, reviewed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS invoices_vendor ON invoices(vendor_gstin, invoice_number);
CREATE INDEX IF NOT EXISTS invoices_hash ON invoices(file_hash);

-- PDF bytes live in their own table so list queries stay light (and Postgres is the only storage needed)
CREATE TABLE IF NOT EXISTS invoice_files (
  invoice_id INTEGER PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  data BYTEA NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id SERIAL PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL, hsn_code TEXT,
  qty NUMERIC(14,3) NOT NULL, rate NUMERIC(14,2) NOT NULL, amount NUMERIC(14,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS items_invoice ON invoice_items(invoice_id);

CREATE TABLE IF NOT EXISTS vendors (
  id SERIAL PRIMARY KEY, gstin TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  invoice_count INTEGER NOT NULL DEFAULT 0, last_seen TIMESTAMPTZ NOT NULL DEFAULT now(), tally_ledger TEXT
);

CREATE TABLE IF NOT EXISTS corrections (
  id SERIAL PRIMARY KEY, vendor_gstin TEXT, field TEXT NOT NULL, wrong_value TEXT, right_value TEXT,
  invoice_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS corrections_vendor ON corrections(vendor_gstin);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB);

CREATE TABLE IF NOT EXISTS recon_runs (
  id SERIAL PRIMARY KEY, filename TEXT NOT NULL, period TEXT NOT NULL,
  summary JSONB NOT NULL, rows JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

declare global {
  // Survives hot reloads in dev and is reused across requests on a warm serverless instance
  // eslint-disable-next-line no-var
  var __bahiDb: Promise<Db> | undefined;
}

async function connect(): Promise<Db> {
  const url = config().databaseUrl;
  const db = url && url !== "memory://" ? await makePg(url) : await makePglite(url === "memory://" ? undefined : config().localDbDir);
  for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) await db.query(stmt);
  return db;
}

export function getDb(): Promise<Db> {
  if (!globalThis.__bahiDb) {
    globalThis.__bahiDb = connect().catch((e) => {
      globalThis.__bahiDb = undefined;
      throw e;
    });
  }
  return globalThis.__bahiDb;
}

/** Tests: start again with an empty database. */
export async function resetDbForTests() {
  if (config().databaseUrl && config().databaseUrl !== "memory://") {
    // Real Postgres (TEST_DATABASE_URL): keep the connection, empty every table
    const db = await getDb();
    await db.query("TRUNCATE invoices, invoice_files, invoice_items, vendors, corrections, settings, recon_runs RESTART IDENTITY CASCADE");
    return db;
  }
  if (globalThis.__bahiDb) await (await globalThis.__bahiDb).close().catch(() => {});
  globalThis.__bahiDb = undefined;
  return getDb();
}
