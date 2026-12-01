// SPDX-License-Identifier: Apache-2.0

/** What every app generator shares for one persona: the calendar, the random streams, the body weight. */
import { dayToIso, DAY_MS } from './dates.js'
import type { PersonaSpec, Gap } from './people.js'
import { clamp, hash32, makeRng, round, type Rng } from './rng.js'
import type { PersonaRow, Json } from './types.js'

export interface GenCtx {
  spec: PersonaSpec
  seed: number
  /** The first day of the data and how many days it covers. */
  day0: number
  days: number
  /** A fresh, independent random stream for a named part of the work. */
  rng(label: string): Rng
  /** Body weight on a day (index from day0), kg, one decimal. */
  weightAt(i: number): number
  /** What life is doing on a day, if anything. */
  gapAt(i: number): Gap['kind'] | null
  /** Whole days since the end of the last gap that ended before day i, or null. */
  daysSinceGap(i: number): { kind: Gap['kind']; days: number } | null
  iso(i: number): string
}

export function makeCtx(spec: PersonaSpec, seed: number, day0: number, days: number): GenCtx {
  const base = (hash32(spec.id) ^ seed) >>> 0
  const { startWeightKg, endWeightKg } = spec.profile
  return {
    spec,
    seed: base,
    day0,
    days,
    rng: (label) => makeRng(hash32(`${base}:${label}`)),
    weightAt(i) {
      const trend = startWeightKg + ((endWeightKg - startWeightKg) * i) / Math.max(1, days - 1)
      // A little day-to-day wobble that does not depend on how many other numbers were drawn.
      const wobble = (hash32(`${base}:w:${i}`) / 4294967296 - 0.5) * 1.2
      return round(trend + wobble, 1)
    },
    gapAt(i) {
      for (const g of spec.gaps) if (i >= g.from && i < g.from + g.days) return g.kind
      return null
    },
    daysSinceGap(i) {
      let best: { kind: Gap['kind']; days: number } | null = null
      for (const g of spec.gaps) {
        const end = g.from + g.days
        if (i >= end && (best === null || i - end < best.days)) best = { kind: g.kind, days: i - end }
      }
      return best
    },
    iso: (i) => dayToIso(day0 + i),
  }
}

/** Short, ordered ids: a letter for the table and a base-36 counter. */
export function idMaker(tag: string): () => string {
  let n = 0
  return () => `${tag}${(n++).toString(36)}`
}

/**
 * A row without its empty columns, with the sync columns filled in. `at` is the time the row was last written
 * (epoch ms); undefined and null values are dropped so the table default applies.
 */
export function row(at: number | null, cols: Record<string, Json | undefined>): PersonaRow {
  const out: PersonaRow = {}
  for (const k of Object.keys(cols)) {
    const v = cols[k]
    // JSON has no negative zero, so write a plain zero and the file reads back equal.
    if (v !== undefined && v !== null) out[k] = typeof v === 'number' && v === 0 ? 0 : v
  }
  if (at !== null) out.updated_at = at
  return out
}

/** A smooth 0..1 rise: t / (t + tau). Gains come fast early and slow down. */
export const rise = (t: number, tau: number): number => (t <= 0 ? 0 : t / (t + tau))

/** Times a persona's clock can reach: the end of the last day. */
export const endMs = (c: GenCtx): number => (c.day0 + c.days) * DAY_MS - 1

export { clamp }
