import { describe, expect, it } from 'vitest';
import { applyRemote, changedSince, makeCtx, newId, normalizeName, softDelete, upsert, fromJson, toJson, placeholders } from '../src/index.js';
import { fakeClock } from '../src/testing.js';
import { openFixture } from './helpers.js';

async function setup() {
  const db = await openFixture();
  return { db, ctx: makeCtx(db, { now: fakeClock(1000, 10) }) };
}
const names = async (db: Awaited<ReturnType<typeof openFixture>>) =>
  (await db.all<{ id: string; name: string; deleted: number; updated_at: number }>('SELECT * FROM item ORDER BY id'));

describe('upsert and softDelete', () => {
  it('stamps updated_at from the clock and defaults deleted to 0', async () => {
    const { db, ctx } = await setup();
    await upsert(ctx, 'item', { id: 'a', name: 'one' });
    await upsert(ctx, 'item', { id: 'b', name: 'two' });
    expect(await names(db)).toMatchObject([
      { id: 'a', name: 'one', deleted: 0, updated_at: 1000 },
      { id: 'b', name: 'two', deleted: 0, updated_at: 1010 },
    ]);
  });
  it('updates in place and brings a soft-deleted row back', async () => {
    const { db, ctx } = await setup();
    await upsert(ctx, 'item', { id: 'a', name: 'one' });
    expect(await softDelete(ctx, 'item', 'id = ?', ['a'])).toBe(1);
    expect((await names(db))[0].deleted).toBe(1);
    expect(await softDelete(ctx, 'item', 'id = ?', ['a'])).toBe(0);
    await upsert(ctx, 'item', { id: 'a', name: 'again' });
    expect(await names(db)).toMatchObject([{ id: 'a', name: 'again', deleted: 0 }]);
  });
});

describe('changedSince', () => {
  it('returns changed rows (soft-deleted included) per requested table, in updated_at order', async () => {
    const { ctx } = await setup();
    await upsert(ctx, 'item', { id: 'a', name: 'one' }); // 1000
    await upsert(ctx, 'item', { id: 'b', name: 'two' }); // 1010
    await softDelete(ctx, 'item', 'id = ?', ['a']); // 1020
    const out = await changedSince(ctx, 1000, ['item']);
    expect(Object.keys(out)).toEqual(['item']);
    expect(out.item.map((r) => r.id)).toEqual(['b', 'a']);
    expect(out.item[1].deleted).toBe(1);
    expect(await changedSince(ctx, 5000, ['item'])).toEqual({});
  });
  it('reads only the tables it is given', async () => {
    const { ctx } = await setup();
    await upsert(ctx, 'item', { id: 'a', name: 'one' });
    expect(await changedSince(ctx, 0, [])).toEqual({});
  });
});

describe('applyRemote', () => {
  it('is last-writer-wins on updated_at', async () => {
    const { db, ctx } = await setup();
    await upsert(ctx, 'item', { id: 'a', name: 'local' }); // updated_at 1000
    const n = await applyRemote(ctx, 'item', [
      { id: 'a', name: 'older', updated_at: 999, deleted: 0 },
      { id: 'b', name: 'new row', updated_at: 5, deleted: 0 },
    ]);
    expect(n).toBe(1);
    expect(await names(db)).toMatchObject([{ id: 'a', name: 'local' }, { id: 'b', name: 'new row' }]);
    expect(await applyRemote(ctx, 'item', [{ id: 'a', name: 'newer', updated_at: 2000, deleted: 0 }])).toBe(1);
    expect((await names(db))[0].name).toBe('newer');
    // equal timestamps keep the local row
    expect(await applyRemote(ctx, 'item', [{ id: 'a', name: 'tie', updated_at: 2000, deleted: 0 }])).toBe(0);
    expect((await names(db))[0].name).toBe('newer');
  });
  it('carries a remote soft delete', async () => {
    const { db, ctx } = await setup();
    await upsert(ctx, 'item', { id: 'a', name: 'x' });
    await applyRemote(ctx, 'item', [{ id: 'a', name: 'x', updated_at: 9999, deleted: 1 }]);
    expect((await names(db))[0].deleted).toBe(1);
  });
  it('rejects column and table names that are not plain identifiers, before writing anything', async () => {
    const { db, ctx } = await setup();
    const evilCol = { id: 'z', 'name) VALUES (1); DROP TABLE item; --': 'x', updated_at: 1, deleted: 0 };
    await expect(applyRemote(ctx, 'item', [{ id: 'ok', name: 'fine', updated_at: 1, deleted: 0 }, evilCol])).rejects.toThrow(/invalid column/);
    expect(await names(db)).toHaveLength(0); // the valid row before it was not written either
    await expect(applyRemote(ctx, 'item; DROP TABLE item', [])).rejects.toThrow(/invalid table/);
    await expect(applyRemote(ctx, 'Item', [])).rejects.toThrow(/invalid table/);
    await expect(applyRemote(ctx, 'item', [{ id: 'a', 'Name': 'x', updated_at: 1 }])).rejects.toThrow(/invalid column/);
    expect(await db.all("SELECT name FROM sqlite_master WHERE name='item'")).toHaveLength(1);
  });
});

describe('small helpers', () => {
  it('newId is prefixed and sorts by creation order', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 50; i++) ids.push(newId('x_'));
    expect(ids.every((i) => i.startsWith('x_'))).toBe(true);
    expect(new Set(ids).size).toBe(50);
    expect([...ids].sort()).toEqual(ids);
  });
  it('json helpers fall back instead of throwing', () => {
    expect(fromJson('{"a":1}', null)).toEqual({ a: 1 });
    expect(fromJson('{oops', 'fb')).toBe('fb');
    expect(fromJson(null, 5)).toBe(5);
    expect(toJson(undefined)).toBe('null');
  });
  it('placeholders and normalizeName', () => {
    expect(placeholders(3)).toBe('?,?,?');
    expect(placeholders(0)).toBe('');
    expect(normalizeName('  Crème   Brûlée! ')).toBe('creme brulee');
  });
});

describe('fakeClock', () => {
  it('starts at start and steps', () => {
    const c = fakeClock(100, 5);
    expect([c(), c(), c()]).toEqual([100, 105, 110]);
  });
});
