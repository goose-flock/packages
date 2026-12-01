// SPDX-License-Identifier: Apache-2.0

/**
 * Recpy rows: recipes with ingredients, steps and tags, week plans, cook sessions, the fridge, the profile and
 * settings. Shapes follow Recpy's `src/data/schema.ts` (version 1). Shopping lists are not made here: the
 * shopping lives in Pantri's data.
 */
import { atMinute, dayToIso, weekday } from './dates.js'
import { clamp, idMaker, row, type GenCtx } from './context.js'
import { RECIPES, type RecipeDef } from './recipes.js'
import type { AppRows, Json, PersonaRow } from './types.js'

const UNIT_WORDS: Record<string, string> = {
  g: 'g', kg: 'kg', ml: 'ml', l: 'l', litre: 'l', tsp: 'tsp', tbsp: 'tbsp', can: 'can', cans: 'can', clove: 'clove', cloves: 'clove',
  cm: 'cm', stalk: 'stalk', stalks: 'stalk', bunch: 'bunch', handful: 'handful',
}

export interface ParsedIngredient {
  raw: string
  quantity: number
  unit: string | null
  item: string
  itemKey: string
  prep: string | null
}

/** "2 cloves garlic, sliced" -> 2, clove, garlic, sliced. Every library line starts with a number. */
export function parseIngredient(raw: string): ParsedIngredient {
  const m = /^(\d+(?:\.\d+)?)\s+(.*)$/.exec(raw)
  if (!m) throw new Error(`Ingredient line has no amount: ${raw}`)
  const quantity = Number(m[1])
  let rest = m[2]
  let unit: string | null = null
  const first = rest.split(' ')[0].toLowerCase()
  if (UNIT_WORDS[first] && rest.includes(' ')) {
    unit = UNIT_WORDS[first]
    rest = rest.slice(first.length + 1)
  }
  const comma = rest.indexOf(',')
  const item = (comma >= 0 ? rest.slice(0, comma) : rest).trim()
  const prep = comma >= 0 ? rest.slice(comma + 1).trim() : null
  return { raw, quantity, unit, item, itemKey: keyOf(item), prep }
}

/** Lowercase, single spaces, the last word without a plural s. */
export function keyOf(item: string): string {
  const words = item.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/)
  const last = words[words.length - 1]
  words[words.length - 1] = last.endsWith('oes') ? last.slice(0, -2) : last.length > 3 && last.endsWith('s') && !last.endsWith('ss') ? last.slice(0, -1) : last
  return words.join(' ')
}

const ALLERGEN_WORDS: Record<string, string[]> = {
  peanut: ['peanut'], 'tree nuts': ['almond', 'walnut', 'cashew', 'hazelnut', 'pecan', 'pistachio'],
}

const SUBS: Array<[string, string]> = [
  ['spinach', 'kale'], ['cream', 'coconut milk'], ['basmati rice', 'brown rice'], ['chicken breasts', 'chicken thighs'],
  ['red pepper', 'yellow pepper'], ['parsley', 'dill'], ['spaghetti', 'penne'], ['zucchini', 'aubergine'], ['lime', 'lemon'],
]
const COOK_NOTES = ['Needed more salt.', 'Doubled the spices, better.', 'Kids ate it all.', 'A bit too runny.', 'Even better the next day.', 'Skipped the garnish.']

export interface PlanWeek {
  /** Day index of the Monday. */
  start: number
  entries: Array<{ day: number; recipeId: string; servings: number }>
}

export interface RecpyOut {
  rows: AppRows
  planWeeks: PlanWeek[]
  recipes: Array<{ id: string; title: string; servings: number; ingredients: ParsedIngredient[] }>
}

interface Rec {
  def: RecipeDef
  id: string
  added: number
  taste: number
  quality: number
  ings: ParsedIngredient[]
  cooks: number
  last: number
  lastAt: number
  rating?: number
  again?: number
}

export function genRecpy(c: GenCtx): RecpyOut {
  const sp = c.spec.recpy
  const r = c.rng('recpy')
  const diet = c.spec.profile.diet
  const nextRecipe = idMaker('r')
  const nextIng = idMaker('i')
  const nextStep = idMaker('p')
  const nextNote = idMaker('v')
  const nextPlan = idMaker('l')
  const nextEntry = idMaker('g')
  const nextCook = idMaker('o')

  const bannedWords = c.spec.allergens.flatMap((a) => ALLERGEN_WORDS[a] ?? [])
  const eligible = RECIPES.filter((d) => {
    if (diet === 'vegan' && !d.tags.includes('vegan')) return false
    if (diet === 'vegetarian' && !d.tags.includes('vegan') && !d.tags.includes('vegetarian')) return false
    if (diet === 'gluten-free' && !d.tags.includes('gluten-free')) return false
    const text = d.ingredients.join(' ').toLowerCase()
    if (bannedWords.some((w) => text.includes(w))) return false
    if (c.spec.dislikes.some((w) => text.includes(w.toLowerCase().replace(/s$/, '')))) return false
    return true
  })
  const chosen = r.shuffle(eligible).slice(0, Math.min(sp.recipes, eligible.length))
  const early = Math.ceil(chosen.length * 0.4)
  const recs: Rec[] = chosen.map((def, i) => ({
    def, id: nextRecipe(), added: i < early ? sp.startOffset + r.int(0, 20) : sp.startOffset + r.int(20, Math.floor(c.days * 0.8)),
    taste: 0.3 + 1.5 * r.next(), quality: 0.45 + 0.55 * r.next(), ings: def.ingredients.map(parseIngredient), cooks: 0, last: -99, lastAt: 0,
  }))

  const cookRows: PersonaRow[] = []
  const stepRows: PersonaRow[] = []
  const planRows: PersonaRow[] = []
  const entryRows: PersonaRow[] = []
  const noteRows: PersonaRow[] = []
  const planWeeks: PlanWeek[] = []

  const pick = (day: number, exclude: Set<string> = new Set(), pool: Rec[] = recs): Rec | null => {
    let avail = pool.filter((x) => x.added <= day && !exclude.has(x.id))
    if (!avail.length) return null
    const fresh = avail.filter((x) => x.last < day - 14)
    if (fresh.length) avail = fresh
    return r.weighted(avail.map((x) => [x, x.taste] as const))
  }

  /** Cook a recipe: the session row, its step rows, and the recipe's own counters. */
  function cook(rec: Rec, day: number, minute: number, servings: number, entryId?: string): { id: string; done: boolean } {
    const id = nextCook()
    const total = (rec.def.prep + rec.def.cook) * 60
    const durSec = Math.round(total * r.range(0.9, 1.4))
    const started = atMinute(c.day0 + day, minute)
    const abandoned = r.chance(0.03)
    const completed = started + (abandoned ? Math.round(durSec * 400) : durSec * 1000)
    const n = rec.def.steps.length
    const doneSteps = abandoned ? Math.max(1, r.int(1, n - 1)) : n
    let rating: number | undefined
    if (!abandoned && r.chance(sp.rates)) rating = clamp(Math.round(2.2 + 3 * rec.quality + r.gauss() * 0.6), 1, 5)
    const sub = !abandoned && r.chance(0.12) ? SUBS.find(([o]) => rec.ings.some((i) => i.itemKey.includes(o.replace(/s$/, '')))) : undefined
    cookRows.push(
      row(abandoned ? started + 60_000 * 20 : completed, {
        id, recipe_id: rec.id, entry_id: entryId, started_at: started, completed_at: abandoned ? undefined : completed, servings,
        phase: abandoned ? 'abandoned' : 'finished', current_step: doneSteps, rating,
        would_cook_again: rating === undefined ? undefined : rating >= 4 ? 1 : rating <= 2 ? 0 : undefined,
        substitutions: sub ? [{ original: sub[0], replacement: sub[1] }] : undefined,
        notes: !abandoned && r.chance(0.07) ? r.pick(COOK_NOTES) : undefined,
      }),
    )
    for (let p = 0; p < doneSteps; p++) {
      const at = started + Math.round(((p + 1) / n) * durSec * 1000)
      stepRows.push(row(at, { id: `${id}:${p}`, session_id: id, position: p, done_at: at }))
    }
    if (!abandoned) {
      rec.cooks++
      rec.last = day
      rec.lastAt = completed
      if (rating !== undefined) {
        rec.rating = rating
        rec.again = rating >= 4 ? 1 : rating <= 2 ? 0 : undefined
        if (rating <= 2 && r.chance(0.7)) noteRows.push(row(completed + 3_600_000, { id: nextNote(), recipe_id: rec.id, at: completed + 3_600_000, text: 'Use less salt and more acid next time.' }))
      }
    }
    return { id, done: !abandoned }
  }

  // The weeks.
  let firstMonday = sp.startOffset
  while (weekday(c.day0 + firstMonday) !== 0) firstMonday++
  let prevBatch: Array<{ rec: Rec; session: string }> = []
  for (let w = firstMonday; w < c.days; w += 7) {
    let away = 0
    for (let k = 0; k < 7; k++) {
      const g = c.gapAt(w + k)
      if (g === 'travel' || g === 'illness') away++
    }
    const planned = away < 4 && r.chance(sp.planned)
    const planId = planned ? nextPlan() : ''
    const used = new Set<string>()
    const week: PlanWeek = { start: w, entries: [] }
    const dayEntries = new Map<number, { id: string; rec: Rec; servings: number; row: PersonaRow }>()
    if (planned) {
      const nDinners = clamp(Math.round(sp.cooksPerWeek + 0.8), 3, 7)
      const days = r.shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, nDinners).sort((a, b) => a - b)
      for (const dd of days) {
        const rec = pick(w + dd, used)
        if (!rec) continue
        used.add(rec.id)
        const e = row(0, { id: nextEntry(), plan_id: planId, day: dayToIso(c.day0 + w + dd), slot: 'dinner', recipe_id: rec.id, servings: sp.servings, locked: r.chance(0.15) ? 1 : undefined, status: 'planned', reasons: r.chance(0.3) ? ['uses what is in the fridge'] : [] })
        dayEntries.set(dd, { id: e.id as string, rec, servings: sp.servings, row: e })
        entryRows.push(e)
      }
      // Some evenings out.
      for (let dd = 0; dd < 7; dd++) {
        if (!dayEntries.has(dd) && r.chance(0.25)) {
          entryRows.push(row(0, { id: nextEntry(), plan_id: planId, day: dayToIso(c.day0 + w + dd), slot: 'dinner', title: 'Dinner out', servings: sp.servings, status: 'planned' }))
        }
      }
      // Prepared lunches from last Sunday's batch.
      if (sp.mealPrep && prevBatch.length) {
        for (let dd = 0; dd < 4; dd++) {
          const b = prevBatch[dd % prevBatch.length]
          entryRows.push(row(atMinute(c.day0 + w + dd, 8 * 60), { id: nextEntry(), plan_id: planId, day: dayToIso(c.day0 + w + dd), slot: 'lunch', recipe_id: b.rec.id, servings: 1, status: 'cooked', cook_session_id: b.session }))
        }
      }
    }

    // Days of the week.
    for (let dd = 0; dd < 7; dd++) {
      const d = w + dd
      const g = c.gapAt(d)
      const hit = dayEntries.get(dd)
      if (hit) {
        week.entries.push({ day: d, recipeId: hit.rec.id, servings: hit.servings })
        if (d >= c.days) continue
        if (g === 'travel' || g === 'illness' || !r.chance(0.82)) {
          hit.row.status = 'skipped'
          hit.row.updated_at = atMinute(c.day0 + d, 22 * 60)
          continue
        }
        const res = cook(hit.rec, d, 18 * 60 + 20 + r.int(-40, 40), hit.servings, hit.id)
        hit.row.status = res.done ? 'cooked' : 'skipped'
        hit.row.cook_session_id = res.id
        hit.row.updated_at = atMinute(c.day0 + d, 22 * 60)
      } else if (d < c.days && g !== 'travel' && g !== 'illness') {
        const p = planned ? 0.12 : (sp.cooksPerWeek / 7) * (dd >= 5 ? 1.15 : 1)
        if (r.chance(p)) {
          const rec = pick(d)
          if (rec) {
            cook(rec, d, 18 * 60 + 20 + r.int(-40, 40), sp.servings)
            used.add(rec.id)
          }
        }
      }
    }

    // Sunday batch cooking for the week ahead.
    prevBatch = []
    const sun = w + 6
    if (sp.mealPrep && sun < c.days && !c.gapAt(sun) && r.chance(0.8)) {
      const pool = recs.filter((x) => x.def.tags.includes('batch') || x.def.category === 'lunch')
      const picked = new Set<string>()
      for (let k = 0; k < 2; k++) {
        const rec = pick(sun, picked, pool.length ? pool : recs)
        if (!rec) continue
        picked.add(rec.id)
        const res = cook(rec, sun, 14 * 60 + 30 + k * 10, 4)
        if (res.done) prevBatch.push({ rec, session: res.id })
      }
    }

    if (planned) {
      planRows.push(row(atMinute(c.day0 + Math.max(0, w - 2), 19 * 60), { id: planId, week_start: dayToIso(c.day0 + w), default_servings: sp.servings }))
      // Entries not cooked or skipped keep the time the plan was made.
      const madeAt = atMinute(c.day0 + Math.max(0, w - 2), 19 * 60)
      for (const e of entryRows) if (e.plan_id === planId && e.updated_at === 0) e.updated_at = madeAt
      planWeeks.push(week)
    }
  }
  for (const e of entryRows) if (e.updated_at === 0) e.updated_at = atMinute(c.day0 + c.days - 1, 12 * 60)

  // Recipe rows.
  const recipeRows: PersonaRow[] = []
  const ingRows: PersonaRow[] = []
  const stepDefRows: PersonaRow[] = []
  const tagRows: PersonaRow[] = []
  const ranked = [...recs].sort((a, b) => b.cooks - a.cooks)
  const fav = new Set(ranked.slice(0, 5).filter((x) => x.cooks >= 3).map((x) => x.id))
  const cuisineCount = new Map<string, number>()
  for (const rec of recs) {
    const d = rec.def
    cuisineCount.set(d.cuisine, (cuisineCount.get(d.cuisine) ?? 0) + 1)
    const addedAt = atMinute(c.day0 + rec.added, 20 * 60 + r.int(0, 90))
    const src = r.weighted<string>([['manual', 0.35], ['jsonld', 0.45], ['text', 0.2]])
    const url = src === 'jsonld' ? `https://recipes.example/${d.slug}` : undefined
    const nut = r.chance(0.4)
    recipeRows.push(
      row(Math.max(addedAt, rec.lastAt), {
        id: rec.id, title: d.title, normalized_title: d.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), source: src, source_url: url, external_id: url,
        cuisine: d.cuisine, category: d.category, servings: d.servings, prep_sec: d.prep * 60, cook_sec: d.cook * 60, total_sec: (d.prep + d.cook) * 60, difficulty: d.difficulty,
        nutrition: nut ? { kcal: r.int(380, 720), proteinG: r.int(12, 42), carbG: r.int(30, 85), fatG: r.int(8, 30) } : undefined,
        rating: rec.rating, favorite: fav.has(rec.id) ? 1 : undefined, would_cook_again: rec.again, last_cooked_at: rec.cooks ? rec.lastAt : undefined, cook_count: rec.cooks || undefined,
      }),
    )
    rec.ings.forEach((ing, pos) => {
      ingRows.push(row(addedAt, { id: nextIng(), recipe_id: rec.id, position: pos, raw: ing.raw, quantity: ing.quantity, unit: ing.unit ?? undefined, item: ing.item, item_key: ing.itemKey, prep: ing.prep ?? undefined }))
    })
    d.steps.forEach((text, pos) => {
      const timers: Json[] = []
      const m = /(\d+) minutes?/.exec(text)
      if (m) timers.push({ label: 'Timer', seconds: Number(m[1]) * 60 })
      stepDefRows.push(row(addedAt, { id: nextStep(), recipe_id: rec.id, position: pos, instruction: text, timers }))
    })
    for (const t of new Set([...d.tags, d.cuisine, d.category])) tagRows.push(row(addedAt, { id: `${rec.id}:${t}`, recipe_id: rec.id, tag: t }))
    if (rec.cooks > 0 && r.chance(0.12)) noteRows.push(row(rec.lastAt + 3_600_000, { id: nextNote(), recipe_id: rec.id, at: rec.lastAt + 3_600_000, text: 'Works well doubled for the freezer.' }))
  }
  noteRows.sort((a, b) => (a.at as number) - (b.at as number))

  // The fridge and pantry at the end of the data.
  const endDay = c.days - 1
  const vegan = diet === 'vegan'
  const veggie = diet === 'vegan' || diet === 'vegetarian'
  const stock: Array<[string, number | undefined, string | undefined, string, number | undefined, boolean?]> = [
    [vegan ? 'Oat drink' : 'Milk', 1, 'l', 'fridge', 4], [vegan ? 'Soy yogurt' : 'Greek yogurt', 400, 'g', 'fridge', 6],
    ['Spinach', 200, 'g', 'fridge', 3, true], ['Carrots', 500, 'g', 'fridge', 12], ['Lemons', 3, undefined, 'fridge', 14],
    ['Rice', 1000, 'g', 'pantry', undefined], [diet === 'gluten-free' ? 'Gluten-free pasta' : 'Pasta', 500, 'g', 'pantry', undefined],
    ['Canned tomatoes', 3, 'can', 'pantry', undefined], ['Olive oil', 750, 'ml', 'pantry', undefined], ['Red lentils', 500, 'g', 'pantry', undefined],
    ['Frozen peas', 450, 'g', 'freezer', undefined],
  ]
  if (!veggie) stock.push(['Chicken thighs', 600, 'g', 'freezer', undefined], ['Leftover stew', 2, undefined, 'fridge', 2, true])
  if (!vegan) stock.push(['Eggs', 6, undefined, 'fridge', 9])
  const pantry = stock.map(([name, quantity, unit, location, exp, soon], i) =>
    row(atMinute(c.day0 + endDay, 10 * 60 + i), { id: `y${i.toString(36)}`, name, item_key: keyOf(name), quantity, unit, location, expires_on: exp !== undefined ? dayToIso(c.day0 + endDay + exp) : undefined, use_soon: soon ? 1 : undefined }),
  )

  const maxC = Math.max(...cuisineCount.values())
  const cuisines: Record<string, Json> = {}
  for (const [k, v] of cuisineCount) cuisines[k] = clamp(Math.round(-1 + 3 * (v / maxC)), -1, 2) + 0
  for (const k of ['american', 'nordic']) if (!(k in cuisines)) cuisines[k] = -1
  const at1 = atMinute(c.day0, 9 * 60)
  const equipment = ['oven', 'stovetop', 'blender', ...(sp.mealPrep || sp.servings >= 4 ? ['slow cooker'] : [])]
  const profile = [
    row(at1, { id: 'me', name: c.spec.profile.name, household_size: sp.servings, diets: diet === 'omnivore' ? [] : [diet], allergens: c.spec.allergens, dislikes: c.spec.dislikes, equipment, cuisines }),
  ]
  const setting = [
    row(at1, { id: 'unitSystem', value: 'metric' }), row(at1, { id: 'weekStartsOn', value: 1 }),
    row(at1, { id: 'defaultServings', value: sp.servings }), row(at1, { id: 'assumeStaples', value: true }), row(at1, { id: 'syncEnabled', value: false }),
  ]

  return {
    rows: {
      recipe: recipeRows, recipe_ingredient: ingRows, recipe_step: stepDefRows, recipe_tag: tagRows, recipe_note: noteRows, pantry_item: pantry,
      meal_plan: planRows, meal_plan_entry: entryRows, cook_session: cookRows, cook_session_step: stepRows, profile, setting,
    },
    planWeeks,
    recipes: recs.map((x) => ({ id: x.id, title: x.def.title, servings: x.def.servings, ingredients: x.ings })),
  }
}
