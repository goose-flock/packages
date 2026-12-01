// SPDX-License-Identifier: Apache-2.0

/**
 * Nibbl rows: foods, diary entries, targets, training-day adjustments and settings. Shapes follow Nibbl's
 * `src/data/schema.ts` (version 1). Every food is a custom food, so a persona never collides with the starter
 * set the app seeds on first launch.
 */
import { atMinute, weekday } from './dates.js'
import { clamp, idMaker, row, type GenCtx } from './context.js'
import { FOODS, FOOD_BY_KEY, type FoodDef, type FoodTag } from './foods.js'
import type { Goal } from './people.js'
import { round } from './rng.js'
import type { SessionInfo } from './repr.js'
import type { AppRows, Json, PersonaRow } from './types.js'

type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack'
const SLOT_SHARE: Record<Slot, number> = { breakfast: 0.24, lunch: 0.31, dinner: 0.34, snack: 0.11 }
const SLOT_MINUTE: Record<Slot, number> = { breakfast: 7 * 60 + 30, lunch: 12 * 60 + 45, dinner: 19 * 60 + 15, snack: 16 * 60 }
const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 } as const
const CAL_ADJ: Record<Goal, Record<'gentle' | 'balanced' | 'precise', number>> = {
  maintain: { gentle: 0, balanced: 0, precise: 0 },
  fat_loss: { gentle: -0.1, balanced: -0.15, precise: -0.2 },
  muscle_gain: { gentle: 0.05, balanced: 0.1, precise: 0.12 },
  performance: { gentle: 0.03, balanced: 0.06, precise: 0.08 },
}
const PROTEIN_PER_KG: Record<Goal, number> = { maintain: 1.4, fat_loss: 1.9, muscle_gain: 1.9, performance: 1.6 }

/** Which foods this person can eat, from diet and allergies. */
function allowed(c: GenCtx): FoodDef[] {
  const bad = new Set<FoodTag>()
  const diet = c.spec.profile.diet
  if (diet === 'vegan') for (const t of ['meat', 'fish', 'dairy', 'egg', 'honey'] as const) bad.add(t)
  if (diet === 'vegetarian') for (const t of ['meat', 'fish'] as const) bad.add(t)
  if (diet === 'gluten-free') bad.add('gluten')
  for (const a of c.spec.allergens) {
    if (a === 'peanut') bad.add('peanut')
    if (a === 'tree nuts') bad.add('nuts')
    if (a === 'gluten') bad.add('gluten')
  }
  // 'nuts' tagged foods that are only peanuts-allergy relevant stay for peanut allergy unless tagged peanut too.
  return FOODS.filter((f) => !f.tags.some((t) => bad.has(t)))
}

const ageOf = (range: string): number => {
  const [a, b] = range.split('-').map(Number)
  return Math.floor((a + b) / 2)
}

export function genNibbl(c: GenCtx, sessions: SessionInfo[]): AppRows {
  const sp = c.spec.nibbl
  const prof = c.spec.profile
  const r = c.rng('nibbl')
  const pool = allowed(c)
  const nextEntry = idMaker('n')
  const nextTarget = idMaker('k')
  const nextAdj = idMaker('a')

  // Targets: a first estimate, then a new one about every six months as the weight moves.
  const age = ageOf(prof.ageRange)
  const targets: PersonaRow[] = []
  const targetAt: Array<{ from: number; kcal: number }> = []
  const startDay = sp.startOffset
  for (let d = startDay, k = 0; d < c.days; d += 182, k++) {
    const w = c.weightAt(d)
    const bmr = 10 * w + 6.25 * prof.heightCm - 5 * age + (prof.sex === 'male' ? 5 : -161)
    const kcal = Math.round((bmr * ACTIVITY[sp.activity] * (1 + CAL_ADJ[sp.goal][sp.strictness])) / 10) * 10
    const protein = Math.round(Math.min(w * PROTEIN_PER_KG[sp.goal], (kcal * 0.3) / 4))
    const fat = Math.round((kcal * 0.27) / 9)
    const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4))
    const at = atMinute(c.day0 + d, 8 * 60)
    targets.push(row(at, { id: nextTarget(), effective_from: c.iso(d), kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, water_ml: sp.activity === 'active' ? 2800 : 2200, source: k === 0 ? 'estimate' : 'manual' }))
    targetAt.push({ from: d, kcal })
  }
  const kcalOn = (d: number): number => {
    let out = targetAt[0].kcal
    for (const t of targetAt) if (d >= t.from) out = t.kcal
    return out
  }

  const used = new Map<string, string>() // food key -> id
  const useCount = new Map<string, number>()
  const nextFood = idMaker('f')
  const foodId = (def: FoodDef): string => {
    let id = used.get(def.key)
    if (!id) {
      id = nextFood()
      used.set(def.key, id)
    }
    useCount.set(def.key, (useCount.get(def.key) ?? 0) + 1)
    return id
  }
  const byRole = (role: FoodDef['role']): FoodDef[] => pool.filter((f) => f.role === role)
  const bfBase = byRole('bf_base')
  const bfExtra = byRole('bf_extra')
  const dishes = byRole('dish')
  const proteins = byRole('protein')
  const carbs = byRole('carb')
  const vegs = byRole('veg')
  const snacks = pool.filter((f) => f.role === 'snack')
  const extras = byRole('extra')

  // A person has habits: a short list of favourites to come back to.
  const favBf = r.shuffle(bfBase).slice(0, 3)
  const favBfExtra = r.shuffle(bfExtra).slice(0, 3)
  const favDish = r.shuffle(dishes).slice(0, Math.min(dishes.length, 5))
  const favProtein = r.shuffle(proteins.filter((p) => p.key !== 'whey' && p.key !== 'plant_protein')).slice(0, 3)
  const favCarb = r.shuffle(carbs).slice(0, 3)
  const favVeg = r.shuffle(vegs).slice(0, 2)
  const favSnack = r.shuffle(snacks).slice(0, 4)
  const shake = pool.find((f) => f.key === 'whey') ?? pool.find((f) => f.key === 'plant_protein')
  const suppFood: PersonaRow | null = sp.supplement
    ? row(c.day0 * 86_400_000 + 3_600_000, { id: 'fsupp', source: 'custom', name: sp.supplement, normalized_name: sp.supplement.toLowerCase(), base_unit: 'serving', basis_amount: 1, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, is_supplement: 1, complete: 1 })
    : null

  const entries: PersonaRow[] = []
  const entrySource = (): string => r.weighted<string>([['recent', 0.45], ['search', 0.3], ['copy', 0.15], ['manual', 0.1]])

  /** One diary entry: quantity of a food, rounded the way a person would enter it. */
  function add(day: number, slot: Slot, def: FoodDef, budgetKcal: number, k: number): number {
    const id = foodId(def)
    let qty: number
    let label: string | undefined
    let count: number | undefined
    if (def.unit === 'serving') {
      qty = clamp(Math.round(budgetKcal / def.kcal), def.qty[0], def.qty[1] + 1)
    } else {
      const raw = (budgetKcal / def.kcal) * 100
      const step = def.unit === 'g' && def.kcal > 400 ? 1 : 5
      qty = clamp(Math.round(raw / step) * step, def.qty[0], Math.round(def.qty[1] * 1.8))
      const port = def.portions?.[0]
      if (port && r.chance(0.5)) {
        const n = Math.max(1, Math.round(qty / port[1]))
        qty = n * port[1]
        label = port[0]
        count = n
      }
    }
    const basis = def.unit === 'serving' ? 1 : 100
    const m = qty / basis
    const at = atMinute(c.day0 + day, SLOT_MINUTE[slot] + r.int(-35, 35) + k)
    const e = row(at, {
      id: nextEntry(), date: c.iso(day), slot, food_id: id, name: def.name, quantity: qty, unit: def.unit, portion_label: label, portion_count: count,
      kcal: Math.round(def.kcal * m), protein_g: round(def.p * m, 1), carbs_g: round(def.c * m, 1), fat_g: round(def.f * m, 1),
      fiber_g: def.fiber !== undefined ? round(def.fiber * m, 1) : undefined, logged_at: at, source: entrySource(),
      note: r.chance(0.02) ? 'Guessed the amount.' : undefined,
    })
    entries.push(e)
    return e.kcal as number
  }

  const trainingByDay = new Map<number, SessionInfo>()
  for (const s of sessions) trainingByDay.set(s.day, s)
  const adjustments: PersonaRow[] = []

  // Which weeks are logged. Everyone starts keen.
  const weekOn: boolean[] = []
  for (let w = 0; w <= Math.ceil(c.days / 7); w++) weekOn.push(w < 3 + Math.floor(sp.startOffset / 7) || r.chance(Math.min(1, sp.diligence * 1.05)))
  const low = sp.diligence < 0.4

  for (let d = startDay; d < c.days; d++) {
    const gap = c.gapAt(d)
    const on = weekOn[Math.floor(d / 7)]
    let pDay = on ? 0.93 : 0.08
    if (gap === 'travel') pDay *= 0.35
    if (gap === 'illness') pDay *= 0.6
    if (!r.chance(pDay)) continue

    const day = weekday(c.day0 + d)
    const train = trainingByDay.get(d)
    let dayKcal = kcalOn(d) * (day === 5 ? 1.1 : day === 6 ? 1.05 : 1) * (0.9 + 0.2 * r.next())
    if (sp.goal === 'fat_loss') dayKcal *= 0.97
    if (sp.goal === 'muscle_gain') dayKcal *= 1.02
    if (train && sp.trainingAdjust) {
      const extra = Math.round((train.minutes * 6) / 2 / 10) * 10
      dayKcal += extra
      adjustments.push(
        row(atMinute(c.day0 + d, 6 * 60), {
          id: nextAdj(), date: c.iso(d), source: 'repr', source_ref: train.id, kcal: extra, protein_g: Math.round((extra * 0.2) / 4),
          carbs_g: Math.round((extra * 0.55) / 4), fat_g: Math.round((extra * 0.25) / 9), reason: `${train.name}, ${train.minutes} min`,
          context: { kind: 'strength', minutes: train.minutes },
        }),
      )
    }

    const slots: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack']
    for (const slot of slots) {
      if (slot === 'snack' && !r.chance(0.55)) continue
      if (low && !r.chance(slot === 'dinner' ? 0.85 : slot === 'lunch' ? 0.45 : 0.25)) continue
      const budget = dayKcal * SLOT_SHARE[slot] * (0.85 + 0.3 * r.next())
      // More than one entry in a meal: what the first one leaves over goes to a second, sometimes a third.
      let left = budget
      let n = 0
      const more = (): boolean => n < 3 && left > budget * 0.2 && r.chance(sp.entriesPerMeal - 1 + 0.2 / n)
      const put = (def: FoodDef, share: number): void => {
        left -= add(d, slot, def, left * share, n)
        n++
      }
      if (slot === 'snack') {
        put(r.pick(favSnack.length ? favSnack : snacks), 1)
      } else if (slot === 'breakfast') {
        put(r.pick(favBf), 0.75)
        if (more() && favBfExtra.length) put(r.pick(favBfExtra), 1)
        if (suppFood && r.chance(0.9)) {
          // The supplement is one more entry at breakfast.
          const at = atMinute(c.day0 + d, SLOT_MINUTE.breakfast + 5)
          entries.push(row(at, { id: nextEntry(), date: c.iso(d), slot, food_id: 'fsupp', name: sp.supplement!, quantity: 1, unit: 'serving', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, is_supplement: 1, logged_at: at, source: 'recent' }))
          useCount.set('__supp', (useCount.get('__supp') ?? 0) + 1)
        }
      } else if (favDish.length && r.chance(0.6)) {
        put(r.pick(favDish), 0.85)
        if (more() && favVeg.length) put(r.pick(favVeg), 1)
        if (more() && favCarb.length) put(r.pick(favCarb), 1)
      } else {
        put(favProtein.length ? r.pick(favProtein) : r.pick(dishes), 0.55)
        if (favCarb.length && (more() || r.chance(0.45))) put(r.pick(favCarb), 0.75)
        if (more()) put(favVeg.length && r.chance(0.6) ? r.pick(favVeg) : r.pick(extras.length ? extras : vegs), 1)
      }
    }
    if (shake && (sp.goal === 'muscle_gain' || sp.goal === 'performance') && train && r.chance(0.6)) {
      add(d, 'snack', shake, shake.kcal, 5)
    }
  }

  // Food rows, for what was used. The most-logged few are favourites.
  const ranked = [...useCount.entries()].filter(([k]) => k !== '__supp').sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const fav = new Set(ranked.slice(0, 6))
  const foodRows: PersonaRow[] = []
  const at0 = c.day0 * 86_400_000 + 3_600_000
  for (const [key, id] of used) {
    const def = FOOD_BY_KEY.get(key)!
    foodRows.push(
      row(at0, {
        id, source: 'custom', name: def.name, normalized_name: def.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), base_unit: def.unit,
        basis_amount: def.unit === 'serving' ? 1 : 100, kcal: def.kcal, protein_g: def.p, carbs_g: def.c, fat_g: def.f, fiber_g: def.fiber,
        portions: def.portions ? def.portions.map(([label, amount]) => ({ label, amount })) : [], complete: 1, favorite: fav.has(key) ? 1 : undefined,
        provenance: { from: 'entered by hand' },
      }),
    )
  }
  if (suppFood && useCount.has('__supp')) foodRows.push(suppFood)
  entries.sort((a, b) => (a.logged_at as number) - (b.logged_at as number))

  const at1 = c.day0 * 86_400_000 + 86_400_000
  const settings: PersonaRow[] = [
    row(at1, {
      id: 'profile',
      value: { sex: prof.sex, age, heightCm: prof.heightCm, weightKg: c.weightAt(startDay), activityLevel: sp.activity, goal: sp.goal, strictness: sp.strictness } as Json,
    }),
    row(at1, { id: 'waterUnit', value: 'ml' }),
    row(at1, { id: 'trainingAdjust', value: { enabled: sp.trainingAdjust, eatBackPct: 50, weightKg: round(prof.endWeightKg, 1) } }),
    row(at1, { id: 'offEnabled', value: false }),
  ]
  return { food: foodRows, meal_entry: entries, target: targets, target_adjustment: adjustments, setting: settings }
}
