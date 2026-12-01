// SPDX-License-Identifier: Apache-2.0

/**
 * The persona generator: a seed in, ten believable people out, each with about two years of data in the five
 * Flock apps. Pure and deterministic: the same seed and end date give the same bytes on any machine.
 */
import { makeCtx } from './context.js'
import { isoToDay } from './dates.js'
import { genNibbl } from './nibbl.js'
import { genPantri } from './pantri.js'
import { PERSONAS } from './people.js'
import { genRecpy } from './recpy.js'
import { genRepr } from './repr.js'
import { genRunr } from './runr.js'
import { SCHEMA_VERSIONS } from './tables.js'
import type { PersonaPack } from './types.js'

/** The seed the shared persona set is made from. */
export const DEFAULT_SEED = 2026
/** The last day of the data, unless told otherwise. */
export const DEFAULT_END_DATE = '2026-11-30'
/** About two years. */
export const DEFAULT_DAYS = 730

export interface GenerateOptions {
  seed?: number
  /** Last day of the data, YYYY-MM-DD. */
  endDate?: string
  days?: number
}

export const PERSONA_IDS: readonly string[] = PERSONAS.map((p) => p.id)

export function generatePersona(id: string, opts: GenerateOptions = {}): PersonaPack {
  const spec = PERSONAS.find((p) => p.id === id)
  if (!spec) throw new Error(`No persona ${id}. Known: ${PERSONA_IDS.join(', ')}`)
  const seed = opts.seed ?? DEFAULT_SEED
  const days = opts.days ?? DEFAULT_DAYS
  const endDate = opts.endDate ?? DEFAULT_END_DATE
  const endDay = isoToDay(endDate)
  const c = makeCtx(spec, seed, endDay - days + 1, days)

  const repr = genRepr(c)
  const runr = genRunr(c)
  const nibbl = genNibbl(c, repr.sessions)
  const recpy = genRecpy(c)
  const pantri = genPantri(c, recpy)

  return {
    v: 1,
    id,
    seed,
    profile: spec.profile,
    startDate: c.iso(0),
    endDate,
    schema: { ...SCHEMA_VERSIONS },
    apps: { repr: repr.rows, runr: runr.rows, nibbl, recpy: recpy.rows, pantri },
  }
}

/** All ten personas. */
export function generatePersonas(opts: GenerateOptions = {}): PersonaPack[] {
  return PERSONA_IDS.map((id) => generatePersona(id, opts))
}
