// SPDX-License-Identifier: Apache-2.0

/**
 * The ten personas: who they are and how they use each app. The generator turns one of these plus a seed into
 * about two years of rows. Names are plain first names that belong to nobody in particular. Nothing here points
 * at a real person, address or place.
 *
 * Days of the week are 0 = Monday ... 6 = Sunday. Day offsets count from the first day of the data.
 */
import type { PersonaProfile } from './types.js'

export type Goal = 'maintain' | 'fat_loss' | 'muscle_gain' | 'performance'
export type LiftStyle = 'fullbody' | 'upperlower' | 'ppl' | 'calisthenics'
export type RunKind = 'recovery' | 'easy' | 'long' | 'tempo' | 'intervals'
export type Diet = PersonaProfile['diet']

/** A stretch of life that stops some things. */
export interface Gap {
  from: number
  days: number
  kind: 'injury' | 'illness' | 'travel'
}

export interface ReprSpec {
  style: LiftStyle
  level: 'beginner' | 'intermediate' | 'advanced'
  /** Weekdays that are lifting days when everything goes to plan. */
  days: number[]
  /** Chance a planned day happens. */
  adherence: number
  /** 1 = typical for the level; above 1 lifts heavier relative to body weight. */
  strength: number
  /** Usual start time, minutes after midnight. */
  startMinute: number
  /** Days from the first day until the first session. */
  startOffset: number
  /** Light-load person: machines and dumbbells, no barbell. */
  noBarbell?: boolean
}

export interface RunrSpec {
  /** Weekday to kind of run when everything goes to plan. */
  plan: Array<[number, RunKind]>
  adherence: number
  /** Easy pace at the start, seconds per km, and how much faster it gets by the end (a fraction). */
  easyPace: number
  improve: number
  /** Easy run length range in km, and the long run range (start, peak) in km. */
  easyKm: [number, number]
  longKm: [number, number]
  /** Metres climbed per km (trail runners high, city runners low). */
  climbPerKm: number
  /** Wears a heart-rate strap or watch. */
  hr: boolean
  maxHr: number
  shoes: number
  startMinute: number
  startOffset: number
  /** Races to put in the history (a name and the distance in km each, spread over the two years). */
  races: Array<[string, number]>
}

export interface NibblSpec {
  /** 0 to 1: how many weeks are fully logged. */
  diligence: number
  goal: Goal
  strictness: 'gentle' | 'balanced' | 'precise'
  activity: 'sedentary' | 'light' | 'moderate' | 'active'
  /** Adds food on days with a Repr session (Nibbl's training-day setting). */
  trainingAdjust: boolean
  /** Entries logged per meal slot, roughly. */
  entriesPerMeal: number
  /** Logs a daily vitamin or similar supplement. */
  supplement?: string
  startOffset: number
}

export interface RecpySpec {
  cooksPerWeek: number
  /** Fraction of weeks that have a week plan. */
  planned: number
  /** Plans lunches too (cooks on Sunday for the week). */
  mealPrep: boolean
  recipes: number
  /** People at the table. */
  servings: number
  /** 0 to 1: how often a cook is rated. */
  rates: number
  startOffset: number
}

export interface PantriSpec {
  tripsPerWeek: number
  itemsPerTrip: number
  stores: number
  prices: boolean
  /** Uses the walk-the-aisles mode, so trips have a tick log. */
  walk: boolean
  startOffset: number
}

export interface PersonaSpec {
  id: string
  profile: PersonaProfile
  allergens: string[]
  dislikes: string[]
  gaps: Gap[]
  repr: ReprSpec
  runr: RunrSpec
  nibbl: NibblSpec
  recpy: RecpySpec
  pantri: PantriSpec
}

const W = (a: number[]): number[] => a

export const PERSONAS: PersonaSpec[] = [
  {
    id: 'p01',
    profile: {
      name: 'Ines', sex: 'female', ageRange: '25-34', heightCm: 168, startWeightKg: 62, endWeightKg: 61.5,
      diet: 'omnivore', householdSize: 2,
      summary: 'Hybrid athlete: lifts three days, runs three, trains for a half marathon. Logs food closely and eats more on training days.',
    },
    allergens: [], dislikes: ['olives'],
    gaps: [{ from: 210, days: 9, kind: 'illness' }, { from: 455, days: 12, kind: 'travel' }],
    repr: { style: 'upperlower', level: 'intermediate', days: W([0, 2, 4]), adherence: 0.8, strength: 1.05, startMinute: 18 * 60 + 15, startOffset: 0 },
    runr: {
      plan: [[1, 'easy'], [3, 'tempo'], [6, 'long']], adherence: 0.76, easyPace: 335, improve: 0.07,
      easyKm: [6, 9], longKm: [12, 21], climbPerKm: 6, hr: true, maxHr: 190, shoes: 3, startMinute: 7 * 60, startOffset: 0,
      races: [['Spring 10K', 10], ['Autumn half marathon', 21.1]],
    },
    nibbl: { diligence: 0.72, goal: 'performance', strictness: 'balanced', activity: 'active', trainingAdjust: true, entriesPerMeal: 1.45, startOffset: 0 },
    recpy: { cooksPerWeek: 4, planned: 0.7, mealPrep: false, recipes: 34, servings: 2, rates: 0.6, startOffset: 0 },
    pantri: { tripsPerWeek: 0.9, itemsPerTrip: 14, stores: 2, prices: false, walk: true, startOffset: 0 },
  },
  {
    id: 'p02',
    profile: {
      name: 'Tomas', sex: 'male', ageRange: '25-34', heightCm: 183, startWeightKg: 84, endWeightKg: 92,
      diet: 'omnivore', householdSize: 1,
      summary: 'Strength first: four lifting days, a gentle bulk with high protein, an easy run now and then. Cooks big batches.',
    },
    allergens: [], dislikes: ['beetroot'],
    gaps: [{ from: 300, days: 7, kind: 'illness' }],
    repr: { style: 'upperlower', level: 'advanced', days: W([0, 1, 3, 4]), adherence: 0.9, strength: 1.2, startMinute: 6 * 60 + 30, startOffset: 0 },
    runr: {
      plan: [[5, 'easy']], adherence: 0.4, easyPace: 345, improve: 0.03, easyKm: [4, 6], longKm: [6, 8],
      climbPerKm: 4, hr: false, maxHr: 188, shoes: 1, startMinute: 9 * 60, startOffset: 40, races: [],
    },
    nibbl: { diligence: 0.8, goal: 'muscle_gain', strictness: 'precise', activity: 'active', trainingAdjust: true, entriesPerMeal: 1.5, supplement: 'Creatine', startOffset: 0 },
    recpy: { cooksPerWeek: 3, planned: 0.6, mealPrep: true, recipes: 26, servings: 4, rates: 0.4, startOffset: 20 },
    pantri: { tripsPerWeek: 1, itemsPerTrip: 18, stores: 1, prices: true, walk: false, startOffset: 0 },
  },
  {
    id: 'p03',
    profile: {
      name: 'Wren', sex: 'female', ageRange: '35-44', heightCm: 172, startWeightKg: 58, endWeightKg: 57.5,
      diet: 'omnivore', householdSize: 2,
      summary: 'Marathon runner: five runs a week with a heart-rate watch, a little strength work, carbs on purpose.',
    },
    allergens: [], dislikes: ['mushrooms'],
    gaps: [{ from: 330, days: 8, kind: 'illness' }, { from: 560, days: 10, kind: 'travel' }],
    repr: { style: 'fullbody', level: 'beginner', days: W([2]), adherence: 0.7, strength: 0.9, startMinute: 12 * 60 + 30, startOffset: 30 },
    runr: {
      plan: [[1, 'easy'], [3, 'intervals'], [4, 'easy'], [6, 'long']], adherence: 0.74, easyPace: 320, improve: 0.06,
      easyKm: [7, 10], longKm: [14, 30], climbPerKm: 5, hr: true, maxHr: 186, shoes: 4, startMinute: 6 * 60 + 15, startOffset: 0,
      races: [['Spring half marathon', 21.1], ['Autumn marathon', 42.2], ['Winter 10K', 10]],
    },
    nibbl: { diligence: 0.65, goal: 'performance', strictness: 'balanced', activity: 'active', trainingAdjust: false, entriesPerMeal: 1.4, startOffset: 0 },
    recpy: { cooksPerWeek: 4, planned: 0.5, mealPrep: false, recipes: 28, servings: 2, rates: 0.5, startOffset: 0 },
    pantri: { tripsPerWeek: 1, itemsPerTrip: 15, stores: 2, prices: false, walk: false, startOffset: 0 },
  },
  {
    id: 'p04',
    profile: {
      name: 'Odile', sex: 'female', ageRange: '45-54', heightCm: 163, startWeightKg: 84, endWeightKg: 73,
      diet: 'vegetarian', householdSize: 2,
      summary: 'Getting back to fitness: slow run-walks, two easy lifting days, a steady weight loss, a vegetarian plan every week.',
    },
    allergens: ['peanut'], dislikes: ['coriander'],
    gaps: [{ from: 150, days: 6, kind: 'illness' }, { from: 600, days: 10, kind: 'travel' }],
    repr: { style: 'fullbody', level: 'beginner', days: W([1, 4]), adherence: 0.85, strength: 0.75, startMinute: 17 * 60 + 45, startOffset: 14 },
    runr: {
      plan: [[0, 'easy'], [2, 'easy'], [5, 'long']], adherence: 0.8, easyPace: 520, improve: 0.17, easyKm: [2.5, 5],
      longKm: [4, 8], climbPerKm: 5, hr: false, maxHr: 170, shoes: 1, startMinute: 8 * 60 + 30, startOffset: 14,
      races: [['Charity 5K', 5]],
    },
    nibbl: { diligence: 0.8, goal: 'fat_loss', strictness: 'balanced', activity: 'light', trainingAdjust: false, entriesPerMeal: 1.5, supplement: 'Vitamin D', startOffset: 0 },
    recpy: { cooksPerWeek: 5, planned: 0.9, mealPrep: false, recipes: 32, servings: 2, rates: 0.7, startOffset: 0 },
    pantri: { tripsPerWeek: 0.9, itemsPerTrip: 14, stores: 2, prices: true, walk: true, startOffset: 0 },
  },
  {
    id: 'p05',
    profile: {
      name: 'Kasper', sex: 'male', ageRange: '35-44', heightCm: 178, startWeightKg: 88, endWeightKg: 90,
      diet: 'omnivore', householdSize: 4,
      summary: 'Busy parent: training and logging come in bursts and fade. Cooks for four, shops often in two or three stores.',
    },
    allergens: [], dislikes: ['blue cheese'],
    gaps: [{ from: 120, days: 14, kind: 'travel' }, { from: 380, days: 10, kind: 'illness' }, { from: 600, days: 8, kind: 'travel' }],
    repr: { style: 'fullbody', level: 'intermediate', days: W([0, 2, 5]), adherence: 0.55, strength: 1, startMinute: 6 * 60 + 15, startOffset: 0 },
    runr: {
      plan: [[1, 'easy'], [5, 'easy']], adherence: 0.5, easyPace: 360, improve: 0.04, easyKm: [4, 7], longKm: [7, 10],
      climbPerKm: 7, hr: false, maxHr: 182, shoes: 2, startMinute: 6 * 60 + 40, startOffset: 0, races: [],
    },
    nibbl: { diligence: 0.3, goal: 'fat_loss', strictness: 'gentle', activity: 'light', trainingAdjust: false, entriesPerMeal: 1.3, startOffset: 0 },
    recpy: { cooksPerWeek: 5, planned: 0.2, mealPrep: false, recipes: 30, servings: 4, rates: 0.2, startOffset: 0 },
    pantri: { tripsPerWeek: 1.3, itemsPerTrip: 22, stores: 3, prices: false, walk: false, startOffset: 0 },
  },
  {
    id: 'p06',
    profile: {
      name: 'Amara', sex: 'female', ageRange: '25-34', heightCm: 170, startWeightKg: 64, endWeightKg: 64,
      diet: 'vegan', householdSize: 2,
      summary: 'Plant-based all-rounder: push, pull and legs three days, two runs, vegan recipes and a B12 supplement.',
    },
    allergens: [], dislikes: ['tofu skin'],
    gaps: [{ from: 270, days: 7, kind: 'illness' }, { from: 500, days: 14, kind: 'travel' }],
    repr: { style: 'ppl', level: 'intermediate', days: W([0, 2, 4]), adherence: 0.85, strength: 0.95, startMinute: 7 * 60 + 15, startOffset: 0 },
    runr: {
      plan: [[1, 'easy'], [5, 'long']], adherence: 0.8, easyPace: 345, improve: 0.05, easyKm: [5, 8], longKm: [8, 14],
      climbPerKm: 8, hr: true, maxHr: 192, shoes: 2, startMinute: 8 * 60, startOffset: 0, races: [['Spring 10K', 10]],
    },
    nibbl: { diligence: 0.68, goal: 'maintain', strictness: 'balanced', activity: 'moderate', trainingAdjust: false, entriesPerMeal: 1.45, supplement: 'Vitamin B12', startOffset: 0 },
    recpy: { cooksPerWeek: 5, planned: 0.75, mealPrep: false, recipes: 34, servings: 2, rates: 0.6, startOffset: 0 },
    pantri: { tripsPerWeek: 0.9, itemsPerTrip: 15, stores: 2, prices: false, walk: true, startOffset: 0 },
  },
  {
    id: 'p07',
    profile: {
      name: 'Lior', sex: 'male', ageRange: '35-44', heightCm: 180, startWeightKg: 71, endWeightKg: 70,
      diet: 'gluten-free', householdSize: 2,
      summary: 'Trail runner with a knee injury in the middle: hilly runs, a long layoff with rehab lifting, gluten-free cooking.',
    },
    allergens: ['gluten'], dislikes: ['celery'],
    gaps: [{ from: 340, days: 49, kind: 'injury' }, { from: 620, days: 7, kind: 'illness' }],
    repr: { style: 'fullbody', level: 'beginner', days: W([1, 4]), adherence: 0.7, strength: 0.85, startMinute: 12 * 60 + 15, startOffset: 20 },
    runr: {
      plan: [[0, 'easy'], [2, 'tempo'], [4, 'easy'], [6, 'long']], adherence: 0.78, easyPace: 340, improve: 0.05,
      easyKm: [6, 10], longKm: [14, 28], climbPerKm: 38, hr: true, maxHr: 184, shoes: 3, startMinute: 6 * 60 + 45, startOffset: 0,
      races: [['Hill trail 15K', 15], ['Ridge trail 30K', 30]],
    },
    nibbl: { diligence: 0.6, goal: 'performance', strictness: 'gentle', activity: 'active', trainingAdjust: false, entriesPerMeal: 1.5, startOffset: 10 },
    recpy: { cooksPerWeek: 4, planned: 0.5, mealPrep: false, recipes: 28, servings: 2, rates: 0.5, startOffset: 0 },
    pantri: { tripsPerWeek: 0.8, itemsPerTrip: 15, stores: 2, prices: false, walk: false, startOffset: 0 },
  },
  {
    id: 'p08',
    profile: {
      name: 'Bram', sex: 'male', ageRange: '55-64', heightCm: 176, startWeightKg: 86, endWeightKg: 82,
      diet: 'omnivore', householdSize: 2,
      summary: 'Steady and later in life: light machine lifting, walk-jog sessions, low-salt cooking, shops in two stores.',
    },
    allergens: [], dislikes: ['liver'],
    gaps: [{ from: 240, days: 10, kind: 'illness' }, { from: 520, days: 21, kind: 'travel' }],
    repr: { style: 'fullbody', level: 'beginner', days: W([0, 3]), adherence: 0.8, strength: 0.7, startMinute: 10 * 60, startOffset: 0, noBarbell: true },
    runr: {
      plan: [[1, 'easy'], [3, 'easy'], [5, 'long']], adherence: 0.75, easyPace: 465, improve: 0.07, easyKm: [3, 5],
      longKm: [5, 8], climbPerKm: 6, hr: false, maxHr: 165, shoes: 2, startMinute: 8 * 60, startOffset: 0, races: [],
    },
    nibbl: { diligence: 0.6, goal: 'maintain', strictness: 'gentle', activity: 'light', trainingAdjust: false, entriesPerMeal: 1.4, supplement: 'Fish oil', startOffset: 0 },
    recpy: { cooksPerWeek: 6, planned: 0.6, mealPrep: false, recipes: 36, servings: 2, rates: 0.5, startOffset: 0 },
    pantri: { tripsPerWeek: 1.2, itemsPerTrip: 16, stores: 2, prices: true, walk: false, startOffset: 0 },
  },
  {
    id: 'p09',
    profile: {
      name: 'Suvi', sex: 'female', ageRange: '25-34', heightCm: 160, startWeightKg: 56, endWeightKg: 53,
      diet: 'vegetarian', householdSize: 1,
      summary: 'Calisthenics and a careful cut: pull-ups, push-ups and holds four days a week, meal-prepped lunches.',
    },
    allergens: ['tree nuts'], dislikes: ['cilantro'],
    gaps: [{ from: 200, days: 7, kind: 'illness' }],
    repr: { style: 'calisthenics', level: 'intermediate', days: W([0, 1, 3, 5]), adherence: 0.85, strength: 1, startMinute: 7 * 60, startOffset: 0 },
    runr: {
      plan: [[2, 'easy']], adherence: 0.5, easyPace: 350, improve: 0.04, easyKm: [3, 5], longKm: [5, 7],
      climbPerKm: 5, hr: false, maxHr: 194, shoes: 1, startMinute: 18 * 60, startOffset: 60, races: [],
    },
    nibbl: { diligence: 0.88, goal: 'fat_loss', strictness: 'precise', activity: 'moderate', trainingAdjust: true, entriesPerMeal: 1.6, supplement: 'Iron', startOffset: 0 },
    recpy: { cooksPerWeek: 4, planned: 0.85, mealPrep: true, recipes: 28, servings: 2, rates: 0.5, startOffset: 0 },
    pantri: { tripsPerWeek: 1, itemsPerTrip: 14, stores: 1, prices: false, walk: true, startOffset: 0 },
  },
  {
    id: 'p10',
    profile: {
      name: 'Dax', sex: 'male', ageRange: '25-34', heightCm: 185, startWeightKg: 95, endWeightKg: 93,
      diet: 'omnivore', householdSize: 3,
      summary: 'Cook and shopper: rarely trains, joined Repr late, logs mostly dinner, plans and cooks almost every day.',
    },
    allergens: [], dislikes: ['raisins'],
    gaps: [{ from: 180, days: 9, kind: 'travel' }, { from: 450, days: 12, kind: 'travel' }],
    repr: { style: 'fullbody', level: 'beginner', days: W([2]), adherence: 0.45, strength: 0.9, startMinute: 19 * 60, startOffset: 270 },
    runr: {
      plan: [[6, 'easy']], adherence: 0.25, easyPace: 400, improve: 0.03, easyKm: [3, 5], longKm: [4, 6],
      climbPerKm: 5, hr: false, maxHr: 190, shoes: 1, startMinute: 10 * 60, startOffset: 120, races: [],
    },
    nibbl: { diligence: 0.35, goal: 'fat_loss', strictness: 'gentle', activity: 'sedentary', trainingAdjust: false, entriesPerMeal: 1.3, startOffset: 30 },
    recpy: { cooksPerWeek: 6, planned: 0.85, mealPrep: false, recipes: 40, servings: 3, rates: 0.8, startOffset: 0 },
    pantri: { tripsPerWeek: 1.8, itemsPerTrip: 20, stores: 3, prices: true, walk: true, startOffset: 0 },
  },
]
