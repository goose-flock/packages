import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAX_EVENT_BYTES } from '@goose/flock-events';
import { PUBLIC_DEBUG_CERT_SHA256 } from '../src/inbox.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const KT = 'android/src/main/java/eu/gooseapps/flocklink';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('constants that two files must agree on', () => {
  it('FlockLinkStore.kt MAX_EVENT_BYTES equals the one limit of @goose/flock-events', () => {
    const m = /const val MAX_EVENT_BYTES = (\d+) \* (\d+)/.exec(read(`${KT}/FlockLinkStore.kt`));
    expect(m, 'MAX_EVENT_BYTES not found in FlockLinkStore.kt').not.toBeNull();
    expect(Number(m![1]) * Number(m![2])).toBe(MAX_EVENT_BYTES);
    expect(MAX_EVENT_BYTES).toBe(64 * 1024);
  });

  it('the TS PUBLIC_DEBUG_CERT_SHA256 equals the plugin\'s', () => {
    const plugin = require('../plugin/index.js');
    expect(PUBLIC_DEBUG_CERT_SHA256).toBe(plugin.constants.PUBLIC_DEBUG_CERT_SHA256);
  });
});

describe('takeInbox is gone', () => {
  it('is not in src/ or android/', () => {
    for (const f of [...walk(join(root, 'src')), ...walk(join(root, 'android'))]) expect(readFileSync(f, 'utf8'), f).not.toMatch(/takeInbox/);
  });
  it('the module exposes peekInbox and ack, and the store has no take', () => {
    const mod = read(`${KT}/FlockLinkModule.kt`);
    expect(mod).toMatch(/Function\("peekInbox"\)/);
    expect(mod).toMatch(/Function\("ack"\)/);
    expect(read(`${KT}/FlockLinkStore.kt`)).not.toMatch(/fun take\(/);
  });
});

describe('the inbox subpath', () => {
  it('is exported, and imports nothing from React Native or Expo (plain Node can load it)', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.exports['./inbox']).toEqual({ types: './dist/inbox.d.ts', default: './dist/inbox.js' });
    // the version is read from package.json, never a literal here: the newest CHANGELOG entry must be this version
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(/^## (\S+)/m.exec(read('CHANGELOG.md'))?.[1]).toBe(pkg.version);
    const src = read('src/inbox.ts');
    expect(src).not.toMatch(/from ['"](react-native|expo)/);
    // the only import is the type-only one from ./index.js
    const imports = [...src.matchAll(/^import .*$/gm)].map((m) => m[0]);
    expect(imports).toEqual(["import type { InboxEntry } from './index.js';"]);
  });
  it('the Kotlin store writes through one writeAll that syncs before the rename', () => {
    const kt = read(`${KT}/FlockLinkStore.kt`);
    expect(kt.match(/renameTo\(/g)).toHaveLength(1);
    expect(kt).toMatch(/fd\.sync\(\)/);
    expect(kt).toMatch(/legacy-/);
  });
});
