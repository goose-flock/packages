// SPDX-License-Identifier: Apache-2.0

/** Internal field checks shared by the validators. Each one pushes a message instead of throwing. */

export type Rec = Record<string, unknown>;

export const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Caps from the Recpy contract: untrusted strings are length-limited. */
export const CAP = { name: 120, title: 120, note: 300, ref: 200, items: 300, reason: 140 } as const;

export class Check {
  readonly errors: string[] = [];

  fail(msg: string): void {
    this.errors.push(msg);
  }

  str(o: Rec, key: string, path: string, max: number, opts: { optional?: boolean; empty?: boolean } = {}): void {
    const v = o[key];
    if (v === undefined && opts.optional) return;
    if (typeof v !== 'string' || (!opts.empty && v.length === 0)) return this.fail(`${path}${key} missing or not a string`);
    if (v.length > max) this.fail(`${path}${key} longer than ${max}`);
  }

  num(o: Rec, key: string, path: string, opts: { min?: number; max?: number; gt?: number; int?: boolean; optional?: boolean } = {}): void {
    const v = o[key];
    if (v === undefined && opts.optional) return;
    if (!isNum(v)) return this.fail(`${path}${key} must be a finite number`);
    if (opts.int && !Number.isInteger(v)) this.fail(`${path}${key} must be an integer`);
    if (opts.min !== undefined && v < opts.min) this.fail(`${path}${key} must be >= ${opts.min}`);
    if (opts.gt !== undefined && v <= opts.gt) this.fail(`${path}${key} must be > ${opts.gt}`);
    if (opts.max !== undefined && v > opts.max) this.fail(`${path}${key} must be <= ${opts.max}`);
  }

  oneOf<T extends string>(o: Rec, key: string, path: string, values: readonly T[], optional = false): void {
    const v = o[key];
    if (v === undefined && optional) return;
    if (typeof v !== 'string' || !values.includes(v as T)) this.fail(`${path}${key} must be one of ${values.join(', ')}`);
  }

  bool(o: Rec, key: string, path: string): void {
    if (typeof o[key] !== 'boolean') this.fail(`${path}${key} must be a boolean`);
  }

  /** `true` or absent: the contract's "absent when false" flags. */
  flag(o: Rec, key: string, path: string): void {
    if (o[key] !== undefined && o[key] !== true) this.fail(`${path}${key} must be true or absent`);
  }

  obj(o: Rec, key: string, path: string): Rec | null {
    const v = o[key];
    if (!isRecord(v)) {
      this.fail(`${path}${key} missing or not an object`);
      return null;
    }
    return v;
  }

  arr(o: Rec, key: string, path: string, max: number): unknown[] | null {
    const v = o[key];
    if (!Array.isArray(v)) {
      this.fail(`${path}${key} missing or not a list`);
      return null;
    }
    if (v.length > max) {
      this.fail(`${path}${key} has more than ${max} entries`);
      return null;
    }
    return v;
  }
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written YYYY-MM-DD (2026-02-30 is not one). */
export function isCalendarDay(s: unknown): boolean {
  if (typeof s !== 'string') return false;
  const m = DAY.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** The Monday (YYYY-MM-DD) of the week that holds a calendar day. Weeks run Monday to Sunday. */
export function mondayOf(day: string): string {
  const m = DAY.exec(day)!;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
