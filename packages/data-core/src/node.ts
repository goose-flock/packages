// SPDX-License-Identifier: Apache-2.0

/** In-memory database on node:sqlite (Node 22+), for tests only. Never bundle this into an app. */
import { withTransactions, type Db, type Row, type SqlValue } from './db.js';

interface NodeSqlite {
  exec(sql: string): void;
  close(): void;
  prepare(sql: string): {
    run(...p: SqlValue[]): { changes: number | bigint };
    all(...p: SqlValue[]): unknown[];
    get(...p: SqlValue[]): unknown;
  };
}

export async function openNodeMemoryDb(): Promise<Db> {
  const mod = (
    process as unknown as { getBuiltinModule(id: string): { DatabaseSync: new (p: string) => NodeSqlite } }
  ).getBuiltinModule('node:sqlite');
  const raw = new mod.DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  const plain = (r: unknown) => ({ ...(r as Row) });
  return withTransactions(
    {
      exec: async (sql) => void raw.exec(sql),
      run: async (sql, params = []) => ({ changes: Number(raw.prepare(sql).run(...params).changes) }),
      all: async (sql, params = []) => raw.prepare(sql).all(...params).map(plain) as never,
      get: async (sql, params = []) => {
        const r = raw.prepare(sql).get(...params);
        return (r ? plain(r) : null) as never;
      },
      close: async () => raw.close(),
    },
    async () => raw.exec('BEGIN'),
    async () => raw.exec('COMMIT'),
    async () => raw.exec('ROLLBACK'),
  );
}
