// SPDX-License-Identifier: Apache-2.0

/** Test helpers for apps and drivers. Imports vitest, so only import this from test code. */
import { describe, expect, it } from 'vitest';
import type { Db } from './db.js';

/** A clock that returns `start`, `start + step`, `start + 2 * step`, ... on every call. Pass it as `RepoOptions.now`. */
export function fakeClock(start = 1_000, step = 1): () => number {
  let t = start - step;
  return () => (t += step);
}

/**
 * Conformance suite for a driver: exec / run / all / get, rollback, nested join, serialised
 * transactions. `open` must return a fresh empty database each time. A new driver (a web one, say)
 * implements `DbBase`, wraps it with `withTransactions`, and passes this.
 */
export function describeDriver(open: () => Promise<Db>, name = 'driver'): void {
  describe(`driver conformance: ${name}`, () => {
    async function fresh(): Promise<Db> {
      const db = await open();
      await db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER, s TEXT)');
      return db;
    }

    it('exec runs several statements; run reports changes', async () => {
      const db = await fresh();
      await db.exec("INSERT INTO t (id,n) VALUES ('a',1); INSERT INTO t (id,n) VALUES ('b',2);");
      expect(await db.run('UPDATE t SET n = n + 1')).toEqual({ changes: 2 });
      expect(await db.run("UPDATE t SET n = 0 WHERE id = 'zz'")).toEqual({ changes: 0 });
      await db.close();
    });

    it('all returns plain rows; get returns one row or null', async () => {
      const db = await fresh();
      await db.run('INSERT INTO t (id,n,s) VALUES (?,?,?)', ['a', 1, 'x']);
      await db.run('INSERT INTO t (id,n,s) VALUES (?,?,?)', ['b', 2, null]);
      expect(await db.all('SELECT * FROM t ORDER BY id')).toEqual([
        { id: 'a', n: 1, s: 'x' },
        { id: 'b', n: 2, s: null },
      ]);
      expect(await db.get('SELECT * FROM t WHERE id = ?', ['b'])).toEqual({ id: 'b', n: 2, s: null });
      expect(await db.get('SELECT * FROM t WHERE id = ?', ['nope'])).toBeNull();
      expect(await db.all('SELECT * FROM t WHERE id = ?', ['nope'])).toEqual([]);
      await db.close();
    });

    it('commits a transaction and returns its value', async () => {
      const db = await fresh();
      const out = await db.transaction(async () => {
        await db.run("INSERT INTO t (id,n) VALUES ('a',1)");
        return 42;
      });
      expect(out).toBe(42);
      expect(await db.all('SELECT * FROM t')).toHaveLength(1);
      await db.close();
    });

    it('rolls a failed transaction back and joins nested ones', async () => {
      const db = await fresh();
      await expect(
        db.transaction(async () => {
          await db.run("INSERT INTO t (id,n) VALUES ('a',1)");
          await db.transaction(async () => db.run("INSERT INTO t (id,n) VALUES ('b',1)"));
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect(await db.all('SELECT * FROM t')).toHaveLength(0);
      await db.close();
    });

    it('serialises concurrent transactions and survives a failed one', async () => {
      const db = await fresh();
      const order: string[] = [];
      const slow = db.transaction(async () => {
        order.push('a:start');
        await db.run("INSERT INTO t (id,n) VALUES ('a',1)");
        await new Promise<void>((r) => setTimeout(() => r(), 15));
        order.push('a:end');
      });
      const failing = db.transaction(async () => {
        order.push('b:start');
        await db.run("INSERT INTO t (id,n) VALUES ('b',1)");
        throw new Error('b failed');
      });
      const last = db.transaction(async () => {
        order.push('c:start');
        await db.run("INSERT INTO t (id,n) VALUES ('c',1)");
      });
      await expect(failing).rejects.toThrow('b failed');
      await Promise.all([slow, last]);
      expect(order).toEqual(['a:start', 'a:end', 'b:start', 'c:start']);
      expect((await db.all<{ id: string }>('SELECT id FROM t ORDER BY id')).map((r) => r.id)).toEqual(['a', 'c']);
      await db.close();
    });

    it('documented: a transaction() call made while another is open joins it (nested or from another flow)', async () => {
      const db = await fresh();
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const outer = db.transaction(async () => {
        await db.run("INSERT INTO t (id,n) VALUES ('outer',1)");
        await gate;
        throw new Error('outer failed');
      });
      // let the outer transaction begin, then join it from "another flow"
      await new Promise<void>((r) => setTimeout(() => r(), 5));
      const joined = db.transaction(async () => {
        await db.run("INSERT INTO t (id,n) VALUES ('joined',1)");
        return 'told ok';
      });
      expect(await joined).toBe('told ok');
      release();
      await expect(outer).rejects.toThrow('outer failed');
      // the joined write went down with the outer rollback: callers must not rely on it surviving
      expect(await db.all('SELECT * FROM t')).toHaveLength(0);
      await db.close();
    });
  });
}
