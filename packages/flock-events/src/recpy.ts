// SPDX-License-Identifier: Apache-2.0

/**
 * Recpy's event (the contract originated in Recpy, now owned here):
 *  - `recpy.meal_cooked` Recpy -> Nibbl: a cooked meal with its macro estimate. The uncertainty field
 *    is part of the contract: a receiver shows a range or a "~", never a bare exact number.
 *
 * The shopping list no longer has an event of its own: Recpy asks Pantri to add items with the
 * `pantri.add_items` action (see pantri.ts and action.ts).
 */
import { Check, CAP, type Rec } from './check.js';
import { parseEnvelope, type FlockEnvelope, type Validated } from './envelope.js';

export const EVENT_MEAL_COOKED = 'recpy.meal_cooked';
export const RECPY_SOURCE = 'recpy';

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
