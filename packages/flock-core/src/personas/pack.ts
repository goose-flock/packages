// SPDX-License-Identifier: Apache-2.0

/**
 * The file format of a persona pack. In memory a pack holds rows as objects (easy to read and test). On disk
 * each table is stored as columns plus rows of values, so the column names are written once per table, not once
 * per row. That keeps a persona with two years of data well under 2 MB. A value of null means "not set": the
 * loader leaves that column out so the table's own default applies.
 */
import { TABLE_SPECS } from './tables.js'
import { APP_IDS, type AppId, type AppRows, type Json, type PersonaPack, type PersonaRow } from './types.js'

interface TableFile {
  /** Column names, in table order, only those some row uses. */
  c: string[]
  /** One array per row, one value per column, trailing nulls cut off. */
  r: Json[][]
}

interface PackFile extends Omit<PersonaPack, 'apps'> {
  /** Marks the format. */
  f: 'columns'
  apps: Record<AppId, Record<string, TableFile>>
}

export function encodePack(pack: PersonaPack): string {
  const apps = {} as PackFile['apps']
  for (const app of APP_IDS) {
    apps[app] = {}
    for (const spec of TABLE_SPECS[app]) {
      const rows = pack.apps[app][spec.name]
      if (!rows || !rows.length) continue
      const used = new Set<string>()
      const slim = rows.map((row) => {
        if (spec.stamp && row.updated_at !== undefined && row.updated_at === row[spec.stamp]) {
          const { updated_at: _u, ...rest } = row
          void _u
          return rest
        }
        return row
      })
      for (const row of slim) for (const k of Object.keys(row)) used.add(k)
      const c = Object.keys(spec.cols).filter((k) => used.has(k))
      const r = slim.map((row) => {
        const out: Json[] = c.map((k) => (k in row ? row[k] : null))
        while (out.length && out[out.length - 1] === null) out.pop()
        return out
      })
      apps[app][spec.name] = { c, r }
    }
  }
  const file: PackFile = { ...pack, f: 'columns', apps }
  return JSON.stringify(file)
}

export function decodePack(text: string): PersonaPack {
  const file = JSON.parse(text) as PackFile
  if (!file || file.f !== 'columns' || !file.apps) throw new Error('Not a persona pack file')
  const apps = {} as Record<AppId, AppRows>
  for (const app of APP_IDS) {
    apps[app] = {}
    // Every table is there, empty or not.
    for (const spec of TABLE_SPECS[app]) apps[app][spec.name] = []
    for (const [name, t] of Object.entries(file.apps[app] ?? {})) {
      const stamp = TABLE_SPECS[app].find((x) => x.name === name)?.stamp
      apps[app][name] = t.r.map((vals) => {
        const row: PersonaRow = {}
        for (let i = 0; i < vals.length; i++) if (vals[i] !== null) row[t.c[i]] = vals[i]
        if (stamp && row.updated_at === undefined && row[stamp] !== undefined) row.updated_at = row[stamp]
        return row
      })
    }
  }
  const { f: _format, ...rest } = file
  void _format
  return { ...rest, apps }
}
