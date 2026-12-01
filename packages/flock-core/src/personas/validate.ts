// SPDX-License-Identifier: Apache-2.0

/** Checks a persona pack against the table specs: columns, kinds, required values, ids and references. */
import { REFERENCES, SCHEMA_VERSIONS, TABLE_SPECS, type ColSpec } from './tables.js'
import { APP_IDS, type Json, type PersonaPack, type PersonaRow } from './types.js'

function jsonOk(v: Json, depth = 0): boolean {
  if (depth > 12) return false
  if (v === null) return true
  if (typeof v === 'number') return Number.isFinite(v)
  if (typeof v === 'string' || typeof v === 'boolean') return true
  if (Array.isArray(v)) return v.every((x) => jsonOk(x, depth + 1))
  return Object.values(v).every((x) => jsonOk(x, depth + 1))
}

function cellProblem(col: ColSpec, v: Json): string | null {
  switch (col.kind) {
    case 't':
      return typeof v === 'string' ? null : 'should be text'
    case 'i':
      return typeof v === 'number' && Number.isInteger(v) ? null : 'should be a whole number'
    case 'r':
      return typeof v === 'number' && Number.isFinite(v) ? null : 'should be a number'
    case 'j':
      return v !== null && jsonOk(v) ? null : 'should be JSON (no NaN, no null)'
  }
}

/** Every problem found, as short sentences. An empty list means the pack is well formed. */
export function validatePack(pack: PersonaPack): string[] {
  const errors: string[] = []
  const add = (msg: string): void => {
    if (errors.length < 200) errors.push(`${pack.id}: ${msg}`)
  }
  if (pack.v !== 1) add(`unknown pack version ${String(pack.v)}`)
  for (const app of APP_IDS) {
    if (pack.schema[app] !== SCHEMA_VERSIONS[app]) add(`${app}: schema version ${pack.schema[app]} is not ${SCHEMA_VERSIONS[app]}`)
    const data = pack.apps[app]
    if (!data) {
      add(`${app}: missing`)
      continue
    }
    const specs = new Map(TABLE_SPECS[app].map((t) => [t.name, t]))
    for (const name of Object.keys(data)) if (!specs.has(name)) add(`${app}.${name}: not a table of ${app}`)
    const ids = new Map<string, Set<string>>()
    for (const spec of specs.values()) {
      const rows: PersonaRow[] = data[spec.name] ?? []
      const seen = new Set<string>()
      ids.set(spec.name, seen)
      for (const [i, row] of rows.entries()) {
        const where = `${app}.${spec.name}[${i}]`
        for (const key of Object.keys(row)) {
          const col = spec.cols[key]
          if (!col) {
            add(`${where}: unknown column ${key}`)
            continue
          }
          const p = cellProblem(col, row[key])
          if (p) add(`${where}.${key}: ${p}`)
        }
        for (const [key, col] of Object.entries(spec.cols)) if (col.required && !(key in row)) add(`${where}: missing ${key}`)
        if (spec.synced && row.deleted !== undefined && row.deleted !== 0 && row.deleted !== 1) add(`${where}: deleted must be 0 or 1`)
        const id = row.id
        if (typeof id === 'string') {
          if (seen.has(id)) add(`${where}: duplicate id ${id}`)
          seen.add(id)
        }
      }
    }
    for (const [child, col, parent] of REFERENCES[app]) {
      const parentIds = ids.get(parent) ?? new Set<string>()
      for (const [i, row] of (data[child] ?? []).entries()) {
        const v = row[col]
        if (typeof v === 'string' && !parentIds.has(v)) add(`${app}.${child}[${i}].${col}: no ${parent} with id ${v}`)
      }
    }
  }
  return errors
}
