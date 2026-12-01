// SPDX-License-Identifier: Apache-2.0

/**
 * Pantri rows: stores and their aisle order, shopping lists with items, templates, pantry stock, aisle
 * overrides, settings and the trip log. Shapes follow Pantri's `src/data/schema.ts` (version 3). The weekly shop is
 * built from the Recpy week plan when there is one, so the two apps tell the same story.
 */
import { atMinute, dayToIso, weekday } from './dates.js'
import { clamp, idMaker, row, type GenCtx } from './context.js'
import { aisleOf } from './aisles.js'
import type { RecpyOut } from './recpy.js'
import type { AppRows, Json, PersonaRow } from './types.js'

const WALK_ORDER = ['produce', 'bakery', 'deli', 'meat_seafood', 'dairy_eggs', 'frozen', 'pantry', 'spices_sauces', 'baking', 'snacks', 'beverages', 'household', 'personal_care', 'baby_pet', 'other']
const STORES = ['Corner Market', 'Greenway Grocer', 'Harbour Mart', 'Bulk Depot', 'Fresh Square']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Tag = 'meat' | 'fish' | 'dairy' | 'egg' | 'gluten' | 'honey'
interface Staple {
  name: string
  unit: string | null
  qty: [number, number]
  /** Comes on most trips. */
  core?: boolean
  tags?: Tag[]
}
const S = (name: string, unit: string | null, qty: [number, number], core = false, tags: Tag[] = []): Staple => ({ name, unit, qty, core, tags })
const STAPLES: Staple[] = [
  S('Milk', 'l', [1, 2], true, ['dairy']), S('Oat drink', 'l', [1, 2], true), S('Eggs', 'pack', [1, 2], true, ['egg']), S('Bread', 'loaf', [1, 1], true, ['gluten']),
  S('Gluten-free bread', 'loaf', [1, 1], true), S('Butter', 'pack', [1, 1], false, ['dairy']), S('Yogurt', 'g', [400, 500], true, ['dairy']), S('Soy yogurt', 'g', [400, 500], true),
  S('Cheese', 'g', [200, 300], false, ['dairy']), S('Bananas', null, [4, 6], true), S('Apples', null, [4, 6], true), S('Oranges', null, [4, 6]), S('Tomatoes', null, [4, 6], true),
  S('Onions', 'kg', [1, 1]), S('Potatoes', 'kg', [1, 2]), S('Carrots', 'g', [500, 750]), S('Lettuce', 'head', [1, 1], true), S('Cucumber', null, [1, 2]), S('Red peppers', null, [2, 3]),
  S('Spinach', 'g', [200, 300], true), S('Broccoli', 'head', [1, 1]), S('Lemons', null, [2, 3]), S('Garlic', 'head', [1, 1]), S('Chicken breast', 'g', [500, 800], true, ['meat']),
  S('Beef mince', 'g', [500, 500], false, ['meat']), S('Salmon fillets', 'pack', [1, 1], false, ['fish']), S('Rice', 'kg', [1, 1]), S('Pasta', 'g', [500, 500], false, ['gluten']),
  S('Gluten-free pasta', 'g', [500, 500]), S('Canned tomatoes', 'can', [2, 4]), S('Lentils', 'g', [500, 500]), S('Chickpeas', 'can', [2, 3]), S('Rolled oats', 'kg', [1, 1], false, ['gluten']),
  S('Olive oil', 'bottle', [1, 1]), S('Coffee', 'pack', [1, 1]), S('Tea', 'box', [1, 1]), S('Orange juice', 'l', [1, 1]), S('Sparkling water', 'bottle', [6, 6]),
  S('Peanut butter', 'jar', [1, 1]), S('Hummus', 'pack', [1, 2]), S('Firm tofu', 'pack', [2, 2]), S('Frozen peas', 'bag', [1, 1]), S('Frozen berries', 'bag', [1, 1]),
  S('Dish soap', 'bottle', [1, 1]), S('Kitchen roll', 'pack', [1, 1]), S('Dark chocolate', null, [1, 2]), S('Crackers', 'box', [1, 1], false, ['gluten']), S('Mixed nuts', 'bag', [1, 1]),
]

const SPECIALTY: Array<{ name: string; items: Array<[string, string]> }> = [
  { name: 'Hardware', items: [['Light bulbs', 'household'], ['Screws', 'household'], ['Picture hooks', 'household'], ['Duct tape', 'household'], ['Paint brush', 'household']] },
  { name: 'Party', items: [['Crisps', 'snacks'], ['Lemonade', 'beverages'], ['Paper cups', 'household'], ['Ice', 'frozen'], ['Candles', 'household'], ['Napkins', 'household']] },
  { name: 'Pharmacy', items: [['Plasters', 'personal_care'], ['Vitamin C', 'personal_care'], ['Sunscreen', 'personal_care'], ['Toothpaste', 'personal_care']] },
  { name: 'Picnic', items: [['Rice cakes', 'snacks'], ['Hummus', 'pantry'], ['Grapes', 'produce'], ['Lemonade', 'beverages'], ['Olives', 'deli']] },
]

const PRICE: Record<string, [number, number]> = {
  produce: [90, 450], meat_seafood: [450, 1400], dairy_eggs: [120, 600], bakery: [150, 450], frozen: [200, 500], beverages: [100, 450],
  snacks: [150, 400], pantry: [100, 500], spices_sauces: [150, 400], baking: [100, 300], household: [150, 600], personal_care: [150, 500], deli: [200, 600], other: [100, 500],
}

const IRREGULAR: Record<string, string> = { leaves: 'leaf', loaves: 'loaf', knives: 'knife', halves: 'half', geese: 'goose' }
function stem(t: string): string {
  const irr = IRREGULAR[t]
  if (irr) return irr
  const n = t.length
  if (n <= 3) return t
  if (t.endsWith('ies') && n > 4) return t.slice(0, -3) + 'y'
  if (t.endsWith('ie') && n > 4) return t.slice(0, -2) + 'y'
  if (t.endsWith('oes')) return t.slice(0, -2)
  if (/(ches|shes|xes|sses)$/.test(t)) return t.slice(0, -2)
  if (/(ss|us|is)$/.test(t)) return t
  if (t.endsWith('s')) return t.slice(0, -1)
  return t
}
/** Pantri's merge key for an item name: lowercase words with plurals folded. */
export function canonicalKey(name: string): string {
  const n = name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
  return n ? n.split(' ').map(stem).join(' ') : ''
}

/** How much to buy for an amount a recipe needs: whole things for counts, round numbers for weights and volumes. */
function shopQty(amount: number, unit: string | null): number {
  if (unit === 'clove' || unit === 'stalk') return 1
  if (unit === 'g' || unit === 'ml') return Math.max(50, Math.ceil(amount / 50) * 50)
  if (unit === 'kg' || unit === 'l') return Math.max(0.5, Math.ceil(amount * 2) / 2)
  return Math.max(1, Math.ceil(amount))
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

export function genPantri(c: GenCtx, recpy: RecpyOut): AppRows {
  const sp = c.spec.pantri
  const r = c.rng('pantri')
  const diet = c.spec.profile.diet
  const bad = new Set<Tag>()
  if (diet === 'vegan') for (const t of ['meat', 'fish', 'dairy', 'egg', 'honey'] as const) bad.add(t)
  if (diet === 'vegetarian') for (const t of ['meat', 'fish'] as const) bad.add(t)
  if (diet === 'gluten-free') bad.add('gluten')
  const nutAllergy = c.spec.allergens.includes('peanut') || c.spec.allergens.includes('tree nuts')
  const staples = STAPLES.filter((s) => !(s.tags ?? []).some((t) => bad.has(t)) && !(nutAllergy && /nut/i.test(s.name)))
  const nextStore = idMaker('s')
  const nextList = idMaker('q')
  const nextItem = idMaker('m')
  const nextTrip = idMaker('x')

  // Stores, each with an aisle order of its own.
  const at0 = atMinute(c.day0 + sp.startOffset, 10 * 60)
  const storeRows: PersonaRow[] = []
  const aisleRows: PersonaRow[] = []
  const storeIds: string[] = []
  for (let i = 0; i < sp.stores; i++) {
    const id = nextStore()
    storeIds.push(id)
    storeRows.push(row(at0, { id, name: STORES[(i + c.spec.id.charCodeAt(2)) % STORES.length], lat: round5(0.5 + (i - 1) * 0.004 + r.range(-0.001, 0.001)), lng: round5(0.5 + (i + 1) * 0.003 + r.range(-0.001, 0.001)) }))
    const order = WALK_ORDER.slice()
    if (i > 0) {
      const a = r.int(1, 4)
      const b = r.int(5, 9)
      ;[order[a], order[b]] = [order[b], order[a]]
    }
    order.forEach((aisle, pos) => aisleRows.push(row(at0, { id: `${id}:${aisle}`, store_id: id, aisle, position: pos, label: i === 0 && aisle === 'produce' ? 'Fruit and veg' : undefined })))
  }

  const lists: PersonaRow[] = []
  const items: PersonaRow[] = []
  const trips: PersonaRow[] = []
  let listNo = 0
  const lastDay = c.days - 1

  interface Line {
    name: string
    qty?: number
    unit?: string | null
    aisle: string
    ref?: { app: string; id: string; title: string }
  }

  /** Make a list for a shop (the walk-mode trip log only starts partway through the two years) on `day` and write the items; ticked in the order a person would pick them. */
  function shop(day: number, title: string, lines: Line[], store: string, createdDay: number): void {
    const listId = nextList()
    const startMin = (weekday(c.day0 + day) >= 5 ? 10 * 60 : 17 * 60 + 45) + r.int(-30, 40)
    const started = atMinute(c.day0 + day, startMin)
    // The list is made the evening before, or at least ten minutes before the shop.
    const created = Math.min(atMinute(c.day0 + createdDay, 18 * 60 + r.int(0, 120)), started - 600_000 - r.int(0, 30) * 60_000)
    const open = day >= lastDay - 1
    const dur = r.int(22, 55) * 60_000
    const finished = started + dur
    const ordered = sp.walk ? lines.slice().sort((a, b) => WALK_ORDER.indexOf(a.aisle) - WALK_ORDER.indexOf(b.aisle)) : r.shuffle(lines)
    const done: Array<{ id: string; line: Line; at: number }> = []
    const ids: Array<{ id: string; line: Line }> = []
    ordered.forEach((ln, pos) => {
      const id = nextItem()
      ids.push({ id, line: ln })
      const unavailable = !open && r.chance(0.03)
      const checked = open ? (day === lastDay && pos < ordered.length / 2 ? 1 : 0) : unavailable ? 0 : 1
      const at = started + Math.round(((pos + 1) / (ordered.length + 1)) * dur)
      const price = sp.prices && !unavailable ? Math.round(r.range(...(PRICE[ln.aisle] ?? PRICE.other)) / 5) * 5 : undefined
      items.push(
        row(checked || unavailable ? at : created, {
          id, list_id: listId, name: ln.name, normalized_name: canonicalKey(ln.name), qty: ln.qty, unit: ln.unit ?? undefined, aisle: ln.aisle,
          price_cents: price, checked: checked ? 1 : undefined, unavailable: unavailable ? 1 : undefined, checked_at: checked || unavailable ? at : undefined,
          source_app: ln.ref?.app, source_ref: ln.ref?.id, source_title: ln.ref?.title, position: pos, created_at: created, content_updated_at: created,
        }),
      )
      if (checked) done.push({ id, line: ln, at })
    })
    lists.push(
      row(open ? created : finished, { id: listId, name: title, store_id: store, position: listNo++, archived: open ? undefined : 1, created_at: created }),
    )
    if (sp.walk && !open && day >= c.days * 0.45) {
      trips.push(
        row(null, {
          id: nextTrip(), list_id: listId, store_id: store, started_at: started, finished_at: finished, walk: 1, open_at_start: lines.length,
          ticks: done.map((d): Json => ({ itemId: d.id, key: canonicalKey(d.line.name), name: d.line.name, aisle: d.line.aisle, ...(d.line.qty !== undefined ? { qty: d.line.qty } : {}), ...(d.line.unit ? { unit: d.line.unit } : {}), at: d.at })),
          decision: r.weighted<string | undefined>([['saved', 0.25], ['kept', 0.1], [undefined, 0.65]]),
        }),
      )
    }
  }

  const pickStaples = (n: number, taken: Set<string>): Line[] => {
    const out: Line[] = []
    const core = staples.filter((s) => s.core && r.chance(0.8))
    const rest = r.shuffle(staples.filter((s) => !s.core && r.chance(0.5)))
    for (const s of [...r.shuffle(core), ...rest]) {
      if (out.length >= n) break
      const key = canonicalKey(s.name)
      if (taken.has(key)) continue
      taken.add(key)
      out.push({ name: s.name, qty: s.qty[0] === s.qty[1] ? s.qty[0] : r.int(s.qty[0], s.qty[1]), unit: s.unit, aisle: aisleOf(s.name) })
    }
    return out
  }

  /** Travel and illness stop the shopping; an injury does not. */
  const away = (d: number): boolean => {
    const g = c.gapAt(d)
    return g === 'travel' || g === 'illness'
  }
  const recipeById = new Map(recpy.recipes.map((x) => [x.id, x]))
  const weekPlans = new Map(recpy.planWeeks.map((p) => [p.start, p]))
  let firstMonday = sp.startOffset
  while (weekday(c.day0 + firstMonday) !== 0) firstMonday++
  const extras: number[] = []
  const nExtra = Math.max(2, Math.round(c.days / 180))
  for (let i = 0; i < nExtra; i++) extras.push(r.int(20, c.days - 5))

  for (let w = firstMonday; w < c.days + 7; w += 7) {
    const plan = weekPlans.get(w)
    const mainDay = plan ? w - 2 : w + 5 + (r.chance(0.3) ? 1 : 0)
    const wholeWeek = (): boolean => {
      for (let k = -2; k < 6; k++) if (away(w + k)) return true
      return false
    }
    const trips1 = Math.floor(sp.tripsPerWeek) + (r.chance(sp.tripsPerWeek - Math.floor(sp.tripsPerWeek)) ? 1 : 0)
    if (mainDay > lastDay) continue
    if (wholeWeek() && !plan) continue
    for (let t = 0; t < trips1; t++) {
      const day = t === 0 ? mainDay : clamp(w + 2 + (t - 1) * 2, 0, lastDay)
      if (day < sp.startOffset || day > lastDay || away(day)) continue
      const taken = new Set<string>()
      const lines: Line[] = []
      if (t === 0 && plan) {
        for (const e of plan.entries) {
          const rec = recipeById.get(e.recipeId)
          if (!rec) continue
          let n = 0
          for (const ing of rec.ingredients) {
            if (n >= 4) break
            if (ing.unit === 'tsp' || ing.unit === 'tbsp' || ing.unit === 'cm' || /oil|salt|water/.test(ing.item)) continue
            const key = canonicalKey(ing.item)
            if (taken.has(key)) continue
            taken.add(key)
            const unit = ing.unit === 'clove' ? 'head' : ing.unit === 'stalk' ? null : ing.unit
            lines.push({ name: cap(ing.item), qty: shopQty(ing.quantity * (e.servings / rec.servings), ing.unit), unit, aisle: aisleOf(ing.item), ref: { app: 'recpy', id: rec.id, title: rec.title } })
            n++
          }
        }
      }
      const target = (t === 0 ? sp.itemsPerTrip : Math.round(sp.itemsPerTrip * 0.4)) + r.int(-2, 2)
      lines.push(...pickStaples(Math.max(3, target - lines.length), taken))
      if (!lines.length) continue
      const d = dayToIso(c.day0 + day)
      const title = `Groceries ${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`
      const store = t === 0 ? storeIds[0] : r.pick(storeIds)
      shop(day, title, lines, store, Math.max(0, day - (t === 0 ? 1 : 0)))
    }
    for (const e of extras) if (e >= w && e < w + 7 && e <= lastDay && e >= sp.startOffset) {
      const sp2 = r.pick(SPECIALTY)
      const lines = sp2.items.slice(0, r.int(3, sp2.items.length)).map(([name, aisle]): Line => ({ name, aisle, qty: r.chance(0.4) ? r.int(1, 4) : undefined }))
      shop(e, sp2.name, lines, r.pick(storeIds), e)
    }
  }
  lists.sort((a, b) => (a.created_at as number) - (b.created_at as number))
  lists.forEach((l, i) => (l.position = i))

  // Templates, pantry stock, overrides, settings.
  const templates: PersonaRow[] = []
  const templateItems: PersonaRow[] = []
  const nextTpl = idMaker('t')
  const nextTplItem = idMaker('u')
  const basics = staples.filter((s) => s.core).slice(0, 10)
  const tplId = nextTpl()
  templates.push(row(at0, { id: tplId, name: 'Weekly basics', icon: 'cart' }))
  basics.forEach((s, pos) => templateItems.push(row(at0, { id: nextTplItem(), template_id: tplId, name: s.name, qty: s.qty[0], unit: s.unit ?? undefined, aisle: aisleOf(s.name), position: pos })))
  if (c.spec.profile.householdSize >= 3) {
    const t2 = nextTpl()
    templates.push(row(at0, { id: t2, name: 'Party snacks', icon: 'party' }))
    ;['Crisps', 'Lemonade', 'Paper cups', 'Ice'].forEach((n, pos) => templateItems.push(row(at0, { id: nextTplItem(), template_id: t2, name: n, aisle: aisleOf(n) === 'other' ? 'snacks' : aisleOf(n), position: pos })))
  }
  const stock: PersonaRow[] = []
  const endAt = atMinute(c.day0 + lastDay, 11 * 60)
  r.shuffle(staples).slice(0, 18).forEach((s, i) => {
    const status = r.weighted<string>([['have', 0.7], ['soon', 0.15], ['need', 0.15]])
    stock.push(row(endAt - i * 60_000, { id: `k${i.toString(36)}`, name: s.name, normalized_name: canonicalKey(s.name), status, qty: status === 'need' ? undefined : s.qty[0], unit: s.unit ?? undefined, aisle: aisleOf(s.name), best_before: status === 'soon' ? dayToIso(c.day0 + lastDay + r.int(1, 5)) : undefined }))
  })
  const overrides = [
    row(at0, { id: canonicalKey('oat drink'), aisle: 'dairy_eggs' }),
    row(at0, { id: canonicalKey('firm tofu'), aisle: 'produce' }),
  ]
  const setting = [row(at0, { id: 'currency', value: 'EUR' }), row(at0, { id: 'pref.haptics', value: true })]

  return { store: storeRows, store_aisle: aisleRows, list: lists, item: items, template: templates, template_item: templateItems, stock, category_override: overrides, setting, trip: trips }
}

const round5 = (v: number): number => Math.round(v * 1e5) / 1e5
