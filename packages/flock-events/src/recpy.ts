// SPDX-License-Identifier: Apache-2.0

/**
 * Recpy's two events (the contract originated in Recpy, now owned here):
 *  - `recpy.shopping_list` Recpy -> Pantri: the sender has already merged, scaled, rounded and grouped;
 *    the receiver stores. One Pantri list per `sourceRef`.
 *  - `recpy.meal_cooked` Recpy -> Nibbl: a cooked meal with its macro estimate. The uncertainty field
 *    is part of the contract: a receiver shows a range or a "~", never a bare exact number.
 */
import { Check, CAP, isRecord, type Rec } from './check.js';
import { parseEnvelope, type FlockEnvelope, type Validated } from './envelope.js';

export const EVENT_SHOPPING_LIST = 'recpy.shopping_list';
export const EVENT_MEAL_COOKED = 'recpy.meal_cooked';
export const RECPY_SOURCE = 'recpy';

/** Pantri 1's category ids, in no particular order. */
export const AISLES = ['Produce', 'Dairy & Eggs', 'Meat & Seafood', 'Pantry', 'Frozen', 'Bakery', 'Beverages', 'Snacks', 'Other'] as const;
export type Aisle = (typeof AISLES)[number];

export const COVERED_REASONS = ['staple', 'pantry', 'pantry-unknown-amount'] as const;
export type CoveredReason = (typeof COVERED_REASONS)[number];

export interface ShoppingListItem {
  /** Stable line id (`itemKey|unitFamily`, e.g. 'flour|mass'). Stable across re-sends: the receiver keeps tick state by it. */
  key: string;
  /** Display name, capitalised. */
  name: string;
  /** null: no amount ("lemon wedges, for serving"). */
  quantity: number | null;
  /** Canonical unit id; null for a plain count. */
  unit: string | null;
  /** Ready to show: '500 g', '2 cans', '1 1/2 cups'. Authoritative for display. */
  display: string;
  aisle: Aisle;
  /** Finer grouping inside the aisle: 'spices', 'oils', 'dry', ... */
  shelf?: string;
  /** Only optional in every recipe that wants it. Absent when false. */
  optional?: true;
  /** Units were merged through density or piece weights. Absent when false. */
  approximate?: true;
  note?: string;
  /** Indexes into the event's `recipes`. */
  recipes: number[];
}

export interface ShoppingListEvent extends FlockEnvelope<typeof EVENT_SHOPPING_LIST> {
  source: typeof RECPY_SOURCE;
  /** 'recpy:plan:<planId>'. One Pantri list per sourceRef: a re-send updates it. */
  sourceRef: string;
  /** 'Week of 2026-11-02'. */
  title: string;
  unitSystem: 'metric' | 'us';
  /** The meals behind the list (servings summed). */
  recipes: { recipeId: string; title: string; servings: number }[];
  /** In store order: aisle order, then shelf, then name. */
  items: ShoppingListItem[];
  /** Informational: what the sender left off. */
  covered: { name: string; reason: CoveredReason }[];
}

export interface Macros {
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
}

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = (typeof MEALS)[number];
export const UNCERTAINTY_BASES = ['declared', 'ingredients', 'none'] as const;
export const CONFIDENCES = ['good', 'fair', 'poor', 'none'] as const;

export interface MealCookedEvent extends FlockEnvelope<typeof EVENT_MEAL_COOKED> {
  source: typeof RECPY_SOURCE;
  /** 'recpy:cook:<cookSessionId>'. Nibbl dedupes on it: one log entry per cook session. */
  sourceRef: string;
  recipeId: string;
  title: string;
  /** Epoch ms. */
  eatenAt: number;
  meal: Meal;
  /** Portions, fractions allowed. */
  servingsEaten: number;
  /** The recipe's yield, for context. */
  recipeServings: number;
  perServing: Macros;
  /** perServing x servingsEaten. This is what to log. */
  portion: Macros;
  uncertainty: {
    basis: (typeof UNCERTAINTY_BASES)[number];
    confidence: (typeof CONFIDENCES)[number];
    /** Half-width of the plausible range as a fraction of kcal: 0.2 = +-20%. */
    relativeError: number;
    kcalLow: number;
    kcalHigh: number;
    /** 0..1: share of ingredient lines the estimate could price (1 for declared). */
    coverage: number;
    unmatched: string[];
    notes: string[];
  };
  suggest: { kcal: number; kcalLow: number; kcalHigh: number; prefill: boolean };
}

export function validateShoppingList(input: unknown): Validated<ShoppingListEvent> {
  const env = parseEnvelope(input);
  if (!env.ok) return env;
  const e = input as Rec;
  const c = new Check();
  if (e.type !== EVENT_SHOPPING_LIST) c.fail(`type must be ${EVENT_SHOPPING_LIST}`);
  if (e.source !== RECPY_SOURCE) c.fail('source must be "recpy"');
  c.str(e, 'sourceRef', '', CAP.ref);
  c.str(e, 'title', '', CAP.title);
  c.oneOf(e, 'unitSystem', '', ['metric', 'us'] as const);

  const recipes = c.arr(e, 'recipes', '', 100);
  recipes?.forEach((r, i) => {
    if (!isRecord(r)) return c.fail(`recipes[${i}] is not an object`);
    c.str(r, 'recipeId', `recipes[${i}].`, CAP.ref);
    c.str(r, 'title', `recipes[${i}].`, CAP.title);
    c.num(r, 'servings', `recipes[${i}].`, { gt: 0 });
  });

  const items = c.arr(e, 'items', '', CAP.items);
  items?.forEach((it, i) => {
    const p = `items[${i}].`;
    if (!isRecord(it)) return c.fail(`items[${i}] is not an object`);
    c.str(it, 'key', p, CAP.ref);
    c.str(it, 'name', p, CAP.name);
    if (it.quantity !== null) c.num(it, 'quantity', p, { min: 0 });
    if (it.unit !== null) c.str(it, 'unit', p, 20);
    c.str(it, 'display', p, 60);
    c.oneOf(it, 'aisle', p, AISLES);
    c.str(it, 'shelf', p, 40, { optional: true });
    c.flag(it, 'optional', p);
    c.flag(it, 'approximate', p);
    c.str(it, 'note', p, CAP.note, { optional: true });
    const refs = c.arr(it, 'recipes', p, 100);
    refs?.forEach((n, k) => {
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || (recipes && n >= recipes.length)) c.fail(`${p}recipes[${k}] is not an index into recipes`);
    });
  });

  const covered = c.arr(e, 'covered', '', CAP.items);
  covered?.forEach((cv, i) => {
    if (!isRecord(cv)) return c.fail(`covered[${i}] is not an object`);
    c.str(cv, 'name', `covered[${i}].`, CAP.name);
    c.oneOf(cv, 'reason', `covered[${i}].`, COVERED_REASONS);
  });
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, event: input as ShoppingListEvent };
}

function macros(c: Check, o: Rec, key: string): void {
  const m = c.obj(o, key, '');
  if (!m) return;
  for (const k of ['kcal', 'proteinG', 'carbG', 'fatG']) c.num(m, k, `${key}.`, { min: 0 });
}

export function validateMealCooked(input: unknown): Validated<MealCookedEvent> {
  const env = parseEnvelope(input);
  if (!env.ok) return env;
  const e = input as Rec;
  const c = new Check();
  if (e.type !== EVENT_MEAL_COOKED) c.fail(`type must be ${EVENT_MEAL_COOKED}`);
  if (e.source !== RECPY_SOURCE) c.fail('source must be "recpy"');
  c.str(e, 'sourceRef', '', CAP.ref);
  c.str(e, 'recipeId', '', CAP.ref);
  c.str(e, 'title', '', CAP.title);
  c.num(e, 'eatenAt', '', { gt: 0 });
  c.oneOf(e, 'meal', '', MEALS);
  c.num(e, 'servingsEaten', '', { gt: 0 });
  c.num(e, 'recipeServings', '', { gt: 0 });
  macros(c, e, 'perServing');
  macros(c, e, 'portion');
  const u = c.obj(e, 'uncertainty', '');
  if (u) {
    const p = 'uncertainty.';
    c.oneOf(u, 'basis', p, UNCERTAINTY_BASES);
    c.oneOf(u, 'confidence', p, CONFIDENCES);
    c.num(u, 'relativeError', p, { min: 0, max: 1 });
    c.num(u, 'kcalLow', p, { min: 0 });
    c.num(u, 'kcalHigh', p, { min: 0 });
    c.num(u, 'coverage', p, { min: 0, max: 1 });
    const un = c.arr(u, 'unmatched', p, CAP.items);
    un?.forEach((s, i) => {
      if (typeof s !== 'string' || s.length > CAP.name) c.fail(`${p}unmatched[${i}] must be a string of at most ${CAP.name}`);
    });
    const notes = c.arr(u, 'notes', p, 50);
    notes?.forEach((s, i) => {
      if (typeof s !== 'string' || s.length > CAP.note) c.fail(`${p}notes[${i}] must be a string of at most ${CAP.note}`);
    });
    if (typeof u.kcalLow === 'number' && typeof u.kcalHigh === 'number' && u.kcalLow > u.kcalHigh) c.fail(`${p}kcalLow above kcalHigh`);
  }
  const s = c.obj(e, 'suggest', '');
  if (s) {
    c.num(s, 'kcal', 'suggest.', { min: 0 });
    c.num(s, 'kcalLow', 'suggest.', { min: 0 });
    c.num(s, 'kcalHigh', 'suggest.', { min: 0 });
    c.bool(s, 'prefill', 'suggest.');
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, event: input as MealCookedEvent };
}
