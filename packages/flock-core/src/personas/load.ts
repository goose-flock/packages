// SPDX-License-Identifier: Apache-2.0

/**
 * The loader an app's debug build calls to fill its own database with one persona. It takes any database that
 * can run a statement and read a row, which is what `@goose/data-core`'s `Db` is. Nothing here wires it into
 * an app; an app decides when to call it.
 *
 *   import { loadPersona, generatePersona } from '@goose/flock-core/personas'
 *   await loadPersona(db, generatePersona('p03'), 'runr', { replace: true, schemaVersion: LATEST_VERSION })
 */
import { TABLE_SPECS } from './tables.js'
import { decodePack, encodePack } from './pack.js'
import { validatePack } from './validate.js'
import { APP_IDS, type AppId, type PersonaPack } from './types.js'

/** The two or three things the loader needs from a database. `@goose/data-core`'s `Db` fits. */
export interface PersonaDb {
  run(sql: string, params?: Array<string | number | null>): Promise<{ changes: number }>
  get<T = Record<string, unknown>>(sql: string, params?: Array<string | number | null>): Promise<T | null>
  transaction<T>(fn: () => Promise<T>): Promise<T>
}

export interface LoadOptions {
  /** Delete what is in the persona's tables first. Without it the load stops if any of them has rows. */
  replace?: boolean
  /** The app's own `LATEST_VERSION`. When given, the load stops if the app is older than the rows. */
  schemaVersion?: number
  /** Called now and then with the number of rows written so far. */
  onProgress?: (rows: number) => void
}

export interface LoadResult {
  app: AppId
  rows: number
  tables: Record<string, number>
}

export class PersonaLoadError extends Error {}

/** Reads a pack from file text (see `personaToJson`) and checks it. Throws `PersonaLoadError` listing what is wrong. */
export function readPersonaPack(json: string): PersonaPack {
  let pack: PersonaPack
  try {
    pack = decodePack(json)
  } catch {
    throw new PersonaLoadError('That is not a persona pack file')
  }
  if (!pack || typeof pack !== 'object' || pack.v !== 1 || !pack.apps || !pack.schema) throw new PersonaLoadError('That is not a persona pack')
  const problems = validatePack(pack)
  if (problems.length) throw new PersonaLoadError(`The persona pack has problems:\n${problems.slice(0, 10).join('\n')}`)
  return pack
}

/** The file text for a pack: what an app would ship as a debug asset. Under 2 MB for every persona. */
export function personaToJson(pack: PersonaPack): string {
  return encodePack(pack)
}

/** Writes one app's rows of a persona into the app's database, in one transaction. */
export async function loadPersona(db: PersonaDb, pack: PersonaPack, app: AppId, opts: LoadOptions = {}): Promise<LoadResult> {
  if (!APP_IDS.includes(app)) throw new PersonaLoadError(`Unknown app ${String(app)}`)
  const need = pack.schema[app]
  if (opts.schemaVersion !== undefined && opts.schemaVersion < need) {
    throw new PersonaLoadError(`${app} is at schema version ${opts.schemaVersion}, the persona needs ${need}`)
  }
  // An app that is newer than the rows may have changed a table. The insert then fails on the real column, and the
  // transaction rolls back, so nothing is half written. Regenerate with an updated spec.
  const specs = TABLE_SPECS[app]
  const data = pack.apps[app]
  const filled = specs.filter((s) => (data[s.name] ?? []).length > 0)

  // Check every column before touching the database: names come from a file, and become SQL.
  for (const spec of filled) {
    for (const [i, row] of data[spec.name].entries()) {
      for (const key of Object.keys(row)) if (!spec.cols[key]) throw new PersonaLoadError(`${app}.${spec.name}[${i}]: unknown column ${key}`)
    }
  }

  return db.transaction(async () => {
    if (opts.replace) {
      for (const spec of [...filled].reverse()) await db.run(`DELETE FROM ${spec.name}`)
    } else {
      for (const spec of filled) {
        const has = await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${spec.name}`)
        if (has && Number(has.n) > 0) throw new PersonaLoadError(`${app}.${spec.name} already has rows; pass { replace: true } to overwrite them`)
      }
    }
    const tables: Record<string, number> = {}
    let total = 0
    for (const spec of filled) {
      for (const row of data[spec.name]) {
        const cols = Object.keys(row)
        const params = cols.map((k) => {
          const v = row[k]
          return spec.cols[k].kind === 'j' ? JSON.stringify(v) : (v as string | number)
        })
        await db.run(`INSERT INTO ${spec.name} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, params)
        total++
        if (opts.onProgress && total % 500 === 0) opts.onProgress(total)
      }
      tables[spec.name] = data[spec.name].length
    }
    opts.onProgress?.(total)
    return { app, rows: total, tables }
  })
}
