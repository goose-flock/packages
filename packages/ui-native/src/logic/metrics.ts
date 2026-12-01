// SPDX-License-Identifier: Apache-2.0

/**
 * Advance widths (em) measured from the generated Archivo cuts, so the fit rule can decide a size
 * without laying out text. Digits take the widest tabular digit of the cut.
 */

export const condensedAdvance = {
  regular: { digit: 0.403, '.': 0.19, ',': 0.19, ':': 0.22, '+': 0.467, '-': 0.24, '/': 0.256, ' ': 0.13, '×': 0.467, letter: 0.63 },
  light: { digit: 0.398, '.': 0.186, ',': 0.186, ':': 0.219, '+': 0.458, '-': 0.24, '/': 0.253, ' ': 0.132, '×': 0.458, letter: 0.62 },
  medium: { digit: 0.408, '.': 0.195, ',': 0.195, ':': 0.22, '+': 0.476, '-': 0.24, '/': 0.259, ' ': 0.127, '×': 0.476, letter: 0.64 },
  semibold: { digit: 0.414, '.': 0.2, ',': 0.2, ':': 0.22, '+': 0.486, '-': 0.24, '/': 0.263, ' ': 0.125, '×': 0.486, letter: 0.662 },
  bold: { digit: 0.419, '.': 0.205, ',': 0.205, ':': 0.22, '+': 0.495, '-': 0.24, '/': 0.266, ' ': 0.122, '×': 0.495, letter: 0.684 },
} as const;

export type CondensedWeight = keyof typeof condensedAdvance;

/** ExtraExpanded Medium, caps (SemiBold runs within 1% of it). */
export const expandedAdvance: Record<string, number> = {
  A: 0.897, B: 0.887, C: 0.948, D: 0.935, E: 0.868, F: 0.785, G: 1.014, H: 0.955, I: 0.334, J: 0.683,
  K: 0.887, L: 0.698, M: 1.096, N: 0.955, O: 1.021, P: 0.849, Q: 1.021, R: 0.911, S: 0.848, T: 0.799,
  U: 0.933, V: 0.847, W: 1.173, X: 0.908, Y: 0.842, Z: 0.824, ' ': 0.327, '/': 0.305, '.': 0.295,
  ':': 0.295, '+': 0.713, '-': 0.416,
};
export const expandedFallback = 0.95;
