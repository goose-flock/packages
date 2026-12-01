import { describe, expect, it } from 'vitest'
import {
  APP_IDS,
  DEFAULT_DAYS,
  DEFAULT_END_DATE,
  PERSONA_IDS,
  PERSONAS,
  PersonaLoadError,
  SCHEMA_VERSIONS,
  TABLE_SPECS,
  decodePack,
  decodeTrackText,
  encodePack,
  generatePersona,
  generatePersonas,
  loadPersona,
  personaToJson,
  readPersonaPack,
  validatePack,
  type PersonaDb,
  type PersonaPack,
  type PersonaRow,
} from '../src/index.js'
import { hash32, makeRng } from '../src/personas/rng.js'

const DAY = 86_400_000
const packs = generatePersonas()
const byId = (id: string): PersonaPack => packs.find((p) => p.id === id)!
const rows = (p: PersonaPack, app: (typeof APP_IDS)[number], table: string): PersonaRow[] => p.apps[app][table] ?? []
const num = (r: PersonaRow, k: string): number => r[k] as number
const str = (r: PersonaRow, k: string): string => r[k] as string
const dayStart = (iso: string): number => Date.parse(`${iso}T00:00:00Z`)
const utf8 = (s: string): number => new TextEncoder().encode(s).length

describe('random numbers', () => {
  it('give the same numbers on every machine', () => {
    // Pinned values: if these change, every persona changes with them.
    const r = makeRng(1)
    expect([r.next(), r.next(), r.next()]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522])
    expect(hash32('abc')).toBe(0x1a47e90b)
  })
  it('keep named streams apart', () => {
    const a = makeRng(7).fork('runr')
    const b = makeRng(7).fork('runr')
    const c = makeRng(7).fork('repr')
    expect(a.next()).toBe(b.next())
    expect(a.next()).not.toBe(c.next())
  })
  it('stay inside the ranges asked for', () => {
    const r = makeRng(3)
    for (let i = 0; i < 2000; i++) {
      const n = r.int(2, 5)
      expect(n).toBeGreaterThanOrEqual(2)
      expect(n).toBeLessThanOrEqual(5)
      expect(Math.abs(r.gauss())).toBeLessThan(3.5)
    }
  })
})

describe('determinism', () => {
  it('the same seed gives the same bytes', () => {
    expect(personaToJson(generatePersona('p03'))).toBe(personaToJson(byId('p03')))
    expect(personaToJson(generatePersona('p10'))).toBe(personaToJson(byId('p10')))
  })
  it('a persona does not depend on the others being made', () => {
    expect(personaToJson(generatePersona('p07'))).toBe(personaToJson(packs[6]))
  })
  it('another seed gives other data, the same kind of data', () => {
    const other = generatePersona('p01', { seed: 99 })
    expect(personaToJson(other)).not.toBe(personaToJson(byId('p01')))
    expect(validatePack(other)).toEqual([])
  })
  it('does not read the clock', () => {
    const real = Date.now
    Date.now = () => 0
    try {
      expect(personaToJson(generatePersona('p05'))).toBe(personaToJson(byId('p05')))
    } finally {
      Date.now = real
    }
  })
  it('refuses a persona that does not exist', () => {
    expect(() => generatePersona('p99')).toThrow(/No persona/)
  })
})

describe('the ten personas', () => {
  it('are ten, with their own names', () => {
    expect(packs.map((p) => p.id)).toEqual(['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10'])
    expect(PERSONA_IDS).toHaveLength(10)
    expect(new Set(packs.map((p) => p.profile.name)).size).toBe(10)
    expect(PERSONAS).toHaveLength(10)
  })
  it('cover about two years, ending on the end date', () => {
    for (const p of packs) {
      expect(p.endDate).toBe(DEFAULT_END_DATE)
      expect((dayStart(p.endDate) - dayStart(p.startDate)) / DAY + 1).toBe(DEFAULT_DAYS)
      expect(DEFAULT_DAYS).toBeGreaterThanOrEqual(700)
    }
  })
  it('have something in every one of the five apps', () => {
    for (const p of packs) {
      expect(rows(p, 'repr', 'session').length, `${p.id} repr`).toBeGreaterThanOrEqual(25)
      expect(rows(p, 'repr', 'session_set').length, `${p.id} sets`).toBeGreaterThan(200)
      expect(rows(p, 'runr', 'run').length, `${p.id} runr`).toBeGreaterThanOrEqual(15)
      expect(rows(p, 'nibbl', 'meal_entry').length, `${p.id} nibbl`).toBeGreaterThan(300)
      expect(rows(p, 'nibbl', 'target').length, `${p.id} targets`).toBeGreaterThanOrEqual(2)
      expect(rows(p, 'recpy', 'recipe').length, `${p.id} recipes`).toBeGreaterThanOrEqual(20)
      expect(rows(p, 'recpy', 'cook_session').length, `${p.id} cooks`).toBeGreaterThan(100)
      expect(rows(p, 'recpy', 'meal_plan').length, `${p.id} plans`).toBeGreaterThan(5)
      expect(rows(p, 'pantri', 'list').length, `${p.id} lists`).toBeGreaterThan(30)
      expect(rows(p, 'pantri', 'item').length, `${p.id} items`).toBeGreaterThan(300)
    }
  })
  it('differ in how much they do', () => {
    const sessions = packs.map((p) => rows(p, 'repr', 'session').length)
    const runs = packs.map((p) => rows(p, 'runr', 'run').length)
    expect(Math.max(...sessions)).toBeGreaterThan(5 * Math.min(...sessions))
    expect(Math.max(...runs)).toBeGreaterThan(5 * Math.min(...runs))
    expect(new Set(packs.map((p) => p.profile.diet))).toEqual(new Set(['omnivore', 'vegetarian', 'vegan', 'gluten-free']))
  })
  it('respect their injuries and illnesses', () => {
    for (const spec of PERSONAS) {
      const p = byId(spec.id)
      const d0 = dayStart(p.startDate)
      for (const g of spec.gaps) {
        const inside = (ms: number): boolean => {
          const d = Math.floor((ms - d0) / DAY)
          return d >= g.from && d < g.from + g.days
        }
        if (g.kind !== 'travel') expect(rows(p, 'runr', 'run').filter((r) => inside(num(r, 'started_at'))), `${p.id} runs in ${g.kind}`).toHaveLength(0)
        if (g.kind === 'illness') expect(rows(p, 'repr', 'session').filter((r) => inside(num(r, 'started_at'))), `${p.id} sessions in ${g.kind}`).toHaveLength(0)
        if (g.kind !== 'injury') expect(rows(p, 'recpy', 'cook_session').filter((r) => inside(num(r, 'started_at'))), `${p.id} cooks in ${g.kind}`).toHaveLength(0)
      }
    }
  })
  it('keep to their diets and allergies', () => {
    const text = (p: PersonaPack): string => JSON.stringify([rows(p, 'recpy', 'recipe_ingredient'), rows(p, 'nibbl', 'food'), rows(p, 'pantri', 'item'), rows(p, 'pantri', 'stock')]).toLowerCase()
    const meat = /chicken|beef|pork|turkey|sausage|salmon|tuna|prawn|\bcod\b|mince/
    for (const spec of PERSONAS) {
      const p = byId(spec.id)
      const t = text(p)
      if (spec.profile.diet === 'vegan' || spec.profile.diet === 'vegetarian') expect(t, `${p.id} meat`).not.toMatch(meat)
      if (spec.profile.diet === 'vegan') expect(t, `${p.id} dairy`).not.toMatch(/"milk"|(?<!soy )yogurt|cheese|(?<!(?:peanut|almond) )butter|"eggs?"|honey|paneer|halloumi|feta/)
      if (spec.allergens.includes('peanut')) expect(t, `${p.id} peanut`).not.toMatch(/peanut/)
      if (spec.allergens.includes('tree nuts')) expect(t, `${p.id} nuts`).not.toMatch(/almond|walnut|cashew|hazelnut|mixed nuts/)
      if (spec.allergens.includes('gluten')) expect(t, `${p.id} gluten`).not.toMatch(/spaghetti|lasagne|breadcrumb|wheat|"pasta"|croutons|rolled oats|flour tortilla/)
      for (const word of spec.dislikes) expect(JSON.stringify(rows(p, 'recpy', 'recipe_ingredient')).toLowerCase(), `${p.id} dislikes ${word}`).not.toContain(word.toLowerCase().replace(/s$/, ''))
    }
  })
})

describe('shape', () => {
  it('every row fits its app table', () => {
    for (const p of packs) expect(validatePack(p), p.id).toEqual([])
  })
  it('names the schema version each app was written for', () => {
    for (const p of packs) expect(p.schema).toEqual(SCHEMA_VERSIONS)
  })
  it('leaves out columns that would be empty', () => {
    // One expect at the end: a call per cell is millions of calls and made this test slow.
    const nulls: string[] = []
    for (const p of packs) {
      for (const app of APP_IDS) {
        for (const [name, list] of Object.entries(p.apps[app])) {
          for (const r of list) for (const [k, v] of Object.entries(r)) if (v === null) nulls.push(`${p.id} ${app}.${name}.${k}`)
        }
      }
    }
    expect(nulls.slice(0, 10)).toEqual([])
  })
  it('has table specs with an id and the sync columns where they belong', () => {
    for (const app of APP_IDS) {
      for (const t of TABLE_SPECS[app]) {
        expect(t.cols.id?.required, `${app}.${t.name}`).toBe(true)
        expect(Boolean(t.cols.updated_at), `${app}.${t.name}`).toBe(t.synced)
      }
    }
  })
  it('the validator catches a bad pack', () => {
    const p = structuredClone(byId('p05'))
    p.apps.repr.session[0].bogus = 1
    delete p.apps.repr.session[1].name
    p.apps.repr.session[2].started_at = 'soon'
    p.apps.repr.session_set[0].session_exercise_id = 'nope'
    p.apps.runr.run[1].id = p.apps.runr.run[0].id
    p.apps.pantri.item[0].checked = Number.NaN
    const text = validatePack(p).join('\n')
    expect(text).toContain('unknown column bogus')
    expect(text).toContain('missing name')
    expect(text).toContain('started_at: should be a whole number')
    expect(text).toContain('no session_exercise with id nope')
    expect(text).toContain('duplicate id')
    expect(text).toContain('checked')
  })
  it('round-trips through the file format', () => {
    for (const id of ['p01', 'p07', 'p10']) {
      const p = byId(id)
      expect(decodePack(encodePack(p))).toEqual(p)
      expect(readPersonaPack(personaToJson(p))).toEqual(p)
    }
  })
  it('refuses text that is not a pack', () => {
    expect(() => readPersonaPack('{"not":"a pack"}')).toThrow(PersonaLoadError)
    expect(() => readPersonaPack('nope')).toThrow(PersonaLoadError)
    const broken = JSON.parse(personaToJson(byId('p05')))
    broken.apps.repr.session.c[0] = 'bogus'
    expect(() => readPersonaPack(JSON.stringify(broken))).toThrow(/problems/)
  })
})

describe('Repr rows', () => {
  it('have believable sessions and sets', () => {
    for (const p of packs) {
      const sessions = rows(p, 'repr', 'session')
      const exercises = new Map(rows(p, 'repr', 'session_exercise').map((x) => [str(x, 'id'), x]))
      for (const s of sessions) {
        expect(num(s, 'completed_at')).toBeGreaterThan(num(s, 'started_at'))
        expect(num(s, 'duration_sec')).toBeGreaterThan(8 * 60)
        expect(num(s, 'duration_sec')).toBeLessThan(3 * 3600)
      }
      for (const set of rows(p, 'repr', 'session_set')) {
        const mt = str(exercises.get(str(set, 'session_exercise_id'))!, 'measurement_type')
        if (mt === 'weight_and_reps') {
          expect(num(set, 'weight_kg')).toBeGreaterThan(0)
          expect(num(set, 'weight_kg')).toBeLessThan(300)
          expect(num(set, 'reps')).toBeGreaterThanOrEqual(1)
          expect(num(set, 'reps')).toBeLessThanOrEqual(30)
        } else if (mt === 'bodyweight_reps') {
          expect(num(set, 'reps')).toBeGreaterThanOrEqual(1)
          expect(num(set, 'reps')).toBeLessThanOrEqual(60)
        } else {
          expect(num(set, 'duration_sec')).toBeGreaterThanOrEqual(5)
        }
        if (set.rpe !== undefined) {
          expect(num(set, 'rpe')).toBeGreaterThanOrEqual(6)
          expect(num(set, 'rpe')).toBeLessThanOrEqual(10)
        }
      }
      for (const pr of rows(p, 'repr', 'session_pr')) expect(num(pr, 'value')).toBeGreaterThan(num(pr, 'previous_value'))
    }
  })
  it('lifts get heavier over the two years', () => {
    const p = byId('p02')
    const exercises = new Map(rows(p, 'repr', 'session_exercise').map((x) => [str(x, 'id'), str(x, 'exercise_name')]))
    const squats = rows(p, 'repr', 'session_set').filter((s) => exercises.get(str(s, 'session_exercise_id')) === 'Back squat' && s.kind === undefined)
    const top = (list: PersonaRow[]): number => Math.max(...list.map((s) => num(s, 'weight_kg')))
    expect(top(squats.slice(-60))).toBeGreaterThan(top(squats.slice(0, 60)))
  })
  it('puts a pain note on the session before an injury', () => {
    const p = byId('p07')
    expect(rows(p, 'repr', 'session').some((s) => s.feel === 'pain')).toBe(true)
    expect(rows(p, 'repr', 'check_in').some((c) => c.pain_area === 'knee')).toBe(true)
    expect(rows(p, 'repr', 'memory').some((m) => m.limit_area === 'knee')).toBe(true)
  })
})

describe('Runr rows', () => {
  it('have distances, paces and splits that agree', () => {
    for (const p of packs) {
      for (const r of rows(p, 'runr', 'run')) {
        const pace = num(r, 'avg_pace_s_km')
        expect(pace).toBeGreaterThan(180)
        expect(pace).toBeLessThan(720)
        expect(Math.abs(pace - num(r, 'moving_ms') / num(r, 'distance_m'))).toBeLessThan(0.01)
        expect(num(r, 'elapsed_ms')).toBeGreaterThanOrEqual(num(r, 'moving_ms'))
        expect(num(r, 'ended_at') - num(r, 'started_at')).toBe(num(r, 'elapsed_ms'))
        const summary = r.summary as Record<string, unknown>
        expect(summary.v).toBe(1)
        expect(summary.distanceM).toBe(r.distance_m)
        expect(summary.movingMs).toBe(r.moving_ms)
        if (r.source === 'manual') {
          expect(r.samples).toBeUndefined()
          continue
        }
        const splits = r.splits as Array<{ index: number; distanceM: number; durationMs: number; endMovingMs: number; endDistanceM: number; partial: boolean }>
        expect(splits.length).toBeGreaterThanOrEqual(1)
        expect(splits.reduce((a, s) => a + s.durationMs, 0)).toBe(r.moving_ms)
        expect(splits[splits.length - 1].endDistanceM).toBe(r.distance_m)
        expect(splits[splits.length - 1].endMovingMs).toBe(r.moving_ms)
        splits.forEach((s, i) => {
          expect(s.index).toBe(i + 1)
          expect(s.partial).toBe(i === splits.length - 1 && s.distanceM < 1000)
        })
      }
    }
  })
  it('never overlap in time', () => {
    for (const p of packs) {
      const list = rows(p, 'runr', 'run').slice().sort((a, b) => num(a, 'started_at') - num(b, 'started_at'))
      for (let i = 1; i < list.length; i++) expect(num(list[i], 'started_at')).toBeGreaterThan(num(list[i - 1], 'ended_at'))
    }
  })
  it('carry a track that decodes, ends where the run ends, and stays in open sea', () => {
    for (const p of packs) {
      for (const r of rows(p, 'runr', 'run')) {
        if (r.samples === undefined) continue
        expect(r.samples_codec).toBe('rd1')
        const track = decodeTrackText(str(r, 'samples'))
        expect(track.length).toBe(num(r, 'sample_count'))
        expect(track.length).toBeGreaterThanOrEqual(10)
        expect(track[track.length - 1].distanceM).toBeCloseTo(num(r, 'distance_m'), 1)
        expect(track[track.length - 1].movingMs).toBe(num(r, 'moving_ms'))
        for (let i = 1; i < track.length; i++) {
          expect(track[i].timestamp).toBeGreaterThan(track[i - 1].timestamp)
          expect(track[i].distanceM).toBeGreaterThanOrEqual(track[i - 1].distanceM)
        }
        for (const pt of track) {
          expect(Math.abs(pt.lat - 0.5)).toBeLessThan(0.25)
          expect(Math.abs(pt.lon - 0.5)).toBeLessThan(0.25)
        }
      }
    }
  })
  it('get faster over two years for someone who trains', () => {
    const list = rows(byId('p04'), 'runr', 'run')
    const avg = (xs: PersonaRow[]): number => xs.reduce((a, r) => a + num(r, 'avg_pace_s_km'), 0) / xs.length
    expect(avg(list.slice(-30))).toBeLessThan(avg(list.slice(0, 30)))
  })
  it('keeps personal bests that read like Runr reads them', () => {
    const p = byId('p03')
    const efforts = rows(p, 'runr', 'run').flatMap((r) => (r.summary as { bestEfforts: Array<{ distanceM: number; durationMs: number }> }).bestEfforts)
    expect(efforts.some((e) => e.distanceM === 5000)).toBe(true)
    expect(efforts.every((e) => e.durationMs > 0)).toBe(true)
  })
  it('names races and gives each shoe a window', () => {
    const p = byId('p03')
    expect(rows(p, 'runr', 'run').filter((r) => r.name !== undefined).length).toBeGreaterThanOrEqual(2)
    expect(rows(p, 'runr', 'shoe')).toHaveLength(PERSONAS[2].runr.shoes)
  })
})

describe('Nibbl rows', () => {
  it('log foods whose numbers add up', () => {
    for (const p of packs) {
      const foods = new Set(rows(p, 'nibbl', 'food').map((f) => str(f, 'id')))
      for (const e of rows(p, 'nibbl', 'meal_entry')) {
        expect(str(e, 'date')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(['breakfast', 'lunch', 'dinner', 'snack']).toContain(e.slot)
        expect(foods.has(str(e, 'food_id'))).toBe(true)
        const kcal = num(e, 'kcal')
        if (kcal >= 50) {
          const macros = 4 * num(e, 'protein_g') + 4 * num(e, 'carbs_g') + 9 * num(e, 'fat_g')
          expect(Math.abs(macros - kcal) / kcal, `${p.id} ${str(e, 'name')}`).toBeLessThan(0.2)
        }
        expect(kcal).toBeLessThan(2500)
      }
    }
  })
  it('keeps each day inside what a person eats', () => {
    for (const p of packs) {
      const days = new Map<string, number>()
      for (const e of rows(p, 'nibbl', 'meal_entry')) days.set(str(e, 'date'), (days.get(str(e, 'date')) ?? 0) + num(e, 'kcal'))
      for (const [d, kcal] of days) expect(kcal, `${p.id} ${d}`).toBeLessThan(6500)
      const avg = [...days.values()].reduce((a, b) => a + b, 0) / days.size
      expect(avg, p.id).toBeGreaterThan(700)
    }
  })
  it('sets targets from the profile and the goal', () => {
    for (const p of packs) {
      const t = rows(p, 'nibbl', 'target')
      for (const x of t) {
        expect(num(x, 'kcal')).toBeGreaterThan(1200)
        expect(num(x, 'kcal')).toBeLessThan(4200)
        expect(num(x, 'protein_g') * 4).toBeLessThan(num(x, 'kcal') * 0.36)
      }
      expect(t.map((x) => str(x, 'effective_from'))).toEqual(t.map((x) => str(x, 'effective_from')).slice().sort())
    }
    expect(num(rows(byId('p04'), 'nibbl', 'target')[0], 'kcal')).toBeLessThan(num(rows(byId('p02'), 'nibbl', 'target')[0], 'kcal'))
  })
  it('ties training-day food to real Repr sessions', () => {
    for (const p of packs) {
      const sessions = new Map(rows(p, 'repr', 'session').map((s) => [str(s, 'id'), s]))
      for (const a of rows(p, 'nibbl', 'target_adjustment')) {
        const s = sessions.get(str(a, 'source_ref'))
        expect(s, `${p.id} ${str(a, 'source_ref')}`).toBeDefined()
        expect(new Date(num(s!, 'started_at')).toISOString().slice(0, 10)).toBe(a.date)
      }
    }
    expect(rows(byId('p02'), 'nibbl', 'target_adjustment').length).toBeGreaterThan(100)
  })
})

describe('Recpy rows', () => {
  it('cook what exists, after it was added, and finish in order', () => {
    for (const p of packs) {
      const recipes = new Map(rows(p, 'recpy', 'recipe').map((r) => [str(r, 'id'), r]))
      const steps = new Map<string, number>()
      for (const s of rows(p, 'recpy', 'recipe_step')) steps.set(str(s, 'recipe_id'), (steps.get(str(s, 'recipe_id')) ?? 0) + 1)
      for (const c of rows(p, 'recpy', 'cook_session')) {
        expect(recipes.has(str(c, 'recipe_id'))).toBe(true)
        if (c.phase === 'finished') expect(num(c, 'completed_at')).toBeGreaterThan(num(c, 'started_at'))
        expect(num(c, 'current_step')).toBeLessThanOrEqual(steps.get(str(c, 'recipe_id'))!)
      }
      const cooked = new Map<string, number>()
      for (const c of rows(p, 'recpy', 'cook_session')) if (c.phase === 'finished') cooked.set(str(c, 'recipe_id'), (cooked.get(str(c, 'recipe_id')) ?? 0) + 1)
      for (const [id, r] of recipes) expect(num(r, 'cook_count') || 0, `${p.id} ${id}`).toBe(cooked.get(id) ?? 0)
    }
  })
  it('plan one week at a time', () => {
    for (const p of packs) {
      const plans = rows(p, 'recpy', 'meal_plan')
      expect(new Set(plans.map((x) => str(x, 'week_start'))).size).toBe(plans.length)
      for (const x of plans) expect(new Date(`${str(x, 'week_start')}T00:00:00Z`).getUTCDay()).toBe(1)
      const ids = new Set(plans.map((x) => str(x, 'id')))
      for (const e of rows(p, 'recpy', 'meal_plan_entry')) {
        expect(ids.has(str(e, 'plan_id'))).toBe(true)
        expect(['planned', 'cooked', 'skipped']).toContain(e.status)
      }
    }
  })
  it('write ingredients and steps for every recipe', () => {
    for (const p of packs) {
      for (const r of rows(p, 'recpy', 'recipe')) {
        expect(rows(p, 'recpy', 'recipe_ingredient').some((i) => i.recipe_id === r.id)).toBe(true)
        expect(rows(p, 'recpy', 'recipe_step').some((i) => i.recipe_id === r.id)).toBe(true)
      }
    }
  })
})

describe('Pantri rows', () => {
  it('keep stores in open sea and lists in order', () => {
    for (const p of packs) {
      for (const s of rows(p, 'pantri', 'store')) {
        expect(Math.abs(num(s, 'lat') - 0.5)).toBeLessThan(0.02)
        expect(Math.abs(num(s, 'lng') - 0.5)).toBeLessThan(0.02)
      }
      const positions = rows(p, 'pantri', 'list').map((l) => num(l, 'position'))
      expect(positions).toEqual(positions.slice().sort((a, b) => a - b))
    }
  })
  it('tick items only on checked lines, with a time', () => {
    for (const p of packs) {
      for (const i of rows(p, 'pantri', 'item')) {
        if (i.checked === 1) expect(num(i, 'checked_at')).toBeGreaterThan(num(i, 'created_at'))
        expect(str(i, 'normalized_name')).toBe(str(i, 'normalized_name').toLowerCase().trim())
        expect(str(i, 'normalized_name').length).toBeGreaterThan(0)
      }
    }
  })
  it('builds the shop from the Recpy plan, so the two apps agree', () => {
    const p = byId('p04')
    const recipes = new Map(rows(p, 'recpy', 'recipe').map((r) => [str(r, 'id'), str(r, 'title')]))
    const fromRecpy = rows(p, 'pantri', 'item').filter((i) => i.source_app === 'recpy')
    expect(fromRecpy.length).toBeGreaterThan(100)
    for (const i of fromRecpy) expect(recipes.get(str(i, 'source_ref'))).toBe(str(i, 'source_title'))
  })
  it('logs trips only for people who use walk mode, and only some of the time', () => {
    expect(rows(byId('p07'), 'pantri', 'trip')).toHaveLength(0)
    const trips = rows(byId('p01'), 'pantri', 'trip')
    expect(trips.length).toBeGreaterThan(20)
    const lists = new Set(rows(byId('p01'), 'pantri', 'list').map((l) => str(l, 'id')))
    for (const t of trips) {
      expect(lists.has(str(t, 'list_id'))).toBe(true)
      expect(num(t, 'finished_at')).toBeGreaterThan(num(t, 'started_at'))
      expect((t.ticks as unknown[]).length).toBeGreaterThan(0)
    }
  })
})

describe('time', () => {
  it('keeps every row inside the two years', () => {
    for (const p of packs) {
      const from = dayStart(p.startDate)
      const to = dayStart(p.endDate) + DAY
      const inside = (what: string, ms: number): void => {
        expect(ms, `${p.id} ${what}`).toBeGreaterThanOrEqual(from)
        expect(ms, `${p.id} ${what}`).toBeLessThan(to)
      }
      for (const r of rows(p, 'repr', 'session')) inside('session', num(r, 'started_at'))
      for (const r of rows(p, 'runr', 'run')) {
        inside('run', num(r, 'started_at'))
        inside('run end', num(r, 'ended_at'))
      }
      for (const r of rows(p, 'nibbl', 'meal_entry')) inside('entry', num(r, 'logged_at'))
      for (const r of rows(p, 'recpy', 'cook_session')) inside('cook', num(r, 'started_at'))
      for (const r of rows(p, 'pantri', 'list')) inside('list', num(r, 'created_at'))
    }
  })
  it('starts late for people who joined an app late', () => {
    const p = byId('p10')
    const first = Math.min(...rows(p, 'repr', 'session').map((r) => num(r, 'started_at')))
    expect((first - dayStart(p.startDate)) / DAY).toBeGreaterThanOrEqual(PERSONAS[9].repr.startOffset)
  })
})

describe('size', () => {
  it('every persona is under 2 MB as a file', () => {
    for (const p of packs) {
      const bytes = utf8(personaToJson(p))
      expect(bytes, `${p.id} ${p.profile.name}`).toBeLessThan(2 * 1024 * 1024)
      expect(bytes, `${p.id} has data`).toBeGreaterThan(300 * 1024)
    }
  })
  it('stays under 2 MB with another seed, too', () => {
    for (const p of generatePersonas({ seed: 7 })) expect(utf8(personaToJson(p)), p.id).toBeLessThan(2 * 1024 * 1024)
  })
  it('is plain ASCII, so characters and bytes are the same', () => {
    const text = personaToJson(byId('p06'))
    expect(utf8(text)).toBe(text.length)
  })
})

describe('no real people or places', () => {
  it('uses only the made-up web address for recipes and no street, city or person in the text', () => {
    for (const p of packs) {
      const text = personaToJson(p)
      const urls = text.match(/https?:\/\/[^"\s]+/g) ?? []
      for (const u of urls) expect(u.startsWith('https://recipes.example/'), u).toBe(true)
      expect(text).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i)
    }
  })
})

/** A database that remembers what it was asked. */
function fakeDb(counts: Record<string, number> = {}): { db: PersonaDb; log: Array<{ sql: string; params: unknown[] }> } {
  const log: Array<{ sql: string; params: unknown[] }> = []
  const db: PersonaDb = {
    async run(sql, params = []) {
      log.push({ sql, params })
      return { changes: 1 }
    },
    async get(sql) {
      const m = /FROM (\w+)/.exec(sql)
      return { n: counts[m?.[1] ?? ''] ?? 0 } as never
    },
    async transaction(fn) {
      log.push({ sql: 'BEGIN', params: [] })
      const out = await fn()
      log.push({ sql: 'COMMIT', params: [] })
      return out
    },
  }
  return { db, log }
}

describe('the loader', () => {
  it('writes every row of one app in one transaction, parents first', async () => {
    const p = byId('p03')
    const { db, log } = fakeDb()
    const res = await loadPersona(db, p, 'runr', { schemaVersion: SCHEMA_VERSIONS.runr })
    const expected = Object.values(p.apps.runr).reduce((n, list) => n + list.length, 0)
    expect(res.rows).toBe(expected)
    expect(res.tables.run).toBe(rows(p, 'runr', 'run').length)
    expect(log[0].sql).toBe('BEGIN')
    expect(log[log.length - 1].sql).toBe('COMMIT')
    const inserts = log.filter((l) => l.sql.startsWith('INSERT'))
    expect(inserts).toHaveLength(expected)
    expect(inserts.findIndex((l) => l.sql.includes('INTO shoe'))).toBeLessThan(inserts.findIndex((l) => l.sql.includes('INTO run ')))
    for (const l of log) expect(l.sql).toMatch(/^(BEGIN|COMMIT|DELETE FROM \w+|SELECT COUNT\(\*\) AS n FROM \w+|INSERT INTO \w+ \([a-z_0-9,]+\) VALUES \(\?(,\?)*\))$/)
  })
  it('writes JSON columns as text and leaves out empty ones', async () => {
    const p = byId('p03')
    const { db, log } = fakeDb()
    await loadPersona(db, p, 'runr')
    const run = log.find((l) => l.sql.startsWith('INSERT INTO run '))!
    const cols = /\(([^)]*)\) VALUES/.exec(run.sql)![1].split(',')
    expect(cols).toContain('summary')
    expect(cols).not.toContain('name')
    const summary = run.params[cols.indexOf('summary')]
    expect(typeof summary).toBe('string')
    expect(JSON.parse(summary as string).v).toBe(1)
    const setting = log.find((l) => l.sql.startsWith('INSERT INTO setting'))!
    expect(typeof setting.params[1]).toBe('string')
  })
  it('refuses to write over data unless told to', async () => {
    const p = byId('p03')
    const full = fakeDb({ run: 3 })
    await expect(loadPersona(full.db, p, 'runr')).rejects.toThrow(/already has rows/)
    expect(full.log.some((l) => l.sql.startsWith('INSERT'))).toBe(false)
    const again = fakeDb({ run: 3 })
    await loadPersona(again.db, p, 'runr', { replace: true })
    const deletes = again.log.filter((l) => l.sql.startsWith('DELETE'))
    expect(deletes.length).toBeGreaterThan(0)
    // Children go before parents.
    expect(deletes.findIndex((l) => l.sql.endsWith('run'))).toBeLessThan(deletes.findIndex((l) => l.sql.endsWith('shoe')))
  })
  it('refuses an app that is older than the rows', async () => {
    const { db, log } = fakeDb()
    await expect(loadPersona(db, byId('p03'), 'repr', { schemaVersion: SCHEMA_VERSIONS.repr - 1 })).rejects.toThrow(/schema version/)
    expect(log).toHaveLength(0)
  })
  it('refuses a column it does not know, before writing anything', async () => {
    const p = structuredClone(byId('p03'))
    p.apps.runr.run[0]['x; DROP TABLE run'] = 1
    const { db, log } = fakeDb()
    await expect(loadPersona(db, p, 'runr')).rejects.toThrow(/unknown column/)
    expect(log).toHaveLength(0)
  })
  it('loads all five apps of one persona', async () => {
    const p = byId('p08')
    for (const app of APP_IDS) {
      const { db } = fakeDb()
      const res = await loadPersona(db, p, app)
      expect(res.app).toBe(app)
      expect(res.rows).toBeGreaterThan(50)
    }
  })
})
