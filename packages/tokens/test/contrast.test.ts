import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOK_KEY, darkPalette, lightPalette, parseLook, resolveLook, type Palette } from '../src/index.js';

type Rgb = [number, number, number];

function hex(c: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
}
function rgba(c: string): { rgb: Rgb; a: number } {
  const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(c);
  if (!m) throw new Error(`not rgba: ${c}`);
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: Number(m[4]) };
}
function luminance([r, g, b]: Rgb): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** WCAG contrast of a translucent ink over an opaque ground. */
function contrast(ink: string, ground: string): number {
  const { rgb, a } = rgba(ink);
  const g = hex(ground);
  const over = rgb.map((v, i) => v * a + g[i]! * (1 - a)) as Rgb;
  const [hi, lo] = [luminance(over), luminance(g)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const grounds = (p: Palette) => [p.ground, p.raise, p.sheet];

describe('text contrast', () => {
  for (const p of [darkPalette, lightPalette]) {
    it(`${p.name}: ink, ink2 and ink3 are at least 4.5:1 on ground, raise and sheet`, () => {
      for (const g of grounds(p)) {
        for (const t of ['ink', 'ink2', 'ink3'] as const) expect(contrast(p[t], g), `${p.name} ${t} on ${g}`).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${p.name}: muted text still reads as secondary`, () => {
      for (const g of grounds(p)) {
        expect(contrast(p.ink, g)).toBeGreaterThan(contrast(p.ink2, g));
        expect(contrast(p.ink2, g)).toBeGreaterThan(contrast(p.ink3, g) + 0.5);
      }
    });
  }
  it('true black and paper and off-white are covered', () => {
    expect(contrast(darkPalette.ink3, '#000000')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(lightPalette.ink3, '#f6f5f2')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(lightPalette.ink3, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Look setting', () => {
  it('defaults to black and stores under flock.look', () => {
    expect(LOOK_KEY).toBe('flock.look');
    expect(DEFAULT_LOOK).toBe('black');
    expect(parseLook(undefined)).toBe('black');
    expect(parseLook(null)).toBe('black');
    expect(parseLook('nonsense')).toBe('black');
    expect(parseLook('paper')).toBe('paper');
    expect(parseLook('phone')).toBe('phone');
  });
  it('resolves to a palette', () => {
    expect(resolveLook('black', 'light')).toBe('dark');
    expect(resolveLook('paper', 'dark')).toBe('light');
    expect(resolveLook('phone', 'light')).toBe('light');
    expect(resolveLook('phone', 'dark')).toBe('dark');
    expect(resolveLook('phone', null)).toBe('dark');
  });
});
