// SPDX-License-Identifier: Apache-2.0

/** The five Flock apps a persona has data in. */
export const APP_IDS = ['repr', 'runr', 'nibbl', 'recpy', 'pantri'] as const
export type AppId = (typeof APP_IDS)[number]

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/**
 * One table row, written the way the app's own table has it: snake_case column names, ids, epoch-ms times and
 * YYYY-MM-DD days, SI units. Differences from the raw SQLite row:
 *  - A column that would be NULL is left out, so the table's own default applies.
 *  - A column the app stores as JSON text holds the JSON value itself here (an array or an object, not a string).
 *    The loader turns it into text. `tables.ts` says which columns those are.
 */
export type PersonaRow = Record<string, Json>

/** table name -> rows, listed in a safe insert order (parents before children). */
export type AppRows = Record<string, PersonaRow[]>

/** Facts about the person that more than one app would hold. Fictional. */
export interface PersonaProfile {
  /** A first name that belongs to nobody in particular. */
  name: string
  sex: 'female' | 'male'
  /** For example '25-34'. There is no birth date. */
  ageRange: string
  heightCm: number
  startWeightKg: number
  endWeightKg: number
  diet: 'omnivore' | 'vegetarian' | 'vegan' | 'gluten-free'
  householdSize: number
  /** Short, plain description of how this person uses the apps. */
  summary: string
}

/** The schema version of each app's data layer that these rows were written for (its `LATEST_VERSION`). */
export type SchemaVersions = Record<AppId, number>

export interface PersonaPack {
  /** Pack format version. */
  v: 1
  /** 'p01' ... 'p10'. */
  id: string
  /** The seed this persona was made from. */
  seed: number
  profile: PersonaProfile
  /** First and last calendar day of the data, YYYY-MM-DD (both included). */
  startDate: string
  endDate: string
  schema: SchemaVersions
  apps: Record<AppId, AppRows>
}
