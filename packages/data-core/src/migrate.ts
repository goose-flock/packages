// SPDX-License-Identifier: Apache-2.0

/**
 * Versioned SQLite migrations on PRAGMA user_version. The migration list is always an argument:
 * nothing in this package knows an app's schema.
 *
 * Rules every app follows:
 *  - Never edit a shipped migration; append a new one.
 *  - Every synced table carries id (TEXT pk), updated_at (epoch ms) and deleted (0/1): paste
 *    `SYNC_COLUMNS` into the table definition.
 */
import type { Db } from './db.js';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/** Column definitions every synced table ends with (the blob sync pushes and pulls any row by these). */
export const SYNC_COLUMNS = `updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0`;

/** Throws unless the versions are 1, 2, 3, ... in order. */
export function checkMigrations(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(`migrations must be contiguous from 1: entry ${i} ("${m.name}") has version ${m.version}, expected ${i + 1}`);
    }
  });
}

/** Apply pending migrations, each in its own transaction; returns the schema version afterwards. */
export async function migrate(db: Db, migrations: readonly Migration[]): Promise<number> {
  checkMigrations(migrations);
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  let current = row?.user_version ?? 0;
  for (const m of migrations) {
    if (m.version <= current) continue;
    await db.transaction(async () => {
      await db.exec(m.sql);
      await db.exec(`PRAGMA user_version = ${m.version}`);
    });
    current = m.version;
  }
  return current;
}

/** Open a database with `open` and migrate it. Closes the database again when a migration fails. */
export async function openMigrated(open: () => Promise<Db>, migrations: readonly Migration[]): Promise<Db> {
  checkMigrations(migrations);
  const db = await open();
  try {
    await migrate(db, migrations);
  } catch (e) {
    await db.close().catch(() => undefined);
    throw e;
  }
  return db;
}
