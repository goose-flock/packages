# Changelog

## 0.1.1

- Licensed under Apache-2.0: `LICENSE` and `NOTICE` ship in the package, and every source file starts with an SPDX header. No code changes.

## 0.1.0

- First release, extracted from Repr's database layer (`db.ts` and `repo/base.ts`).
- Migrations are an argument: `migrate(db, migrations)`, `checkMigrations`, `openMigrated(open, migrations)`; `SYNC_COLUMNS` and `Migration` moved here.
- `changedSince` now requires the table list (Repr's `SYNC_TABLES` stays in Repr).
- The vitest peer is gone. `Db.transaction` documents that a call made while another transaction is open joins it, and `describeDriver` pins that. (0.1.0 was cut once before any app used it, then re-cut.)
- `applyRemote` rejects table and column names that are not `^[a-z_][a-z0-9_]*$`.
- Drivers split into `./expo`, `./node`; `./testing` holds `describeDriver` and `fakeClock`.
