# @goose/flock-core

The shared core of the Goose Flock. Not released yet; for now it holds one thing, the synthetic persona generator.

## Personas

Ten made-up people, each with about two years of data in the five apps, for spikes, evals, demos and debug builds. Pure TypeScript, no dependencies.

- **Seeded and deterministic.** The same seed and end date give the same bytes on any machine. The generator never reads the clock and uses no floating-point function whose last digit can differ between engines.
- **In each app's own record shapes.** Rows are table rows as the app's `src/data/schema.ts` defines them (snake_case columns, epoch-ms times, `YYYY-MM-DD` days, SI units). `TABLE_SPECS` lists the columns and `SCHEMA_VERSIONS` the schema version each app was written for. The rows were checked against the real migrations of all five apps with foreign keys on.
- **No real people or places.** First names that belong to nobody, recipes written for this package, a made-up web address for recipe links. Every Runr route is a closed loop in open sea within a few kilometres of latitude 0.5, longitude 0.5, as Runr's own test traces are. Pantri stores sit in the same spot.
- **Under 2 MB per persona** as a file (`personaToJson`). A table is written as column names once plus rows of values, and Runr tracks hold about 25 points, not one a second.

| Persona | Who |
|---|---|
| p01 Ines | Hybrid athlete: lifts three days, runs three, half marathon, eats more on training days |
| p02 Tomas | Strength first: four lifting days, a bulk, big-batch cooking |
| p03 Wren | Marathon runner, heart-rate watch, little strength work |
| p04 Odile | Back to fitness: run-walks, steady weight loss, vegetarian, peanut allergy |
| p05 Kasper | Busy parent: everything in bursts, cooks for four, three stores |
| p06 Amara | Plant-based all-rounder, push-pull-legs, vegan |
| p07 Lior | Trail runner, knee injury in the middle, gluten-free |
| p08 Bram | Later in life: machines, walk-jogs, low-salt cooking |
| p09 Suvi | Calisthenics and a careful cut, meal prep, tree-nut allergy |
| p10 Dax | Cook and shopper who rarely trains and joined Repr late |

Each has gaps for illness, travel or injury that stop the right things, and apps they joined late. The apps tell one story: Nibbl's training-day food points at real Repr sessions, and Pantri's weekly shop is built from the Recpy week plan.

```ts
import { generatePersona, loadPersona, personaToJson, readPersonaPack } from '@goose/flock-core/personas'

const pack = generatePersona('p03')               // or generatePersonas()
const file = personaToJson(pack)                  // the file an app can ship as a debug asset
await loadPersona(db, readPersonaPack(file), 'runr', { replace: true, schemaVersion: LATEST_VERSION })
```

`loadPersona(db, pack, app, options)` writes one app's rows in one transaction, parents first. `db` needs `run`, `get` and `transaction`, which is what `@goose/data-core`'s `Db` has. It stops if the tables already have rows (unless `replace: true`), if the app's schema version is older than the rows, or if a column name is not in the table spec. Columns with no value are left out of the INSERT so the table's own default applies. Nothing in any app calls it yet.

When an app adds a migration that changes a table filled here, update `src/personas/tables.ts` and the generator, and raise `SCHEMA_VERSIONS`.
