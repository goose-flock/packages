// SPDX-License-Identifier: Apache-2.0

/**
 * `pantri.add_items`: ask Pantri to put items on a shopping list. The shape is Pantri's own list shape
 * (listId, recipe, items, subtractStock) plus two optional fields that a whole meal week needs
 * (`title`, `sourceRef`). It travels inside a `flock.action.apply` event (see action.ts).
 */
import { Check, CAP, isRecord, type Rec } from './check.js';
import type { Checked } from './manifest.js';

export const ACTION_PANTRI_ADD_ITEMS = 'pantri.add_items';

/** Pantri's aisle keys (pantri/src/domain/categories.ts AISLES, same order). A Pantri test asserts equality. */
export const PANTRI_AISLES = [
  'produce',
  'meat_seafood',
  'deli',
  'dairy_eggs',
  'bakery',
  'frozen',
  'beverages',
  'snacks',
  'pantry',
  'spices_sauces',
  'baking',
  'household',
  'personal_care',
  'baby_pet',
  'other',
] as const;
export type PantriAisle = (typeof PANTRI_AISLES)[number];

export const PANTRI_MAX_ITEMS = 200;

export interface PantriItem {
  /** 1 to CAP.name (120) characters. */
  name: string;
  /** null: no amount. Otherwise finite, above 0 and below 1,000,000. */
  qty: number | null;
  /** null for a plain count; else 1 to 20 characters. Pantri maps it; an unknown unit is kept as text in the note. */
  unit: string | null;
  /** 0 to CAP.note (300) characters. */
  note?: string;
  /** true or absent. */
  optional?: true;
  /** Absent: Pantri sorts the name into an aisle itself. */
  aisle?: PantriAisle;
}

export interface PantriRecipeRef {
  /** 1 to 100 characters. */
  id?: string;
  /** 1 to CAP.title characters. */
  title: string;
  /** http or https only, at most 500 characters. */
  url?: string;
  /** Above 0. */
  servings?: number;
  /** Above 0. */
  originalServings?: number;
}

export interface PantriAddItemsInput {
  /** The target list id in Pantri; null means the list Pantri shows now. 1 to 100 characters when set. */
  listId: string | null;
  /** What the items are for, shown on each line as "for <title>" (Recpy: "Week of 16 Nov"). 1 to CAP.title characters. */
  title?: string;
  recipe?: PantriRecipeRef;
  /**
   * Re-send key, 1 to CAP.ref characters ('recpy:plan:<planId>'). Lines this apply adds carry it as their source_ref.
   * A later apply with the same sourceRef merges only into open lines with that source_ref, keeping the larger amount
   * (it never adds twice); lines the user added or that came from elsewhere are never touched.
   */
  sourceRef?: string;
  /** 1 to PANTRI_MAX_ITEMS entries. */
  items: PantriItem[];
  /** Take Pantri's stock off before adding. */
  subtractStock: boolean;
}

const MAX_QTY = 1_000_000;
const MAX_UNIT = 20;
const MAX_URL = 500;
const MAX_ID = 100;

function checkItem(c: Check, it: unknown, i: number): void {
  const p = `items[${i}].`;
  if (!isRecord(it)) return c.fail(`items[${i}] is not an object`);
  c.str(it, 'name', p, CAP.name);
  if (it.qty !== null) {
    if (it.qty === undefined) c.fail(`${p}qty must be a number or null`);
    else c.num(it, 'qty', p, { gt: 0 });
    if (typeof it.qty === 'number' && it.qty >= MAX_QTY) c.fail(`${p}qty must be < ${MAX_QTY}`);
  }
  if (it.unit !== null) c.str(it, 'unit', p, MAX_UNIT);
  c.str(it, 'note', p, CAP.note, { optional: true, empty: true });
  c.flag(it, 'optional', p);
  c.oneOf(it, 'aisle', p, PANTRI_AISLES, true);
}

function checkRecipe(c: Check, r: Rec): void {
  const p = 'recipe.';
  c.str(r, 'id', p, MAX_ID, { optional: true });
  c.str(r, 'title', p, CAP.title);
  c.str(r, 'url', p, MAX_URL, { optional: true });
  if (typeof r.url === 'string' && !/^https?:\/\//i.test(r.url)) c.fail(`${p}url must start with http:// or https://`);
  c.num(r, 'servings', p, { gt: 0, optional: true });
  c.num(r, 'originalServings', p, { gt: 0, optional: true });
}

/** Check the `input` of a `pantri.add_items` apply. Never throws; lists every problem. Unknown fields are ignored. */
export function validatePantriAddItems(input: unknown): Checked<PantriAddItemsInput> {
  if (!isRecord(input)) return { ok: false, errors: ['input is not an object'] };
  const c = new Check();
  if (input.listId !== null) c.str(input, 'listId', '', MAX_ID); // a string, or null for "the list Pantri shows"
  c.str(input, 'title', '', CAP.title, { optional: true });
  if (input.recipe !== undefined) {
    if (isRecord(input.recipe)) checkRecipe(c, input.recipe);
    else c.fail('recipe is not an object');
  }
  c.str(input, 'sourceRef', '', CAP.ref, { optional: true });
  c.bool(input, 'subtractStock', '');
  const items = c.arr(input, 'items', '', PANTRI_MAX_ITEMS);
  if (items) {
    if (items.length === 0) c.fail('items must have at least 1 entry');
    items.forEach((it, i) => checkItem(c, it, i));
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: input as unknown as PantriAddItemsInput };
}
