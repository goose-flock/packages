import { describe, expect, it } from 'vitest';
import {
  decodeFragment,
  encodeFragment,
  validateFlockEvent,
  validateMealCooked,
  validateShoppingList,
  type MealCookedEvent,
  type ShoppingListEvent,
} from '../src/index.js';
import { clone, fixture } from './helpers.js';

const list = () => fixture<ShoppingListEvent>('recpy-shopping_list');
const meal = () => fixture<MealCookedEvent>('recpy-meal_cooked');
const errs = (r: { ok: boolean; errors?: string[] }) => (r.ok ? '' : (r.errors ?? []).join(' | '));

describe('recpy.shopping_list', () => {
  it('accepts the contract example, with its recpy-flat envelope', () => {
    const r = validateShoppingList(list());
    expect(r.ok).toBe(true);
    expect(list()).toMatchObject({ v: 1, type: 'recpy.shopping_list', source: 'recpy', id: 'c4b31ee6ba602e09' });
  });
  it('validateFlockEvent routes to it', () => {
    expect(validateFlockEvent(list())).toEqual({ ok: true, event: list() });
  });
  it('rejects wrong envelope fields', () => {
    const e = clone(list());
    (e as { source: string }).source = 'goosie';
    expect(errs(validateShoppingList(e))).toMatch(/source must be "recpy"/);
    const f = clone(list());
    (f as { v: number }).v = 2;
    expect(errs(validateShoppingList(f))).toMatch(/unsupported version/);
  });
  it('caps names at 120, notes at 300, items at 300', () => {
    const e = clone(list());
    e.items[0].name = 'x'.repeat(121);
    e.items[1].note = 'x'.repeat(301);
    e.title = 'x'.repeat(121);
    expect(errs(validateShoppingList(e))).toMatch(/items\[0\]\.name longer than 120[\s\S]*items\[1\]\.note longer than 300|title longer than 120/);
    const ok = clone(list());
    ok.items = Array.from({ length: 300 }, (_, i) => ({ ...ok.items[0], key: `k${i}` }));
    expect(validateShoppingList(ok).ok).toBe(true);
    ok.items.push({ ...ok.items[0], key: 'k300' });
    expect(errs(validateShoppingList(ok))).toMatch(/more than 300 entries/);
  });
  it('checks each item', () => {
    const e = clone(list());
    (e.items[0] as { aisle: string }).aisle = 'Aisle 9';
    e.items[1].quantity = -1;
    e.items[2].recipes = [7];
    (e.items[0] as { optional?: unknown }).optional = false;
    delete (e.items[1] as { display?: string }).display;
    const m = errs(validateShoppingList(e));
    expect(m).toMatch(/items\[0\]\.aisle/);
    expect(m).toMatch(/items\[1\]\.quantity/);
    expect(m).toMatch(/items\[2\]\.recipes\[0\] is not an index/);
    expect(m).toMatch(/items\[0\]\.optional must be true or absent/);
    expect(m).toMatch(/items\[1\]\.display/);
  });
  it('allows no amount (null quantity and unit) and the optional flags', () => {
    const e = clone(list());
    e.items[0] = { ...e.items[0], quantity: null, unit: null, optional: true, approximate: true, shelf: 'herbs', note: 'for serving' };
    expect(validateShoppingList(e).ok).toBe(true);
    delete (e.items[0] as { quantity?: unknown }).quantity;
    expect(validateShoppingList(e).ok).toBe(false);
  });
  it('checks recipes and covered', () => {
    const e = clone(list());
    e.recipes[0].servings = 0;
    (e.covered[0] as { reason: string }).reason = 'because';
    const m = errs(validateShoppingList(e));
    expect(m).toMatch(/recipes\[0\]\.servings/);
    expect(m).toMatch(/covered\[0\]\.reason/);
  });
  it('ignores unknown fields (forward compatible)', () => {
    const e = { ...clone(list()), futureField: { a: 1 } };
    expect(validateShoppingList(e).ok).toBe(true);
  });
  it('a missing or non-object input never throws', () => {
    for (const bad of [null, 5, 'x', [], {}]) expect(validateShoppingList(bad).ok).toBe(false);
    expect(validateShoppingList({ ...list(), items: 'x' }).ok).toBe(false);
    expect(validateShoppingList({ ...list(), items: [null] }).ok).toBe(false);
  });
  it('travels as a fragment', () => {
    const enc = encodeFragment(list());
    expect(enc.ok).toBe(true);
    if (enc.ok) expect(validateShoppingList(decodeFragment(enc.fragment)).ok).toBe(true);
  });
});

describe('recpy.meal_cooked', () => {
  it('accepts the contract example', () => {
    expect(validateMealCooked(meal()).ok).toBe(true);
    expect(validateFlockEvent(meal())).toEqual({ ok: true, event: meal() });
  });
  it('checks enums, ranges and macros', () => {
    const e = clone(meal());
    (e as { meal: string }).meal = 'brunch';
    e.servingsEaten = 0;
    e.portion.kcal = -1;
    (e.uncertainty as { confidence: string }).confidence = 'great';
    e.uncertainty.relativeError = 1.5;
    e.uncertainty.coverage = 2;
    delete (e.suggest as { prefill?: boolean }).prefill;
    const m = errs(validateMealCooked(e));
    for (const re of [/meal must be/, /servingsEaten/, /portion\.kcal/, /uncertainty\.confidence/, /relativeError/, /coverage/, /suggest\.prefill/]) expect(m).toMatch(re);
  });
  it('a range cannot be upside down', () => {
    const e = clone(meal());
    e.uncertainty.kcalLow = 900;
    e.uncertainty.kcalHigh = 100;
    expect(errs(validateMealCooked(e))).toMatch(/kcalLow above kcalHigh/);
  });
  it('caps the free-text lists', () => {
    const e = clone(meal());
    e.uncertainty.notes = ['x'.repeat(301)];
    e.uncertainty.unmatched = ['y'.repeat(121)];
    const m = errs(validateMealCooked(e));
    expect(m).toMatch(/notes\[0\]/);
    expect(m).toMatch(/unmatched\[0\]/);
    e.uncertainty.notes = Array.from({ length: 51 }, () => 'n');
    expect(errs(validateMealCooked(e))).toMatch(/more than 50 entries/);
  });
  it('declared nutrition with no coverage detail is still a valid event', () => {
    const e = clone(meal());
    e.uncertainty.basis = 'declared';
    e.uncertainty.unmatched = [];
    expect(validateMealCooked(e).ok).toBe(true);
  });
  it('rejects the other recpy event type and other sources', () => {
    expect(errs(validateMealCooked(list()))).toMatch(/type must be recpy\.meal_cooked/);
    expect(errs(validateShoppingList(meal()))).toMatch(/type must be recpy\.shopping_list/);
  });
});

describe('validateFlockEvent', () => {
  it('flags an envelope-valid event of an unknown type instead of calling it invalid', () => {
    const r = validateFlockEvent({ v: 1, type: 'goosie.something', id: 'a', source: 'goosie', issuedAt: 1 });
    expect(r).toMatchObject({ ok: false, unknownType: true });
  });
  it('returns the envelope errors for garbage', () => {
    expect(validateFlockEvent(null)).toEqual({ ok: false, errors: ['event is not an object'] });
    expect(validateFlockEvent({ type: 'x' }).ok).toBe(false);
  });
});
