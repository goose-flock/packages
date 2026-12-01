import { describe, expect, it } from 'vitest';
import { ACTION_PANTRI_ADD_ITEMS, PANTRI_AISLES, PANTRI_MAX_ITEMS, validatePantriAddItems, type PantriAddItemsInput } from '../src/index.js';
import { clone } from './helpers.js';

const input = (): PantriAddItemsInput => ({
  listId: null,
  title: 'Week of 16 Nov',
  sourceRef: 'recpy:plan:p1',
  recipe: { id: 'rc_1', title: 'Ragu', url: 'https://example.com/ragu', servings: 4, originalServings: 6 },
  subtractStock: false,
  items: [
    { name: 'Tomatoes', qty: 6, unit: null, aisle: 'produce' },
    { name: 'Flour', qty: 500, unit: 'g', note: 'plain', optional: true, aisle: 'baking' },
    { name: 'Lemon wedges', qty: null, unit: null },
  ],
});
const errs = (r: { ok: boolean; errors?: string[] }) => (r.ok ? '' : (r.errors ?? []).join(' | '));
const withItem = (over: Record<string, unknown>) => {
  const e = clone(input());
  e.items[0] = { ...e.items[0], ...over } as never;
  return e;
};

describe('validatePantriAddItems', () => {
  it('names the action', () => {
    expect(ACTION_PANTRI_ADD_ITEMS).toBe('pantri.add_items');
    expect(PANTRI_MAX_ITEMS).toBe(200);
  });
  it('accepts a full input and the smallest input', () => {
    expect(validatePantriAddItems(input())).toEqual({ ok: true, value: input() });
    expect(validatePantriAddItems({ listId: 'l1', subtractStock: true, items: [{ name: 'a', qty: null, unit: null }] }).ok).toBe(true);
  });
  it('has 15 aisles ending in other', () => {
    expect(PANTRI_AISLES).toHaveLength(15);
    expect(PANTRI_AISLES[0]).toBe('produce');
    expect(PANTRI_AISLES[14]).toBe('other');
  });
  it('items: 1 to 200', () => {
    const e = clone(input());
    e.items = [];
    expect(errs(validatePantriAddItems(e))).toMatch(/at least 1/);
    e.items = Array.from({ length: 200 }, (_, i) => ({ name: `n${i}`, qty: 1, unit: null }));
    expect(validatePantriAddItems(e).ok).toBe(true);
    e.items.push({ name: 'one more', qty: 1, unit: null });
    expect(errs(validatePantriAddItems(e))).toMatch(/more than 200 entries/);
    expect(errs(validatePantriAddItems({ ...input(), items: 'x' }))).toMatch(/items missing or not a list/);
    expect(errs(validatePantriAddItems({ ...input(), items: [null] }))).toMatch(/items\[0\] is not an object/);
  });
  it('name: 1 to 120 characters', () => {
    expect(validatePantriAddItems(withItem({ name: 'x'.repeat(120) })).ok).toBe(true);
    expect(errs(validatePantriAddItems(withItem({ name: 'x'.repeat(121) })))).toMatch(/items\[0\]\.name longer than 120/);
    expect(errs(validatePantriAddItems(withItem({ name: '' })))).toMatch(/items\[0\]\.name/);
  });
  it('qty: null or finite, above 0, below a million', () => {
    expect(validatePantriAddItems(withItem({ qty: null })).ok).toBe(true);
    expect(validatePantriAddItems(withItem({ qty: 0.25 })).ok).toBe(true);
    expect(validatePantriAddItems(withItem({ qty: 999_999 })).ok).toBe(true);
    for (const qty of [0, -1, 1_000_000, NaN, Infinity, '2']) expect(errs(validatePantriAddItems(withItem({ qty }))), String(qty)).toMatch(/items\[0\]\.qty/);
    const gone = clone(input());
    delete (gone.items[0] as { qty?: unknown }).qty;
    expect(errs(validatePantriAddItems(gone))).toMatch(/items\[0\]\.qty must be a number or null/);
  });
  it('unit: null or 1 to 20 characters', () => {
    expect(validatePantriAddItems(withItem({ unit: 'x'.repeat(20) })).ok).toBe(true);
    expect(errs(validatePantriAddItems(withItem({ unit: 'x'.repeat(21) })))).toMatch(/items\[0\]\.unit longer than 20/);
    expect(errs(validatePantriAddItems(withItem({ unit: '' })))).toMatch(/items\[0\]\.unit/);
  });
  it('note: up to 300, may be empty', () => {
    expect(validatePantriAddItems(withItem({ note: '' })).ok).toBe(true);
    expect(validatePantriAddItems(withItem({ note: 'x'.repeat(300) })).ok).toBe(true);
    expect(errs(validatePantriAddItems(withItem({ note: 'x'.repeat(301) })))).toMatch(/items\[0\]\.note longer than 300/);
  });
  it('aisle must be one of the fifteen keys', () => {
    expect(errs(validatePantriAddItems(withItem({ aisle: 'Produce' })))).toMatch(/items\[0\]\.aisle must be one of/);
    for (const aisle of PANTRI_AISLES) expect(validatePantriAddItems(withItem({ aisle })).ok).toBe(true);
  });
  it('optional is true or absent; false is refused', () => {
    expect(validatePantriAddItems(withItem({ optional: true })).ok).toBe(true);
    expect(errs(validatePantriAddItems(withItem({ optional: false })))).toMatch(/items\[0\]\.optional must be true or absent/);
  });
  it('recipe.url must be http or https', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.test', '//x.test']) {
      const e = clone(input());
      e.recipe!.url = url;
      expect(errs(validatePantriAddItems(e)), url).toMatch(/recipe\.url must start with http/);
    }
    const ok = clone(input());
    ok.recipe!.url = 'http://example.com';
    expect(validatePantriAddItems(ok).ok).toBe(true);
    ok.recipe!.url = 'https://e.com/' + 'a'.repeat(500);
    expect(errs(validatePantriAddItems(ok))).toMatch(/recipe\.url longer than 500/);
  });
  it('recipe: title required, servings above 0, id up to 100', () => {
    const e = clone(input());
    e.recipe = { title: '', servings: 0, originalServings: -2, id: 'x'.repeat(101) };
    const m = errs(validatePantriAddItems(e));
    for (const re of [/recipe\.title/, /recipe\.servings/, /recipe\.originalServings/, /recipe\.id longer than 100/]) expect(m).toMatch(re);
    expect(errs(validatePantriAddItems({ ...input(), recipe: 'x' }))).toMatch(/recipe is not an object/);
  });
  it('listId, title and sourceRef have their limits', () => {
    expect(validatePantriAddItems({ ...input(), listId: 'x'.repeat(100) }).ok).toBe(true);
    expect(errs(validatePantriAddItems({ ...input(), listId: 'x'.repeat(101) }))).toMatch(/listId longer than 100/);
    expect(errs(validatePantriAddItems({ ...input(), listId: '' }))).toMatch(/listId/);
    expect(errs(validatePantriAddItems({ ...input(), listId: 5 }))).toMatch(/listId/);
    const noList = clone(input()) as Partial<PantriAddItemsInput>;
    delete noList.listId;
    expect(errs(validatePantriAddItems(noList))).toMatch(/listId/);
    expect(errs(validatePantriAddItems({ ...input(), title: 'x'.repeat(121) }))).toMatch(/title longer than 120/);
    expect(errs(validatePantriAddItems({ ...input(), sourceRef: 'x'.repeat(201) }))).toMatch(/sourceRef longer than 200/);
  });
  it('subtractStock must be a boolean', () => {
    expect(errs(validatePantriAddItems({ ...input(), subtractStock: 'no' }))).toMatch(/subtractStock must be a boolean/);
  });
  it('ignores unknown fields', () => {
    const e = { ...input(), future: { a: 1 }, items: input().items.map((i) => ({ ...i, extra: 1 })) };
    expect(validatePantriAddItems(e).ok).toBe(true);
  });
  it('reports every problem at once and never throws', () => {
    const m = errs(validatePantriAddItems({ listId: 5, subtractStock: 1, items: [{ name: '', qty: -1, unit: 5 }] }));
    for (const re of [/listId/, /subtractStock/, /items\[0\]\.name/, /items\[0\]\.qty/, /items\[0\]\.unit/]) expect(m).toMatch(re);
    for (const bad of [null, undefined, 5, 'x', [], true]) expect(validatePantriAddItems(bad)).toEqual({ ok: false, errors: ['input is not an object'] });
  });
});
