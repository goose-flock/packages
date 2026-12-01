// SPDX-License-Identifier: Apache-2.0

/**
 * The database contract: a tiny async adapter interface. Drivers (expo-sqlite, node:sqlite, a future
 * web driver) implement `DbBase`; `withTransactions` adds serialised, nesting-safe transactions.
 */

export type SqlValue = string | number | null;
export type Row = Record<string, unknown>;

export interface Db {
  /** Run several statements, no parameters. */
  exec(sql: string): Promise<void>;
  /** Run one write statement. */
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  all<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
  get<T = Row>(sql: string, params?: SqlValue[]): Promise<T | null>;
  /**
   * Run fn in a transaction; rolls back when it throws.
   *
   * Transactions share ONE connection and carry no handle, so a call made while another transaction is
   * open JOINS it, whether it is nested inside it or comes from an unrelated async flow. Its writes then
   * commit or roll back with the outer transaction. Rules for callers:
   *  - Keep transactions short and do not await slow things (network, user input) inside one.
   *  - A write that must not be lost if some other flow's transaction fails belongs outside a transaction
   *    (a single statement is atomic on its own) or must be queued until the other flow is done.
   * Calls made while no transaction is open are queued and run one after the other.
   */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** What a driver implements: everything except transactions. */
export type DbBase = Omit<Db, 'transaction'>;

/** Serialises transactions on top of a base adapter (single connection). */
export function withTransactions(
  base: DbBase,
  begin: () => Promise<void>,
  commit: () => Promise<void>,
  rollback: () => Promise<void>,
): Db {
  let depth = 0;
  let chain: Promise<unknown> = Promise.resolve();
  const db: Db = {
    ...base,
    transaction<T>(fn: () => Promise<T>): Promise<T> {
      if (depth > 0) return fn();
      const next = chain.then(async () => {
        await begin();
        depth++;
        try {
          const out = await fn();
          await commit();
          return out;
        } catch (e) {
          await rollback();
          throw e;
        } finally {
          depth--;
        }
      });
      chain = next.catch(() => undefined);
      return next;
    },
  };
  return db;
}
