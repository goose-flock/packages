// SPDX-License-Identifier: Apache-2.0

import { fitSteps, unitSize, timesSize } from '@goose/tokens';
import { condensedAdvance, expandedAdvance, expandedFallback, type CondensedWeight } from './metrics.js';

/** What a Figure shows: `100 KG × 5`, `BW × 8`, `1:24`, `102.5 KG × 5 REPS`. */
export interface FigureParts {
  value: string;
  unit?: string;
  /** Second figure after the ×. */
  times?: string;
  timesUnit?: string;
  /** The first number is not known yet: drawn as a faint 0 with an ink underline (an empty field). */
  empty?: boolean;
  /** Same for the second number. */
  timesEmpty?: boolean;
}

const UNIT_TRACKING_EM = 0.06;
/** Space between a figure and its unit, in unit-size ems: 3 px at the 12 px unit, the mockups' `.u{margin-left:3px}` (Recpy), 3.3 px at 15, 4 px at 18. Was 0.28. */
export const UNIT_GAP_EM = 0.22;
const TIMES_GAP_EM = 0.14;

function condensedWidth(text: string, size: number, weight: CondensedWeight, trackingEm: number): number {
  const adv = condensedAdvance[weight];
  let em = 0;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') em += adv.digit;
    else if (ch in adv) em += adv[ch as keyof typeof adv] as number;
    else em += adv.letter;
  }
  return (em + trackingEm * [...text].length) * size;
}

function unitWidth(unit: string, figureSize: number, unitPx: number): number {
  let em = 0;
  for (const ch of unit.toUpperCase()) em += (expandedAdvance[ch] ?? expandedFallback) + UNIT_TRACKING_EM;
  return em * unitPx + UNIT_GAP_EM * unitPx;
}


/** Estimated width in px of a figure at `size` (before the system font scale). */
export function figureWidth(
  parts: FigureParts,
  size: number,
  weight: CondensedWeight = 'semibold',
  trackingEm = -0.02,
): number {
  const u = unitSize(size);
  let w = condensedWidth(parts.value, size, weight, trackingEm);
  if (parts.unit) w += unitWidth(parts.unit, size, u);
  if (parts.times !== undefined) {
    const t = timesSize(size);
    w += condensedWidth('×', t, 'light', 0) + 2 * TIMES_GAP_EM * t;
    w += condensedWidth(parts.times, size, weight, trackingEm);
    if (parts.timesUnit) w += unitWidth(parts.timesUnit, size, u);
  }
  return w;
}

/**
 * The fit rule: the current-set figure is 104, drops to 88, then 72 when the value is long or the
 * system font scale is large (Android's largest is 1.3 in our test matrix). The scale multiplies
 * the width because React Native scales text itself.
 * Returns the first step that fits, or the smallest step (72) when none does.
 */
export function fitFigureSize(
  parts: FigureParts,
  availableWidth: number,
  fontScale = 1,
  weight: CondensedWeight = 'semibold',
  steps: readonly number[] = fitSteps,
): number {
  for (const s of steps) {
    if (figureWidth(parts, s, weight) * fontScale <= availableWidth) return s;
  }
  return steps[steps.length - 1];
}
