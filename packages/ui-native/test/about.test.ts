import { describe, expect, it } from 'vitest';
import { flockApps } from '@goose/tokens';
import { ABOUT_LINKS, aboutHeading, otherApps } from '../src/logic/index.js';

describe('FlockAbout logic', () => {
  it('otherApps is every app except the current one, in flock order', () => {
    for (const a of flockApps) {
      const rest = otherApps(a.id);
      expect(rest).toHaveLength(5);
      expect(rest.map((r) => r.id)).not.toContain(a.id);
      expect(rest.map((r) => r.id)).toEqual(flockApps.filter((x) => x.id !== a.id).map((x) => x.id));
    }
  });
  it('links point at the published pages', () => {
    expect(ABOUT_LINKS.map((l) => [l.label, l.url])).toEqual([
      ['Privacy', 'https://gooseapps.eu/privacy'],
      ['Delete your data or account', 'https://gooseapps.eu/nest/settings/data'],
      ['Terms', 'https://gooseapps.eu/terms'],
      ['Imprint', 'https://gooseapps.eu/imprint'],
    ]);
  });
  it('heading is the capitalised name and version', () => {
    expect(aboutHeading('runr', '2.0.0')).toBe('Runr 2.0.0');
  });
});
