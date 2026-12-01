// SPDX-License-Identifier: Apache-2.0

/**
 * The slab under a scrolling Screen folds to one line once the content moves, and opens again back at the top.
 * Pure and worklet-safe: Screen calls it from its scroll handler on the UI thread.
 */

/** Fold once the content has moved this far (dp). */
export const SLAB_FOLD_AT = 24;
/** Open again at or above this offset (dp). The gap to SLAB_FOLD_AT keeps a slow scroll from flickering. */
export const SLAB_OPEN_AT = 8;
/** Height of the folded slab's content row (dp), without the bottom padding. */
export const SLAB_FOLDED_ROW = 44;

/**
 * Next fold state: 1 folded, 0 open.
 * `y` is the scroll offset; `room` how far the content can scroll with the slab open; `saves` how much height folding
 * gives back. A screen whose content would stop scrolling once the slab folds stays open, so it can't bounce between
 * the two.
 */
export function slabFoldNext(current: 0 | 1, y: number, room: number, saves: number): 0 | 1 {
  'worklet';
  if (y <= SLAB_OPEN_AT) return 0;
  if (current === 0 && y > SLAB_FOLD_AT && room > saves + SLAB_FOLD_AT) return 1;
  return current;
}
