# @goose/data-core

The data layer every flock app shares: the `Db` contract, drivers, versioned migrations, and the repository helpers (ids, upsert, soft delete, sync read and write). Migrations and table lists are always arguments; nothing under `.` imports a driver or knows an app's schema.

## Entry points

| Import | What it is |
|---|---|
| `@goose/data-core` | `Db`, `DbBase`, `Row`, `SqlValue`, `withTransactions`; `Migration`, `SYNC_COLUMNS`, `migrate`, `checkMigrations`, `openMigrated`; repo base: `makeCtx`, `Ctx`, `RepoOptions`, `newId`, `toJson`, `fromJson`, `nn`, `bool`, `upsert`, `softDelete`, `placeholders`, `normalizeName`, `changedSince`, `applyRemote` |
| `@goose/data-core/expo` | `openExpoDb(name)`: expo-sqlite with WAL and foreign keys on. No migration. |
| `@goose/data-core/node` | `openNodeMemoryDb()`: node:sqlite in memory, for tests only (Node 22+). Never bundle it into an app. |
| `@goose/data-core/testing` | `describeDriver(open, name?)`: the driver conformance suite; `fakeClock(start, step)`. Imports vitest. |

## Using it

```ts
// src/data/db.ts in an app
import { openMigrated, type Db } from '@goose/data-core';
import { openExpoDb } from '@goose/data-core/expo';
import { MIGRATIONS } from './schema';

export const openDb = (name = 'repr.db'): Promise<Db> => openMigrated(() => openExpoDb(name), MIGRATIONS);

// src/data/testDb.ts
import { openMigrated } from '@goose/data-core';
import { openNodeMemoryDb } from '@goose/data-core/node';
export const openMemoryDb = () => openMigrated(openNodeMemoryDb, MIGRATIONS);

// the app's own sync table list
export const SYNC_TABLES = ['exercise', 'session' /* ... */] as const;
const changes = await changedSince(ctx, since, SYNC_TABLES);
```

Schema rules: never edit a shipped migration, append one. Every synced table ends with `SYNC_COLUMNS` (`updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0`) and has a TEXT `id` primary key. `checkMigrations` (called by `migrate` and `openMigrated`) throws unless versions are 1, 2, 3, ... in order. Each migration runs in its own transaction together with its `PRAGMA user_version`, so a failure leaves the old version and none of its changes.

## Behaviour worth knowing

- `applyRemote(ctx, table, rows)` is last-writer-wins on `updated_at` (equal timestamps keep the local row). Remote data is untrusted: it **throws before writing anything** if the table or any column name does not match `^[a-z_][a-z0-9_]*$`. (Repr's earlier hand-written copy wrote remote column names into SQL and was only safe because the caller cleaned rows first.)
- `changedSince(ctx, since, tables)`: `tables` is required, it is the app's own sync list.
- `Db.transaction` serialises concurrent transactions on the single connection, and a call made while one is running joins it (nested calls). It cannot tell a concurrent caller from a nested one: do not start an unrelated transaction while another is awaiting, start them together or one after another.
- Pantri keeps a small wrapper for its content-stamped `upsert` and its own `applyChanges`; neither is in this package.

## A new driver

Implement `DbBase` (`exec`, `run`, `all`, `get`, `close`), wrap it with `withTransactions(base, begin, commit, rollback)`, and run `describeDriver(open)` in a test. The Expo-web build uses `./expo` (expo-sqlite on web: wasm and COOP/COEP). A driver that needs no special headers (OPFS or sql.js) would be a `./web` entry that passes the same suite.

## Peers

`expo-sqlite ^58.0.15` (optional: only `./expo`). `./testing` imports `vitest` and resolves the app's own copy; it is not declared as a peer, because an optional peer rewrites every consumer's lockfile (dev flags become `devOptional`).

