// SPDX-License-Identifier: Apache-2.0

/** Repository helpers shared by every app's repos: context, ids, JSON columns, upsert, sync reads and writes. */
import type { Db, Row, SqlValue } from './db.js';

export interface RepoOptions {
  /** Injectable clock (epoch ms) for tests. */
  now?: () => number;
}

export interface Ctx {
  db: Db;
  now: () => number;
}

export function makeCtx(db: Db, opts: RepoOptions = {}): Ctx {
  return { db, now: opts.now ?? (() => Date.now()) };
}

let counter = 0;
/** Time-sortable random id (no crypto dependency; fine for local rows). */
export function newId(prefix = ''): string {
  const t = Date.now().toString(36).padStart(9, '0');
  const c = (counter++ % 1296).toString(36).padStart(2, '0');
  let r = '';
  for (let i = 0; i < 8; i++) r += Math.floor(Math.random() * 36).toString(36);
  return `${prefix}${t}${c}${r}`;
}

export const toJson = (v: unknown): string => JSON.stringify(v ?? null);
export function fromJson<T>(s: unknown, fallback: T): T {
  if (typeof s !== 'string') return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export const nn = <T>(v: T | null | undefined): T | undefined => (v == null ? undefined : v);
export const bool = (v: unknown): boolean => v === 1 || v === true;

/** Insert or update one row by id; stamps updated_at and clears deleted unless told otherwise. */
export async function upsert(ctx: Ctx, table: string, row: Record<string, SqlValue>): Promise<void> {
  const data: Record<string, SqlValue> = { deleted: 0, ...row, updated_at: ctx.now() };
  const cols = Object.keys(data);
  const sql =
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c}=excluded.${c}`).join(',')}`;
  await ctx.db.run(sql, cols.map((c) => data[c]));
}

export async function softDelete(ctx: Ctx, table: string, where: string, params: SqlValue[]): Promise<number> {
  const r = await ctx.db.run(`UPDATE ${table} SET deleted=1, updated_at=? WHERE deleted=0 AND ${where}`, [ctx.now(), ...params]);
  return r.changes;
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(',');
}

/** Rows (including soft-deleted) changed after `since`, for the blob sync. `tables` is the app's own sync table list. */
export async function changedSince(ctx: Ctx, since: number, tables: readonly string[]): Promise<Record<string, Row[]>> {
  const out: Record<string, Row[]> = {};
  for (const t of tables) {
    const rows = await ctx.db.all(`SELECT * FROM ${t} WHERE updated_at > ? ORDER BY updated_at, id`, [since]);
    if (rows.length) out[t] = rows;
  }
  return out;
}

const IDENT = /^[a-z_][a-z0-9_]*$/;

/**
 * Apply rows pulled from sync: last-writer-wins on updated_at. Remote data is untrusted, so the table
 * and every column name must be a plain lowercase identifier (`^[a-z_][a-z0-9_]*$`) or this throws
 * before anything is written.
 */
export async function applyRemote(ctx: Ctx, table: string, rows: Row[]): Promise<number> {
  if (!IDENT.test(table)) throw new Error(`applyRemote: invalid table name ${JSON.stringify(table)}`);
  for (const r of rows) {
    for (const c of Object.keys(r)) {
      if (!IDENT.test(c)) throw new Error(`applyRemote: invalid column name ${JSON.stringify(c)} for ${table}`);
    }
  }
  let applied = 0;
  for (const r of rows) {
    const cur = await ctx.db.get<{ updated_at: number }>(`SELECT updated_at FROM ${table} WHERE id=?`, [r.id as string]);
    if (cur && cur.updated_at >= (r.updated_at as number)) continue;
    const cols = Object.keys(r);
    await ctx.db.run(
      `INSERT INTO ${table} (${cols.join(',')}) VALUES (${placeholders(cols.length)}) ` +
        `ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c}=excluded.${c}`).join(',')}`,
      cols.map((c) => r[c] as SqlValue),
    );
    applied++;
  }
  return applied;
}

export const normalizeName = (s: string): string =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
