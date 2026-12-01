// SPDX-License-Identifier: Apache-2.0

/**
 * Repr rows: exercises, workout templates, sessions with their sets, personal records, check-ins, the profile,
 * goals, settings and Goosie memories. Shapes follow Repr's `src/data/schema.ts` (version 3).
 */
import { atMinute, dayToIso } from './dates.js'
import { clamp, idMaker, rise, row, type GenCtx } from './context.js'
import type { LiftStyle } from './people.js'
import { round } from './rng.js'
import type { AppRows, Json, PersonaRow } from './types.js'

type Mt = 'weight_and_reps' | 'bodyweight_reps' | 'duration_only'

interface ExDef {
  key: string
  name: string
  mt: Mt
  cat: 'strength' | 'flexibility'
  equip: string
  prim: string[]
  sec: string[]
  lower: boolean
  compound: boolean
  /** weight_and_reps: top working weight as a multiple of body weight, and the step between plates. */
  ratio?: number
  inc?: number
  /** bodyweight_reps: reps at the start and later. duration_only: seconds at the start and later. */
  span?: [number, number]
}

const EX: ExDef[] = [
  { key: 'back_squat', name: 'Back squat', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['quads', 'glutes'], sec: ['hamstrings', 'lower_back', 'core'], lower: true, compound: true, ratio: 1.5, inc: 2.5 },
  { key: 'bench_press', name: 'Bench press', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['chest'], sec: ['triceps', 'delts'], lower: false, compound: true, ratio: 1.15, inc: 2.5 },
  { key: 'deadlift', name: 'Deadlift', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['hamstrings', 'glutes', 'lower_back'], sec: ['quads', 'traps', 'forearms'], lower: true, compound: true, ratio: 1.9, inc: 5 },
  { key: 'overhead_press', name: 'Overhead press', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['delts'], sec: ['triceps', 'core'], lower: false, compound: true, ratio: 0.7, inc: 1.25 },
  { key: 'barbell_row', name: 'Barbell row', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['lats', 'traps'], sec: ['biceps', 'lower_back'], lower: false, compound: true, ratio: 0.95, inc: 2.5 },
  { key: 'romanian_deadlift', name: 'Romanian deadlift', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['hamstrings', 'glutes'], sec: ['lower_back'], lower: true, compound: true, ratio: 1.3, inc: 2.5 },
  { key: 'incline_db_press', name: 'Incline dumbbell press', mt: 'weight_and_reps', cat: 'strength', equip: 'dumbbell', prim: ['chest', 'delts'], sec: ['triceps'], lower: false, compound: false, ratio: 0.36, inc: 2 },
  { key: 'lat_pulldown', name: 'Lat pulldown', mt: 'weight_and_reps', cat: 'strength', equip: 'cable', prim: ['lats'], sec: ['biceps'], lower: false, compound: false, ratio: 0.95, inc: 2.5 },
  { key: 'seated_row', name: 'Seated cable row', mt: 'weight_and_reps', cat: 'strength', equip: 'cable', prim: ['lats', 'traps'], sec: ['biceps'], lower: false, compound: false, ratio: 0.9, inc: 2.5 },
  { key: 'leg_press', name: 'Leg press', mt: 'weight_and_reps', cat: 'strength', equip: 'machine', prim: ['quads', 'glutes'], sec: ['hamstrings'], lower: true, compound: true, ratio: 2.8, inc: 5 },
  { key: 'db_curl', name: 'Dumbbell curl', mt: 'weight_and_reps', cat: 'strength', equip: 'dumbbell', prim: ['biceps'], sec: ['forearms'], lower: false, compound: false, ratio: 0.2, inc: 1 },
  { key: 'triceps_pushdown', name: 'Triceps pushdown', mt: 'weight_and_reps', cat: 'strength', equip: 'cable', prim: ['triceps'], sec: [], lower: false, compound: false, ratio: 0.55, inc: 2.5 },
  { key: 'lateral_raise', name: 'Lateral raise', mt: 'weight_and_reps', cat: 'strength', equip: 'dumbbell', prim: ['delts'], sec: [], lower: false, compound: false, ratio: 0.1, inc: 1 },
  { key: 'leg_curl', name: 'Leg curl', mt: 'weight_and_reps', cat: 'strength', equip: 'machine', prim: ['hamstrings'], sec: ['calves'], lower: true, compound: false, ratio: 0.6, inc: 2.5 },
  { key: 'calf_raise', name: 'Standing calf raise', mt: 'weight_and_reps', cat: 'strength', equip: 'machine', prim: ['calves'], sec: [], lower: true, compound: false, ratio: 1.4, inc: 5 },
  { key: 'goblet_squat', name: 'Goblet squat', mt: 'weight_and_reps', cat: 'strength', equip: 'dumbbell', prim: ['quads', 'glutes'], sec: ['core'], lower: true, compound: true, ratio: 0.42, inc: 2 },
  { key: 'db_lunge', name: 'Dumbbell lunge', mt: 'weight_and_reps', cat: 'strength', equip: 'dumbbell', prim: ['quads', 'glutes'], sec: ['hamstrings'], lower: true, compound: false, ratio: 0.32, inc: 2 },
  { key: 'hip_thrust', name: 'Hip thrust', mt: 'weight_and_reps', cat: 'strength', equip: 'barbell', prim: ['glutes'], sec: ['hamstrings'], lower: true, compound: true, ratio: 1.7, inc: 5 },
  { key: 'chest_press', name: 'Machine chest press', mt: 'weight_and_reps', cat: 'strength', equip: 'machine', prim: ['chest'], sec: ['triceps', 'delts'], lower: false, compound: true, ratio: 0.9, inc: 2.5 },
  { key: 'db_shoulder_press', name: 'Dumbbell shoulder press', mt: 'weight_and_reps', cat: 'strength', equip: 'dumbbell', prim: ['delts'], sec: ['triceps'], lower: false, compound: true, ratio: 0.3, inc: 2 },
  { key: 'pull_up', name: 'Pull-up', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['lats'], sec: ['biceps', 'forearms'], lower: false, compound: true, span: [3, 14] },
  { key: 'push_up', name: 'Push-up', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['chest'], sec: ['triceps', 'delts', 'core'], lower: false, compound: true, span: [8, 36] },
  { key: 'dip', name: 'Dip', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['triceps', 'chest'], sec: ['delts'], lower: false, compound: true, span: [4, 18] },
  { key: 'inverted_row', name: 'Inverted row', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['lats', 'traps'], sec: ['biceps'], lower: false, compound: false, span: [8, 24] },
  { key: 'pike_push_up', name: 'Pike push-up', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['delts'], sec: ['triceps'], lower: false, compound: false, span: [5, 18] },
  { key: 'knee_raise', name: 'Hanging knee raise', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['abs'], sec: ['forearms'], lower: false, compound: false, span: [6, 18] },
  { key: 'bw_squat', name: 'Bodyweight squat', mt: 'bodyweight_reps', cat: 'strength', equip: 'bodyweight', prim: ['quads', 'glutes'], sec: [], lower: true, compound: false, span: [15, 40] },
  { key: 'plank', name: 'Plank', mt: 'duration_only', cat: 'strength', equip: 'bodyweight', prim: ['abs', 'core'], sec: [], lower: false, compound: false, span: [30, 120] },
  { key: 'dead_hang', name: 'Dead hang', mt: 'duration_only', cat: 'strength', equip: 'bodyweight', prim: ['forearms', 'lats'], sec: [], lower: false, compound: false, span: [20, 75] },
  { key: 'l_sit', name: 'L-sit', mt: 'duration_only', cat: 'strength', equip: 'bodyweight', prim: ['abs', 'triceps'], sec: ['quads'], lower: false, compound: false, span: [5, 25] },
]
const EXBY = new Map(EX.map((e) => [e.key, e]))

/** [exercise, sets, rep floor, rep ceiling]. For holds the two numbers are ignored. */
type Item = [string, number, number, number]
interface Template {
  name: string
  items: Item[]
}

const TEMPLATES: Record<LiftStyle, Template[]> = {
  fullbody: [
    { name: 'Full body A', items: [['back_squat', 3, 5, 8], ['bench_press', 3, 6, 10], ['barbell_row', 3, 8, 10], ['plank', 2, 0, 0]] },
    { name: 'Full body B', items: [['romanian_deadlift', 3, 6, 10], ['overhead_press', 3, 6, 10], ['lat_pulldown', 3, 8, 12], ['goblet_squat', 2, 10, 12]] },
  ],
  upperlower: [
    { name: 'Upper A', items: [['bench_press', 4, 5, 8], ['barbell_row', 4, 6, 10], ['overhead_press', 3, 8, 10], ['lat_pulldown', 3, 8, 12], ['db_curl', 3, 10, 12], ['triceps_pushdown', 3, 10, 12]] },
    { name: 'Lower A', items: [['back_squat', 4, 5, 8], ['romanian_deadlift', 3, 8, 10], ['leg_press', 3, 10, 12], ['leg_curl', 3, 10, 12], ['calf_raise', 4, 10, 15]] },
    { name: 'Upper B', items: [['overhead_press', 4, 6, 8], ['pull_up', 4, 5, 10], ['incline_db_press', 3, 8, 12], ['seated_row', 3, 8, 12], ['lateral_raise', 3, 12, 15], ['db_curl', 2, 10, 12]] },
    { name: 'Lower B', items: [['deadlift', 3, 3, 5], ['db_lunge', 3, 8, 10], ['hip_thrust', 3, 8, 12], ['leg_curl', 3, 10, 12], ['calf_raise', 3, 10, 15]] },
  ],
  ppl: [
    { name: 'Push', items: [['bench_press', 4, 6, 10], ['overhead_press', 3, 8, 10], ['incline_db_press', 3, 8, 12], ['lateral_raise', 3, 12, 15], ['triceps_pushdown', 3, 10, 12]] },
    { name: 'Pull', items: [['deadlift', 3, 4, 6], ['pull_up', 3, 5, 10], ['lat_pulldown', 3, 8, 12], ['seated_row', 3, 8, 12], ['db_curl', 3, 10, 12]] },
    { name: 'Legs', items: [['back_squat', 4, 6, 10], ['romanian_deadlift', 3, 8, 10], ['leg_press', 3, 10, 12], ['leg_curl', 3, 10, 12], ['calf_raise', 4, 10, 15]] },
  ],
  calisthenics: [
    { name: 'Push', items: [['push_up', 4, 8, 20], ['dip', 4, 5, 12], ['pike_push_up', 3, 6, 12], ['plank', 2, 0, 0]] },
    { name: 'Pull', items: [['pull_up', 4, 4, 10], ['inverted_row', 3, 8, 15], ['dead_hang', 2, 0, 0], ['knee_raise', 3, 8, 15]] },
    { name: 'Legs and core', items: [['bw_squat', 4, 15, 30], ['db_lunge', 3, 8, 12], ['knee_raise', 3, 8, 15], ['l_sit', 3, 0, 0]] },
  ],
}

const NO_BARBELL: Record<string, string> = {
  back_squat: 'leg_press', bench_press: 'chest_press', barbell_row: 'seated_row', overhead_press: 'db_shoulder_press',
  deadlift: 'hip_thrust', romanian_deadlift: 'leg_curl', hip_thrust: 'leg_curl',
}

const NOTES = [
  'Slept badly, kept it short.', 'Felt strong today.', 'New best on the first lift.', 'The gym was crowded.',
  'Left a rep or two in reserve.', 'Warm-up took longer than usual.', 'Shoulders were tight early on.',
]

export interface SessionInfo {
  id: string
  /** Day index from the first day of the data. */
  day: number
  name: string
  minutes: number
}

const hasInjury = (c: GenCtx): boolean => c.spec.gaps.some((g) => g.kind === 'injury')

export function genRepr(c: GenCtx): { rows: AppRows; sessions: SessionInfo[] } {
  const sp = c.spec.repr
  const r = c.rng('repr')
  const bw0 = c.spec.profile.startWeightKg
  const sexMul = c.spec.profile.sex === 'female' ? 0.68 : 1
  const startFrac = sp.level === 'beginner' ? 0.5 : sp.level === 'intermediate' ? 0.72 : 0.86
  const tau = sp.level === 'beginner' ? 150 : sp.level === 'intermediate' ? 300 : 500
  const nextEx = idMaker('x')
  const nextSess = idMaker('s')
  const nextSx = idMaker('e')
  const nextSet = idMaker('t')
  const nextPr = idMaker('r')
  const nextChk = idMaker('c')

  const tpls = TEMPLATES[sp.style].map((t) => {
    const seen = new Set<string>()
    const items: Item[] = []
    for (const it of t.items) {
      const key = sp.noBarbell && NO_BARBELL[it[0]] ? NO_BARBELL[it[0]] : it[0]
      if (seen.has(key)) continue
      seen.add(key)
      items.push([key, it[1], it[2], it[3]])
    }
    return { name: t.name, items }
  })

  // Exercise rows, only for what this persona uses.
  const used = new Set<string>()
  for (const t of tpls) for (const it of t.items) used.add(it[0])
  const exId = new Map<string, string>()
  const exercise: PersonaRow[] = []
  const at0 = c.day0 * 86_400_000 + 3_600_000
  for (const d of EX) {
    if (!used.has(d.key)) continue
    const id = nextEx()
    exId.set(d.key, id)
    exercise.push(
      row(at0, {
        id, name: d.name, normalized_name: d.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), source: 'custom',
        category: d.cat, measurement_type: d.mt, equipment_type: d.equip,
        units: d.mt === 'weight_and_reps' ? ['kg', 'reps'] : d.mt === 'bodyweight_reps' ? ['bodyweight', 'reps', 'kg'] : ['time'],
        muscle_targets: d.prim, secondary_muscle_targets: d.sec,
      }),
    )
  }

  // Workout templates.
  const workout: PersonaRow[] = []
  const block: PersonaRow[] = []
  const blockEx: PersonaRow[] = []
  const wid: string[] = []
  const nextBlockEx = idMaker('q')
  tpls.forEach((t, i) => {
    const id = `w${i}`
    wid.push(id)
    workout.push(row(at0, { id, name: t.name, est_minutes: 40 + t.items.length * 5 }))
    block.push(row(at0, { id: `b${i}`, workout_id: id, position: 0, type: 'straight', purpose: 'strength' }))
    t.items.forEach((it, pos) => {
      const def = EXBY.get(it[0])!
      blockEx.push(
        row(at0, {
          id: nextBlockEx(), block_id: `b${i}`, position: pos, exercise_id: exId.get(it[0])!, sets: it[1],
          reps_min: def.mt === 'weight_and_reps' || def.mt === 'bodyweight_reps' ? it[2] : undefined,
          reps_max: def.mt === 'weight_and_reps' || def.mt === 'bodyweight_reps' ? it[3] : undefined,
          duration_sec: def.mt === 'duration_only' ? def.span![0] : undefined,
          load_kg: def.mt === 'weight_and_reps' ? workingKg(def, 0) : undefined,
          rest_sec: def.compound ? 150 : 75, rpe_target: 8,
        }),
      )
    })
  })

  /** The working load for a lift t days in: climbs fast at first, then slowly. */
  function workingKg(def: ExDef, t: number): number {
    const cap = def.ratio! * bw0 * sexMul * sp.strength
    const raw = cap * (startFrac + (1 - startFrac) * 0.75 * rise(t, tau))
    return Math.max(def.inc!, round(Math.round(raw / def.inc!) * def.inc!, 2))
  }
  /** Bodyweight reps or hold seconds t days in. */
  function skillValue(def: ExDef, t: number): number {
    const [a, b] = def.span!
    const scaled = a + (b - a) * (startFrac - 0.2 + (1 - startFrac + 0.2) * 0.8 * rise(t, tau))
    return Math.max(1, Math.round(clamp(scaled, a, b)))
  }

  const session: PersonaRow[] = []
  const sessionEx: PersonaRow[] = []
  const sets: PersonaRow[] = []
  const prs: PersonaRow[] = []
  const checkIns: PersonaRow[] = []
  const infos: SessionInfo[] = []
  const best = new Map<string, number>()

  let done = 0
  let carry = false
  let lastBeforeInjury: PersonaRow | null = null
  for (let i = sp.startOffset; i < c.days; i++) {
    const planned = sp.days.includes(((c.day0 + i + 3) % 7 + 7) % 7)
    const gap = c.gapAt(i)
    if (!planned && !carry) continue
    carry = false
    let p = sp.adherence
    if (gap === 'illness') p = 0
    else if (gap === 'travel') p = 0.2
    else if (gap === 'injury') p = sp.adherence * 0.75
    if (!r.chance(p)) {
      if (planned && gap === null && r.chance(0.35)) carry = true
      continue
    }

    const rehab = gap === 'injury'
    const tpl = tpls[done % tpls.length]
    done++
    const items = rehab ? tpl.items.filter((it) => !EXBY.get(it[0])!.lower) : tpl.items
    if (!items.length) continue

    const since = c.daysSinceGap(i)
    const detrain = since && since.days < 14 && since.kind !== 'travel' ? (since.kind === 'injury' ? 0.85 : 0.92) : 1
    const week = Math.floor(i / 7)
    const deload = week % 8 === 7 ? 0.85 : 1
    const bad = r.chance(0.08) ? 0.95 : 1

    const sid = nextSess()
    const start = atMinute(c.day0 + i, sp.startMinute + r.int(-25, 25))
    let t = start + 4 * 60_000
    const sessionSets: PersonaRow[] = []
    const sessionExs: PersonaRow[] = []
    const sessionPrs: PersonaRow[] = []
    let firstCompound = true

    items.forEach(([key, nSets, lo, hi], pos) => {
      const def = EXBY.get(key)!
      const sx = nextSx()
      const nS = Math.max(1, nSets - (deload < 1 ? 1 : 0))
      sessionExs.push(
        row(0, { id: sx, session_id: sid, position: pos, exercise_id: exId.get(key)!, exercise_name: def.name, measurement_type: def.mt }),
      )
      const work: Array<{ id: string; reps?: number; kg?: number; sec?: number }> = []
      let setPos = 0
      const push = (kind: 'work' | 'warmup', v: { reps?: number; kg?: number; sec?: number; rpe?: number }, restSec: number): string => {
        t += (v.sec ? v.sec : 40) * 1000
        const id = nextSet()
        sessionSets.push(
          row(0, {
            id, session_exercise_id: sx, position: setPos++, kind: kind === 'warmup' ? 'warmup' : undefined,
            reps: v.reps, weight_kg: v.kg, duration_sec: v.sec, rpe: v.rpe, rest_sec: restSec || undefined, completed_at: t,
          }),
        )
        t += restSec * 1000
        return id
      }
      const rest = def.compound ? Math.round((150 + r.int(-30, 30)) / 5) * 5 : Math.round((75 + r.int(-15, 15)) / 5) * 5

      if (def.mt === 'weight_and_reps') {
        const top = workingKg(def, i) * deload * detrain * bad
        const kg = Math.max(def.inc!, round(Math.round(top / def.inc!) * def.inc!, 2))
        if (firstCompound && def.compound && kg >= 30) {
          push('warmup', { reps: 5, kg: Math.max(20, round(Math.round((kg * 0.5) / 2.5) * 2.5, 1)) }, 60)
          push('warmup', { reps: 3, kg: Math.max(20, round(Math.round((kg * 0.75) / 2.5) * 2.5, 1)) }, 90)
        }
        if (def.compound) firstCompound = false
        const repTop = lo + Math.round((hi - lo) * (0.35 + 0.65 * r.next()))
        for (let s = 0; s < nS; s++) {
          const reps = clamp(repTop - Math.floor(s * 0.6 + r.next() * 0.9), Math.max(1, lo - 1), hi)
          const rpe = clamp(round(Math.round((7 + s * 0.6 + r.gauss() * 0.4) * 2) / 2, 1), 6, 10)
          const id = push('work', { reps, kg, rpe }, s === nS - 1 ? 0 : rest)
          work.push({ id, reps, kg })
        }
      } else if (def.mt === 'bodyweight_reps') {
        const base = skillValue(def, i) * deload * detrain * bad
        for (let s = 0; s < nS; s++) {
          const reps = Math.max(1, Math.round(base - s * 0.8 - r.next()))
          const rpe = clamp(round(Math.round((7.5 + s * 0.6 + r.gauss() * 0.4) * 2) / 2, 1), 6, 10)
          const id = push('work', { reps, rpe }, s === nS - 1 ? 0 : rest)
          work.push({ id, reps })
        }
      } else {
        const base = skillValue(def, i) * deload * detrain * bad
        for (let s = 0; s < nS; s++) {
          const sec = Math.max(5, Math.round(base - s * 2 - r.next() * 3))
          const id = push('work', { sec }, s === nS - 1 ? 0 : 45)
          work.push({ id, sec })
        }
      }
      t += 90_000

      // Personal records: the best set of the day against everything before it.
      const check = (type: string, value: number, setId: string): void => {
        const k = `${key}:${type}`
        const prev = best.get(k)
        if (prev === undefined) best.set(k, value)
        else if (value > prev + 1e-9) {
          best.set(k, value)
          sessionPrs.push(row(0, { id: nextPr(), session_id: sid, session_set_id: setId, exercise_id: exId.get(key)!, type, value: round(value, 1), previous_value: round(prev, 1), achieved_at: t }))
        }
      }
      if (def.mt === 'weight_and_reps') {
        let bw: (typeof work)[number] | null = null
        let be: (typeof work)[number] | null = null
        for (const w of work) {
          if (!bw || w.kg! > bw.kg!) bw = w
          if (!be || w.kg! * (1 + w.reps! / 30) > be.kg! * (1 + be.reps! / 30)) be = w
        }
        if (bw) check('weight', bw.kg!, bw.id)
        if (be) check('e1rm', be.kg! * (1 + be.reps! / 30), be.id)
      } else if (def.mt === 'bodyweight_reps') {
        const w = work.reduce((a, b) => (b.reps! > a.reps! ? b : a))
        check('reps', w.reps!, w.id)
      } else {
        const w = work.reduce((a, b) => (b.sec! > a.sec! ? b : a))
        check('duration', w.sec!, w.id)
      }
    })

    const end = t + 60_000
    const sessionRow = row(end, {
      id: sid, workout_id: rehab ? undefined : wid[(done - 1) % tpls.length], name: tpl.name, started_at: start, completed_at: end,
      duration_sec: Math.round((end - start) / 1000), bodyweight_kg: r.chance(0.35) ? c.weightAt(i) : undefined,
      feel: r.weighted([['right', 0.7], ['too_easy', 0.12], ['too_hard', 0.18]]), notes: r.chance(0.08) ? r.pick(NOTES) : undefined,
      source: 'app',
    })
    session.push(sessionRow)
    for (const x of sessionExs) x.updated_at = end
    for (const x of sessionSets) x.updated_at = x.completed_at as number
    for (const x of sessionPrs) x.updated_at = x.achieved_at as number
    sessionEx.push(...sessionExs)
    sets.push(...sessionSets)
    prs.push(...sessionPrs)
    infos.push({ id: sid, day: i, name: tpl.name, minutes: Math.round((end - start) / 60_000) })

    // A quick "before" check-in now and then.
    if (r.chance(0.18)) {
      checkIns.push(
        row(start - 120_000, {
          id: nextChk(), at: start - 120_000, scope: 'before', readiness: r.weighted([[2, 1], [3, 3], [4, 4], [5, 2]]),
          time_available_min: r.pick([45, 60, 75, 90]),
          soreness: r.chance(0.4) ? [r.pick(['quads', 'glutes', 'chest', 'lats', 'delts', 'hamstrings'])] : [],
        }),
      )
    }
    if (gap === null && hasInjury(c) && c.spec.gaps.some((g) => g.kind === 'injury' && i >= g.from - 8 && i < g.from)) lastBeforeInjury = sessionRow
  }

  // The session just before an injury says so, and the layoff has a few pain check-ins.
  for (const g of c.spec.gaps) {
    if (g.kind !== 'injury') continue
    if (lastBeforeInjury) {
      lastBeforeInjury.feel = 'pain'
      lastBeforeInjury.notes = 'Left knee pinched on the way down. Stopped early.'
    }
    for (let k = 0; k < 6; k++) {
      const day = g.from + 2 + k * 7
      const at = atMinute(c.day0 + day, 9 * 60 + 10)
      checkIns.push(
        row(at, {
          id: nextChk(), at, scope: 'before', feel: k < 3 ? 'pain' : 'right', pain_area: 'knee', readiness: k < 2 ? 2 : k < 4 ? 3 : 4,
          time_available_min: 30, notes: k < 3 ? 'Still sore on stairs.' : 'Better. Lighter day.',
        }),
      )
    }
  }
  checkIns.sort((a, b) => (a.at as number) - (b.at as number))

  // Profile, goals, settings, memories.
  const at1 = c.day0 * 86_400_000 + 86_400_000
  const equipment: string[] = sp.style === 'calisthenics' ? ['pull-up bar', 'rings'] : sp.noBarbell ? ['machines', 'dumbbells'] : ['barbell', 'dumbbells', 'bench', 'cable machine', 'pull-up bar']
  const endW = c.spec.profile.endWeightKg
  const injuries: string[] = hasInjury(c) ? ['left knee'] : []
  const profile = [
    row(at1, {
      id: 'me', name: c.spec.profile.name, level: sp.level, equipment, days_per_week: sp.days.length, session_minutes: 60,
      preferred_days: sp.days, body: { heightCm: c.spec.profile.heightCm, weightKg: endW, injuries }, onboarded: 1,
    }),
  ]
  const runner = c.spec.runr.plan.length
  const archetype =
    runner >= 4 ? 'endurance' : runner >= 3 && sp.days.length >= 3 ? 'hybrid-athlete'
    : sp.style === 'upperlower' ? 'strength' : sp.style === 'ppl' ? 'muscle-gain' : sp.style === 'calisthenics' ? 'bodyweight-skills' : 'general-fitness'
  const goal = [row(at1, { id: 'g0', archetype, priority: 1, active: 1, note: c.spec.profile.summary.split(':')[0] })]
  const setting = [
    row(at1, { id: 'weightUnit', value: 'kg' }),
    row(at1, { id: 'distanceUnit', value: 'km' }),
    row(at1, { id: 'defaultRestSec', value: 90 }),
    row(at1, { id: 'editHintSeen', value: true }),
    row(at1, { id: 'syncEnabled', value: false }),
  ]
  const memory: PersonaRow[] = []
  const nextMem = idMaker('m')
  const when = (frac: number): number => atMinute(c.day0 + Math.round(c.days * frac), 12 * 60)
  const addMem = (frac: number, text: string, kind: string, source: string, extra: Record<string, Json> = {}): void => {
    const at = when(frac)
    memory.push(row(at, { id: nextMem(), text, kind, source, apps: ['repr', 'nibbl'], created_at: at, ...extra }))
  }
  if (c.spec.allergens.length) addMem(0.05, `Allergic to ${c.spec.allergens.join(' and ')}`, 'food', 'said')
  if (c.spec.profile.diet !== 'omnivore') addMem(0.08, `Eats ${c.spec.profile.diet}`, 'food', 'said')
  addMem(0.12, sp.startMinute < 11 * 60 ? 'Prefers to train in the morning' : 'Prefers to train after work', 'training', 'kept')
  for (const g of c.spec.gaps) {
    if (g.kind === 'injury') {
      memory.push(
        row(atMinute(c.day0 + g.from + 1, 10 * 60), {
          id: nextMem(), text: 'Left knee: no deep squats or downhill running for now', kind: 'body', source: 'said', apps: ['repr', 'runr'],
          limit_area: 'knee', starts_on: dayToIso(c.day0 + g.from), ends_on: dayToIso(c.day0 + g.from + g.days + 28), created_at: atMinute(c.day0 + g.from + 1, 10 * 60),
        }),
      )
    }
  }

  const rows: AppRows = {
    exercise, workout, workout_block: block, workout_block_exercise: blockEx, session, session_exercise: sessionEx,
    session_set: sets, session_pr: prs, check_in: checkIns, profile, goal, setting, memory,
  }
  return { rows, sessions: infos }
}
