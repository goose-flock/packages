import { openMigrated, SYNC_COLUMNS, type Migration } from '../src/index.js';
import { openNodeMemoryDb } from '../src/node.js';

/** A tiny two-version schema in the shape every app uses. */
export const FIXTURE: Migration[] = [
  { version: 1, name: 'initial', sql: `CREATE TABLE item (id TEXT PRIMARY KEY, name TEXT NOT NULL, ${SYNC_COLUMNS});` },
  { version: 2, name: 'note', sql: `ALTER TABLE item ADD COLUMN note TEXT;` },
];

export const openFixture = () => openMigrated(openNodeMemoryDb, FIXTURE);
