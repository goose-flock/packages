import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fontFamily } from '@goose/tokens';

const dir = join(import.meta.dirname, '..', 'assets', 'fonts');
const src = readFileSync(join(import.meta.dirname, '..', 'src', 'fonts.ts'), 'utf8');

describe('fonts', () => {
  it('ships one ttf per family name in the tokens, and loads each', () => {
    for (const [key, family] of Object.entries(fontFamily)) {
      expect(existsSync(join(dir, `${family}.ttf`)), `${family}.ttf`).toBe(true);
      expect(src, `fonts.ts loads fontFamily.${key}`).toContain(`fontFamily.${key}]`);
    }
  });
  it('ships nothing the tokens do not name', () => {
    const names = new Set<string>(Object.values(fontFamily));
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ttf'))) expect(names.has(f.replace(/\.ttf$/, ''))).toBe(true);
  });
});
