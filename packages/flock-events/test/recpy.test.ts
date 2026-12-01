import { describe, expect, it } from 'vitest';
import { validateFlockEvent, validateMealCooked, type MealCookedEvent } from '../src/index.js';
import { clone, fixture } from './helpers.js';

const meal = () => fixture<MealCookedEvent>('recpy-meal_cooked');
const errs = (r: { ok: boolean; errors?: string[] }) => (r.ok ? '' : (r.errors ?? []).join(' | '));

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
  it('rejects another event type and another source', () => {
    expect(errs(validateMealCooked({ ...meal(), type: 'recpy.other' }))).toMatch(/type must be recpy\.meal_cooked/);
    expect(errs(validateMealCooked({ ...meal(), source: 'goosie' }))).toMatch(/source must be "recpy"/);
  });
  it('the old recpy.shopping_list is gone: an unknown type now', () => {
    const old = { v: 1, type: 'recpy.shopping_list', id: 'a', source: 'recpy', issuedAt: 1 };
    expect(validateFlockEvent(old)).toMatchObject({ ok: false, unknownType: true });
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
