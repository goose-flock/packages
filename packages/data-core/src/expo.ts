// SPDX-License-Identifier: Apache-2.0

/** The on-device driver (expo-sqlite): WAL and foreign keys on, no migration. Works on Expo web where expo-sqlite does. */
import { withTransactions, type Db } from './db.js';

export async function openExpoDb(name: string): Promise<Db> {
  const SQLite = await import('expo-sqlite');
  const raw = await SQLite.openDatabaseAsync(name);
  await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  return withTransactions(
    {
      exec: (sql) => raw.execAsync(sql),
      run: async (sql, params = []) => ({ changes: (await raw.runAsync(sql, params)).changes }),
      all: (sql, params = []) => raw.getAllAsync(sql, params) as Promise<never>,
      get: async (sql, params = []) => ((await raw.getFirstAsync(sql, params)) ?? null) as never,
      close: () => raw.closeAsync(),
    },
    () => raw.execAsync('BEGIN'),
    () => raw.execAsync('COMMIT'),
    () => raw.execAsync('ROLLBACK'),
  );
}
