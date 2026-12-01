// SPDX-License-Identifier: Apache-2.0

/**
 * A small seeded random generator. Same seed, same numbers, on every machine.
 *
 * Only + - * / and sqrt are used on floats (the language guarantees those are exact), never Math.sin, Math.log
 * or Math.exp, whose last digit can differ between engines. Every value that ends up in a row is rounded.
 */

/** FNV-1a over a string: turns a label into a 32-bit number. */
export function hash32(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number
  /** Whole number in [lo, hi], both included. */
  int(lo: number, hi: number): number
  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number
  chance(p: number): boolean
  /** Roughly normal, mean 0, spread 1 (sum of four uniforms, so it never goes past about 3.5). */
  gauss(): number
  pick<T>(items: readonly T[]): T
  /** Pick by weight: [[item, weight], ...]. */
  weighted<T>(items: ReadonlyArray<readonly [T, number]>): T
  /** A new array in random order. */
  shuffle<T>(items: readonly T[]): T[]
  /** An independent stream for a named part of the work, so adding a part never shifts the others. */
  fork(label: string): Rng
}

export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const rng: Rng = {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    range: (lo, hi) => lo + next() * (hi - lo),
    chance: (p) => next() < p,
    gauss: () => (next() + next() + next() + next() - 2) * 1.7320508075688772,
    pick: (items) => items[Math.floor(next() * items.length)],
    weighted(items) {
      let total = 0
      for (const [, w] of items) total += w
      let r = next() * total
      for (const [item, w] of items) {
        r -= w
        if (r < 0) return item
      }
      return items[items.length - 1][0]
    },
    shuffle(items) {
      const out = items.slice()
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        const t = out[i]
        out[i] = out[j]
        out[j] = t
      }
      return out
    },
    fork: (label) => makeRng(hash32(`${seed}:${label}`)),
  }
  return rng
}

export const round = (v: number, places = 0): number => {
  const k = places === 0 ? 1 : places === 1 ? 10 : places === 2 ? 100 : 1000
  return Math.round(v * k) / k
}
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
