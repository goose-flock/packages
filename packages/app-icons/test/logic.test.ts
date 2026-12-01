import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ICON, PICKER_NOTE, createIconApi, pickerTiles, selectionFor, tileAccessibilityLabel } from '../src/logic.js';

const sets = [
  { id: 'clay', label: 'Clay' },
  { id: 'cutout', label: 'Cutout' },
  { id: 'monogram', label: 'Monogram' },
];

describe('createIconApi', () => {
  it('the stub (no native module) reports cutout and does nothing', async () => {
    const api = createIconApi(null);
    expect(api.supported).toBe(false);
    expect(api.getIcon()).toBe('cutout');
    await expect(api.setIcon('monogram')).resolves.toBeUndefined();
    expect(api.getIcon()).toBe('cutout');
  });
  it('passes through to the native module', async () => {
    const native = { getIcon: vi.fn(() => 'cutout'), setIcon: vi.fn(async () => undefined) };
    const api = createIconApi(native);
    expect(api.supported).toBe(true);
    expect(api.getIcon()).toBe('cutout');
    await api.setIcon('monogram');
    expect(native.setIcon).toHaveBeenCalledWith('monogram');
  });
  it('the default is cutout, as in the apps\' app.json', () => expect(DEFAULT_ICON).toBe('cutout'));
  it('an empty answer from native (no aliases) reads as the default', () => {
    expect(createIconApi({ getIcon: () => '', setIcon: async () => undefined }).getIcon()).toBe(DEFAULT_ICON);
  });
  it('a failing native setIcon rejects', async () => {
    const api = createIconApi({ getIcon: () => 'clay', setIcon: async () => { throw new Error('ERR_UNKNOWN_ICON'); } });
    await expect(api.setIcon('x')).rejects.toThrow('ERR_UNKNOWN_ICON');
  });
});

describe('pickerTiles', () => {
  it('marks the current set and keeps the order', () => {
    expect(pickerTiles(sets, 'cutout').map((t) => [t.set.id, t.selected])).toEqual([['clay', false], ['cutout', true], ['monogram', false]]);
  });
  it('marks exactly one tile, the first, for an unknown id', () => {
    const t = pickerTiles(sets, 'gone');
    expect(t.filter((x) => x.selected).map((x) => x.set.id)).toEqual(['clay']);
  });
  it('keeps extra fields of the sets', () => {
    expect(pickerTiles([{ id: 'a', label: 'A', preview: 1 }], 'a')[0].set.preview).toBe(1);
  });
});

describe('selectionFor', () => {
  it('a tap on another set switches to it', () => expect(selectionFor(sets, 'clay', 'cutout')).toBe('cutout'));
  it('a tap on the current set does nothing', () => expect(selectionFor(sets, 'cutout', 'cutout')).toBeNull());
  it('an unknown id does nothing', () => expect(selectionFor(sets, 'clay', 'nope')).toBeNull());
  it('with an unknown current, the first set counts as current', () => {
    expect(selectionFor(sets, 'gone', 'clay')).toBeNull();
    expect(selectionFor(sets, 'gone', 'monogram')).toBe('monogram');
  });
});

describe('copy', () => {
  it('the note says the icon can take a moment and some launchers move the shortcut', () => {
    expect(PICKER_NOTE).toMatch(/take a moment/);
    expect(PICKER_NOTE).toMatch(/move the shortcut/);
  });
  it('accessibility labels say which one is current', () => {
    expect(tileAccessibilityLabel('Clay', true)).toBe('Clay, current icon');
    expect(tileAccessibilityLabel('Clay', false)).toBe('Clay icon');
  });
});
