import { describe, expect, it } from 'vitest';
import { checkMigrations, migrate, openMigrated, SYNC_COLUMNS, type Migration } from '../src/index.js';
import { openNodeMemoryDb } from '../src/node.js';
import { FIXTURE, openFixture } from './helpers.js';

const version = async (db: Awaited<ReturnType<typeof openFixture>>) =>
  (await db.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;

describe('migrate', () => {
  it('migrates a fresh db to the latest version and is idempotent', async () => {
    const db = await openFixture();
    expect(await version(db)).toBe(2);
    expect(await migrate(db, FIXTURE)).toBe(2);
    const cols = (await db.all<{ name: string }>('PRAGMA table_info(item)')).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['id', 'name', 'updated_at', 'deleted', 'note']));
  });

  it('applies only the pending migrations to a db that is already partway', async () => {
    const db = await openNodeMemoryDb();
    expect(await migrate(db, FIXTURE.slice(0, 1))).toBe(1);
    expect(await migrate(db, FIXTURE)).toBe(2);
  });

  it('a failed migration rolls back completely and keeps the old version', async () => {
    const db = await openNodeMemoryDb();
    await migrate(db, FIXTURE.slice(0, 1));
    const bad: Migration[] = [
      ...FIXTURE.slice(0, 1),
      { version: 2, name: 'bad', sql: `ALTER TABLE item ADD COLUMN half TEXT; THIS IS NOT SQL;` },
    ];
    await expect(migrate(db, bad)).rejects.toThrow();
    expect(await version(db)).toBe(1);
    const cols = (await db.all<{ name: string }>('PRAGMA table_info(item)')).map((c) => c.name);
    expect(cols).not.toContain('half');
  });

  it('openMigrated closes the database when a migration fails', async () => {
    let closed = false;
    const open = async () => {
      const db = await openNodeMemoryDb();
      const close = db.close;
      db.close = async () => {
        closed = true;
        return close();
      };
      return db;
    };
    await expect(openMigrated(open, [{ version: 1, name: 'bad', sql: 'NOT SQL' }])).rejects.toThrow();
    expect(closed).toBe(true);
  });
});

describe('checkMigrations', () => {
  it('accepts 1..n and the empty list', () => {
    expect(() => checkMigrations(FIXTURE)).not.toThrow();
    expect(() => checkMigrations([])).not.toThrow();
  });
  it('rejects gaps, repeats, wrong start and misordering', () => {
    expect(() => checkMigrations([{ version: 2, name: 'x', sql: '' }])).toThrow(/contiguous/);
    expect(() => checkMigrations([FIXTURE[0], FIXTURE[0]])).toThrow(/contiguous/);
    expect(() => checkMigrations([FIXTURE[1], FIXTURE[0]])).toThrow(/contiguous/);
  });
  it('migrate and openMigrated refuse a broken list before touching the database', async () => {
    const db = await openNodeMemoryDb();
    await expect(migrate(db, [{ version: 3, name: 'x', sql: 'CREATE TABLE x (id TEXT)' }])).rejects.toThrow(/contiguous/);
    expect(await db.all("SELECT name FROM sqlite_master WHERE name='x'")).toHaveLength(0);
  });
});

describe('SYNC_COLUMNS', () => {
  it('names updated_at and deleted', () => {
    expect(SYNC_COLUMNS).toMatch(/updated_at INTEGER NOT NULL/);
    expect(SYNC_COLUMNS).toMatch(/deleted INTEGER NOT NULL DEFAULT 0/);
  });
});
