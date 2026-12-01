import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as tokens from '../src/index.js';
import { buildTokensJson } from '../scripts/tokens-json.mjs';

const { accentText, accentTextFor, accents, darkPalette, lightPalette, resolveTheme, slab, slabColors } = tokens;

describe('theme and slab tokens', () => {
  it('black screens ignore the phone theme', () => {
    expect(resolveTheme('black', 'light')).toBe('dark');
    expect(resolveTheme('theme', 'light')).toBe('light');
    expect(resolveTheme('theme', 'dark')).toBe('dark');
    expect(resolveTheme('theme', null)).toBe('dark');
  });
  it('defaults the slab to inverted ink and switches in one place', () => {
    expect(slab).toBe('ink');
    expect(slabColors('ink', darkPalette, 'repr')).toMatchObject({ bg: '#ffffff', fg: '#000000' });
    expect(slabColors('ink', lightPalette, 'repr').bg).toBe('#0a0a0a');
    expect(slabColors('accent', darkPalette, 'repr')).toMatchObject({ bg: accents.repr, fg: '#000000' });
    expect(slabColors('accent', darkPalette, 'recpy').fg).toBe('#ffffff');
  });
  it('darkens the accent for text on paper only', () => {
    expect(accentText(accents.repr, 'dark')).toBe(accents.repr);
    expect(accentText('#ff5900', 'light')).toBe('#943400');
  });
  it('true black ground and paper', () => {
    expect(darkPalette.ground).toBe('#000000');
    expect(lightPalette.ground).toBe('#f6f5f2');
  });
});

describe('runr Air', () => {
  it('is #65cdf3 on black and #006e8e on paper', () => {
    expect(accents.runr).toBe('#65cdf3');
    expect(accentTextFor('runr', 'dark')).toBe('#65cdf3');
    expect(accentTextFor('runr', 'light')).toBe('#006e8e');
    expect(tokens.accentOnPaper.runr).toBe('#006e8e');
  });
});

describe('accentTextFor', () => {
  it('equals the old 58% formula for every app without an override', () => {
    for (const app of Object.keys(accents) as (keyof typeof accents)[]) {
      if (tokens.accentOnPaper[app]) continue;
      expect(accentTextFor(app, 'dark')).toBe(accents[app]);
      expect(accentTextFor(app, 'light')).toBe(accentText(accents[app], 'light'));
    }
  });
  it("keeps Repr's value", () => {
    expect(accentTextFor('repr', 'light')).toBe(accentText('#edc831', 'light'));
    expect(accentTextFor('repr', 'light')).toBe('#89741c');
  });
});

describe('tokens.json', () => {
  const json = buildTokensJson(tokens);
  it('is plain JSON that matches the TypeScript values', () => {
    const round = JSON.parse(JSON.stringify(json));
    expect(round).toEqual(json);
    expect(round.accents).toEqual(tokens.accents);
    expect(round.accents.runr).toBe('#65cdf3');
    expect(round.accentOnPaper).toEqual({ runr: '#006e8e' });
    expect(round.palettes.dark.ground).toBe('#000000');
    expect(round.palettes.light.ground).toBe(tokens.paper);
    expect(round.fitSteps).toEqual([104, 88, 72]);
    expect(round.curve).toEqual([0.2, 0, 0, 1]);
    expect(round.undoMs).toBe(tokens.undoMs);
    expect(round.fontFamily).toEqual(tokens.fontFamily);
    expect(Object.values(round).some((v) => typeof v === 'function')).toBe(false);
  });
  const built = join(import.meta.dirname, '..', 'dist', 'tokens.json');
  it.skipIf(!existsSync(built))('the built dist/tokens.json is the same document', () => {
    expect(JSON.parse(readFileSync(built, 'utf8'))).toEqual(JSON.parse(JSON.stringify(json)));
  });
});

describe('0.1.1 additions', () => {
  it('has a sheet surface one step above raise, on both themes', () => {
    expect(darkPalette.sheet).toBe('#151515');
    expect(lightPalette.sheet).toBe('#e1e1dd');
    expect(darkPalette.sheet).not.toBe(darkPalette.raise);
    expect(lightPalette.sheet).not.toBe(lightPalette.raise);
  });
  it('has the Regular condensed numeral cut', () => {
    expect(tokens.fontFamily.numRegular).toBe('Archivo_ExtraCondensed-Regular');
  });
  it('the sheet colour is in tokens.json', () => {
    expect(buildTokensJson(tokens).palettes.dark.sheet).toBe('#151515');
    expect(buildTokensJson(tokens).fontFamily.numRegular).toBe('Archivo_ExtraCondensed-Regular');
  });
});

describe('flockApps', () => {
  it('lists the six apps in display order with capitalised names and lowercase ids', async () => {
    const { flockApps, appName } = await import('../src/index.js');
    expect(flockApps.map((a) => a.name)).toEqual(['Repr', 'Runr', 'Nibbl', 'Recpy', 'Pantri', 'Goosie']);
    for (const a of flockApps) {
      expect(a.id).toBe(a.name.toLowerCase());
      expect(a.url).toBe(`https://${a.id}.gooseapps.eu`);
      expect(a.job.endsWith('.')).toBe(true);
      expect(appName(a.id)).toBe(a.name);
    }
    expect(appName('runr')).toBe('Runr');
  });
  it('has an accent for every flock app', async () => {
    const { flockApps, accents } = await import('../src/index.js');
    for (const a of flockApps) expect(accents[a.id]).toBeTruthy();
  });
});
