import { readdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '..', 'src');

/** Everything the kit may import. All of it runs on Expo web; nothing here is native-only. */
const ALLOWED = new Set([
  'react',
  'react-native',
  'react-native-svg',
  'react-native-reanimated',
  'react-native-safe-area-context',
  'expo-font',
  'expo-haptics',
  'expo-status-bar',
  '@goose/tokens',
]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : ['.ts', '.tsx'].includes(extname(d.name)) ? [join(dir, d.name)] : [],
  );
}

function specifiers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) out.push(m[1]);
  for (const m of text.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]);
  return out;
}
const pkgOf = (s: string) => (s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0]);

describe('web-neutral imports', () => {
  const all = files(src);
  it('finds the sources', () => expect(all.length).toBeGreaterThan(20));

  it('imports only the allowlist (plus relative paths)', () => {
    for (const f of all) {
      for (const s of specifiers(readFileSync(f, 'utf8'))) {
        if (s.startsWith('.')) continue;
        expect(ALLOWED.has(pkgOf(s)), `${f.slice(src.length + 1)} imports ${s}`).toBe(true);
      }
    }
  });

  it('every relative import ends in .js (or loads a font file)', () => {
    for (const f of all) {
      for (const s of specifiers(readFileSync(f, 'utf8'))) {
        if (!s.startsWith('.')) continue;
        expect(/\.(js|ttf)$/.test(s), `${f.slice(src.length + 1)} imports ${s}`).toBe(true);
      }
    }
  });

  it('the ./logic entry imports nothing but @goose/tokens', () => {
    for (const f of files(join(src, 'logic'))) {
      for (const s of specifiers(readFileSync(f, 'utf8'))) {
        if (s.startsWith('.')) continue;
        expect(s, f).toBe('@goose/tokens');
      }
    }
  });

  it('the logic folder never imports a component or native module through a relative path', () => {
    for (const f of files(join(src, 'logic'))) {
      for (const s of specifiers(readFileSync(f, 'utf8'))) expect(s.startsWith('..'), `${f} imports ${s}`).toBe(false);
    }
  });
});

describe('every component is in the public index', () => {
  const index = readFileSync(join(src, 'index.ts'), 'utf8');
  it('exports each source module', () => {
    const modules = readdirSync(src).filter((n) => /\.tsx?$/.test(n) && n !== 'index.ts').map((n) => n.replace(/\.tsx?$/, ''));
    // useApp and resolveApp helpers live in app.tsx; AppProvider is exported from it.
    for (const m of modules) expect(index, `${m} is not exported from index.ts`).toContain(`'./${m}.js'`);
  });
  it('has no default app and no Repr-only part left in the kit', () => {
    for (const f of files(src)) {
      const t = readFileSync(f, 'utf8');
      expect(t, f).not.toMatch(/app\s*=\s*'repr'/);
      expect(t, f).not.toMatch(/SetRow|RestClock|BlockHeader|formatResult|slabLabel/);
    }
  });
});
