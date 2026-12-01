import { describe, expect, it } from 'vitest';
import { SLAB_FOLD_AT, SLAB_OPEN_AT, slabFoldNext } from '../src/logic/index.js';

describe('slab fold on scroll', () => {
  const room = 900; // a long Today
  const saves = 60;

  it('stays open at the top and folds once the content moves', () => {
    expect(slabFoldNext(0, 0, room, saves)).toBe(0);
    expect(slabFoldNext(0, SLAB_FOLD_AT, room, saves)).toBe(0);
    expect(slabFoldNext(0, SLAB_FOLD_AT + 1, room, saves)).toBe(1);
  });

  it('stays folded while scrolled, opens again back at the top', () => {
    expect(slabFoldNext(1, 400, room, saves)).toBe(1);
    expect(slabFoldNext(1, SLAB_FOLD_AT - 1, room, saves)).toBe(1);
    expect(slabFoldNext(1, SLAB_OPEN_AT, room, saves)).toBe(0);
    expect(slabFoldNext(1, -30, room, saves)).toBe(0); // overscroll at the top
  });

  it('never folds when folding would end the scrolling (no bounce)', () => {
    expect(slabFoldNext(0, 40, 70, saves)).toBe(0);
    expect(slabFoldNext(0, 40, saves + SLAB_FOLD_AT + 1, saves)).toBe(1);
  });
});
