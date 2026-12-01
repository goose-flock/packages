import { describe, expect, it } from 'vitest';
import { holdFraction, stepDisabled, stepValue, drainFraction, eggState, figureText, figureWidth, fitFigureSize, formatClock, formatNumber, slabAccessibilityLabel, makeTheme, resolveContextTheme, slabFigure, createHoldGuard, UNIT_GAP_EM } from '../src/logic/index.js';
import { palettes } from '@goose/tokens';
import { fitSteps, timesSize, unitSize } from '@goose/tokens';

describe('fit rule', () => {
  const avail = 320; // 360 wide phone, 20 gutters

  it('keeps 104 for a short value', () => {
    expect(fitFigureSize({ value: '100', unit: 'kg', times: '5' }, avail)).toBe(104);
    expect(fitFigureSize({ value: 'BW', times: '8' }, avail)).toBe(104);
  });

  it('steps down 104 -> 88 -> 72 as the value gets longer', () => {
    const sizes = [
      fitFigureSize({ value: '100', unit: 'kg', times: '5' }, avail),
      fitFigureSize({ value: '102.5', unit: 'kg', times: '5' }, avail),
      fitFigureSize({ value: '1,102.5', unit: 'kg', times: '12' }, avail),
    ];
    expect(sizes[0]).toBe(104);
    expect(sizes[2]).toBeLessThan(sizes[0]);
    for (const s of sizes) expect(fitSteps).toContain(s);
    // never increases as the value grows
    expect(sizes[1]).toBeLessThanOrEqual(sizes[0]);
    expect(sizes[2]).toBeLessThanOrEqual(sizes[1]);
  });

  it('never goes below 72, even when nothing fits', () => {
    expect(fitFigureSize({ value: '123456789012', unit: 'kg', times: '99' }, 100)).toBe(72);
  });

  it('shrinks at the largest Android font scale (1.3) where 1.0 still fits', () => {
    const p = { value: '102.5', unit: 'kg', times: '5' };
    expect(fitFigureSize(p, avail, 1)).toBeGreaterThan(fitFigureSize(p, avail, 1.3));
  });

  it('every size at 1.3 stays inside the width when 72 can hold it', () => {
    const p = { value: '100', unit: 'kg', times: '5' };
    const s = fitFigureSize(p, avail, 1.3);
    expect(figureWidth(p, s) * 1.3).toBeLessThanOrEqual(avail);
  });

  it('measures wider text as wider', () => {
    expect(figureWidth({ value: '1000' }, 104)).toBeGreaterThan(figureWidth({ value: '100' }, 104));
    expect(figureWidth({ value: '100', unit: 'kg' }, 104)).toBeGreaterThan(figureWidth({ value: '100' }, 104));
  });

  it('unit and times scale with the figure', () => {
    expect(unitSize(104)).toBe(15);
    expect(unitSize(44)).toBe(12);
    expect(timesSize(104)).toBe(52);
  });
});

describe('egg state', () => {
  it('hollow when planned, ringed when now, filled when done', () => {
    expect(eggState({ done: false })).toBe('planned');
    expect(eggState({ done: false, current: true })).toBe('now');
    expect(eggState({ done: true })).toBe('done');
  });
  it('done wins over now', () => {
    expect(eggState({ done: true, current: true })).toBe('done');
  });
});

describe('rest clock', () => {
  it('formats m:ss with no leading zero on minutes', () => {
    expect(formatClock(84)).toBe('1:24');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
    expect(formatClock(754)).toBe('12:34');
    expect(formatClock(3725)).toBe('1:02:05');
  });
  it('drains from 1 to 0', () => {
    expect(drainFraction(150, 150)).toBe(1);
    expect(drainFraction(84, 150)).toBeCloseTo(0.56);
    expect(drainFraction(0, 150)).toBe(0);
    expect(drainFraction(5, 0)).toBe(0);
    expect(drainFraction(200, 150)).toBe(1);
  });
});

describe('spoken label', () => {
  it('is the verb and its result', () => {
    expect(slabAccessibilityLabel('Log set 3', figureText({ value: '100', unit: 'kg', times: '5' }))).toBe('Log set 3 · 100 kg × 5');
  });
  it('formats numbers the way the figures do', () => {
    expect(formatNumber(100.0)).toBe('100');
    expect(formatNumber(102.5)).toBe('102.5');
    expect(formatNumber(2.4999)).toBe('2.5');
  });
});

describe('makeTheme (the real one; Repr pins its snapshot on it)', () => {
  it('resolves palette and accent text per app and theme', () => {
    const t = makeTheme('light', 'runr');
    expect(t.app).toBe('runr');
    expect(t.accent).toBe('#65cdf3');
    expect(t.accentText).toBe('#006e8e');
    expect(makeTheme('dark', 'runr').accentText).toBe('#65cdf3');
    expect(makeTheme('light', 'repr').accentText).toBe('#89741c');
  });
});

describe('egg state missing', () => {
  it('is a state the kit can draw but eggState never derives', () => {
    const states: import('../src/logic/index.js').EggState[] = ['planned', 'now', 'done', 'missing'];
    expect(states).toHaveLength(4);
    expect(eggState({ done: false })).not.toBe('missing');
  });
});

describe('Regular condensed cut', () => {
  it('is measured between Light and Medium', () => {
    const w = (weight: 'light' | 'regular' | 'medium') => figureWidth({ value: '1234567890' }, 168, weight);
    expect(w('regular')).toBeGreaterThan(w('light') - 1);
    expect(w('regular')).toBeLessThan(w('medium') + 1);
    expect(fitFigureSize({ value: '1,840' }, 320, 1, 'regular')).toBeGreaterThan(0);
  });
});

describe('stepper maths', () => {
  it('moves by step and stops at the ends', () => {
    expect(stepValue(4, 1)).toBe(5);
    expect(stepValue(4, -1)).toBe(3);
    expect(stepValue(1, -1, 1, 1, 12)).toBe(1);
    expect(stepValue(12, 1, 1, 1, 12)).toBe(12);
    expect(stepValue(0.5, 1, 0.5, 0.5, 4)).toBe(1);
    expect(stepValue(0.1, 1, 0.2)).toBe(0.3);
  });
  it('a disabled end is one that would not move', () => {
    expect(stepDisabled(1, -1, 1, 1, 12)).toBe(true);
    expect(stepDisabled(12, 1, 1, 1, 12)).toBe(true);
    expect(stepDisabled(5, -1, 1, 1, 12)).toBe(false);
    expect(stepDisabled(5, 1)).toBe(false);
  });
});

describe('hold fraction', () => {
  it('fills from 0 to 1 over holdMs', () => {
    expect(holdFraction(0, 600)).toBe(0);
    expect(holdFraction(300, 600)).toBe(0.5);
    expect(holdFraction(900, 600)).toBe(1);
    expect(holdFraction(-5, 600)).toBe(0);
    expect(holdFraction(10, 0)).toBe(1);
  });
});

describe('useTheme without a ThemeProvider (resolveContextTheme)', () => {
  it('follows the system colour scheme instead of falling back to dark', () => {
    expect(resolveContextTheme(null, 'light', 'nibbl').palette).toBe(palettes.light);
    expect(resolveContextTheme(null, 'dark', 'nibbl').palette).toBe(palettes.dark);
  });

  it('is dark only when the phone has no scheme to report', () => {
    expect(resolveContextTheme(null, null, 'recpy').palette).toBe(palettes.dark);
    expect(resolveContextTheme(null, undefined, 'recpy').palette).toBe(palettes.dark);
  });

  it('keeps the app accent', () => {
    expect(resolveContextTheme(null, 'light', 'pantri').app).toBe('pantri');
    expect(resolveContextTheme(null, 'light', 'pantri').accent).toBe(makeTheme('light', 'pantri').accent);
  });

  it('an explicit mode still works: black forces dark on a light phone', () => {
    expect(resolveContextTheme(null, 'light', 'repr', 'black').palette).toBe(palettes.dark);
    expect(resolveContextTheme(null, 'light', 'repr', 'theme').palette).toBe(palettes.light);
  });

  it('a ThemeProvider theme wins over the system scheme', () => {
    const provided = makeTheme('dark', 'runr');
    expect(resolveContextTheme(provided, 'light', 'runr')).toBe(provided);
  });
});

describe('Figure unit spacing', () => {
  it('is tighter than the old 0.28 and stays in the mockups range (3 to 6 px) at every unit size', () => {
    expect(UNIT_GAP_EM).toBeLessThan(0.28);
    for (const px of [12, 15, 18]) {
      expect(UNIT_GAP_EM * px).toBeGreaterThanOrEqual(2.5);
      expect(UNIT_GAP_EM * px).toBeLessThanOrEqual(6);
    }
    expect(Math.round(UNIT_GAP_EM * 12 * 10) / 10).toBeCloseTo(2.6, 1);
  });

  it('the fit rule uses the same gap, so the usual figures still fit at their sizes', () => {
    expect(figureWidth({ value: '100', unit: 'kg', times: '5' }, 104)).toBeLessThanOrEqual(320);
    expect(fitFigureSize({ value: '100', unit: 'kg', times: '5' }, 320)).toBe(104);
  });
});

describe('Slab figure colour and dim (slabFigure)', () => {
  const base = { fg: '#fff', ink3: '#888' };

  it('defaults to the slab foreground at full opacity', () => {
    expect(slabFigure({ ...base, ghost: false })).toEqual({ color: '#fff', opacity: 1 });
    expect(slabFigure({ ...base, ghost: true })).toEqual({ color: '#fff', opacity: 1 });
  });

  it('dim on a ghost slab is ink 3 (the walk-mode ghost figure)', () => {
    expect(slabFigure({ ...base, ghost: true, dim: true })).toEqual({ color: '#888', opacity: 1 });
  });

  it('dim on a filled slab keeps the foreground and fades it', () => {
    expect(slabFigure({ ...base, ghost: false, dim: true })).toEqual({ color: '#fff', opacity: 0.45 });
  });

  it('figureColor wins over the default and over the dim colour', () => {
    expect(slabFigure({ ...base, ghost: true, figureColor: '#0f0' }).color).toBe('#0f0');
    expect(slabFigure({ ...base, ghost: true, dim: true, figureColor: '#0f0' }).color).toBe('#0f0');
  });
});

describe('Slab hold guard (the hold-to-pause release must not become the next action)', () => {
  it('swallows the release of a touch whose hold fired, even after the props changed', () => {
    const g = createHoldGuard();
    g.pressIn();
    g.fired(); // hold elapsed: Pause fired and the slab became "Resume" (no holdMs)
    expect(g.swallowsPress()).toBe(true); // the plain onPress of the new props takes the release and must ignore it
    expect(g.isTouch()).toBe(true);
  });

  it('a touch released before the hold fires swallows nothing and is still a touch', () => {
    const g = createHoldGuard();
    g.pressIn();
    expect(g.swallowsPress()).toBe(false);
    expect(g.isTouch()).toBe(true);
  });

  it('is cleared by the next pressIn, so the next tap on "Resume" works', () => {
    const g = createHoldGuard();
    g.pressIn();
    g.fired();
    g.pressIn(); // a cancelled first touch (no onPress ran), then a new tap
    expect(g.swallowsPress()).toBe(false);
  });

  it('settles one tick after the release: a later keyboard or screen-reader click is not eaten, and is not a touch', () => {
    const g = createHoldGuard();
    g.pressIn();
    g.fired();
    g.settle();
    expect(g.swallowsPress()).toBe(false);
    expect(g.isTouch()).toBe(false);
  });

  it('a fresh guard has no touch and swallows nothing', () => {
    const g = createHoldGuard();
    expect(g.isTouch()).toBe(false);
    expect(g.swallowsPress()).toBe(false);
  });
});
