// SPDX-License-Identifier: Apache-2.0

/** Small pure helpers behind the kit's labels and states. No business logic, no react-native. */

/** planned = hollow, now = ringed, done = filled, missing = dashed outline (planned, but not there: "Not here"). */
export type EggState = 'planned' | 'now' | 'done' | 'missing';

/** hollow = planned, ringed = now, filled in the app accent = done. Done wins over now. */
export function eggState(s: { done: boolean; current?: boolean }): EggState {
  if (s.done) return 'done';
  return s.current ? 'now' : 'planned';
}

/** 100 -> "100", 102.5 -> "102.5", 100.00 -> "100", 2.4999 -> "2.5". */
export function formatNumber(n: number): string {
  return String(Number(n.toFixed(2)));
}

/** Screen-reader text for the slab: the verb and its result, e.g. "Log set 3 · 100 × 5". */
export function slabAccessibilityLabel(label: string, result: string): string {
  return `${label} · ${result}`;
}

/** 84 -> "1:24", 5 -> "0:05", 3725 -> "1:02:05". Negative counts as 0. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = String(sec).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

/** Drain line fill, 1 at the start of the rest and 0 at 0:00. */
export function drainFraction(remaining: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, remaining / total));
}

/** "100 KG × 5" as one string, for labels and screen readers. */
export function figureText(p: { value: string; unit?: string; times?: string; timesUnit?: string }): string {
  const a = p.unit ? `${p.value} ${p.unit}` : p.value;
  if (p.times === undefined) return a;
  return `${a} × ${p.timesUnit ? `${p.times} ${p.timesUnit}` : p.times}`;
}

/** One step of a stepper: `value` moved by `dir` (+1 or -1) times `step`, kept inside [min, max]. Float-safe for 0.5 steps. */
export function stepValue(value: number, dir: 1 | -1, step = 1, min = -Infinity, max = Infinity): number {
  const next = Math.round((value + dir * step) * 1e6) / 1e6;
  return Math.min(max, Math.max(min, next));
}

/** A stepper end is disabled when moving that way would not change the value. */
export function stepDisabled(value: number, dir: 1 | -1, step = 1, min = -Infinity, max = Infinity): boolean {
  return stepValue(value, dir, step, min, max) === value;
}

/** Fill of a hold-to-confirm control: 0 at the press, 1 once `holdMs` have passed. */
export function holdFraction(elapsedMs: number, holdMs: number): number {
  if (holdMs <= 0) return 1;
  return Math.min(1, Math.max(0, elapsedMs / holdMs));
}
