import { describe, expect, it } from 'vitest';
import {
  EVENT_MEAL_COOKED,
  EVENT_RUN_COMPLETED,
  EVENT_RUN_PLANNED,
  EVENT_SESSION_FINISHED,
  FLOCK_APPS,
  FLOCK_PACKAGES,
  MANIFEST,
  MAX_EVENT_BYTES,
  REPR_RUN_EXERCISE_ID,
  appOfPackage,
  manifestEntry,
  runCompletedId,
  runPlannedId,
  type MealCookedEvent,
} from '../src/index.js';
import { clone, fixture } from './helpers.js';

const sessionFinished = () => ({
  v: 1,
  type: EVENT_SESSION_FINISHED,
  id: 'repr:session:s1:abc',
  source: 'repr',
  issuedAt: 1_793_000_000_000,
  sessionId: 's1',
  date: '2026-11-06',
  startedAt: 1_793_000_000_000 - 3_600_000,
  completedAt: 1_793_000_000_000,
  durationMin: 60,
  kind: 'strength',
});

const runCompleted = () => ({
  v: 1,
  type: EVENT_RUN_COMPLETED,
  id: runCompletedId('run_abc'),
  source: 'runr',
  issuedAt: 1234,
  session: {
    source: 'runr',
    externalId: 'run_abc',
    name: 'Morning run',
    startedAt: Date.UTC(2026, 10, 6, 6, 45),
    durationSec: 1700,
    exercises: [{ exerciseId: REPR_RUN_EXERCISE_ID, sets: [{ kind: 'work', distanceM: 5021, durationSec: 1650, note: '5.02 km' }] }],
  },
  run: {
    id: 'run_abc',
    distanceM: 5021,
    movingSec: 1650,
    elapsedSec: 1700,
    avgPaceSecPerKm: 329,
    elevationGainM: null,
    avgHeartRate: null,
    caloriesKcal: null,
    splits: [{ index: 1, distanceM: 1000, durationSec: 330, paceSecPerKm: 330 }],
  },
});

const runPlanned = () => ({
  v: 1,
  type: EVENT_RUN_PLANNED,
  id: runPlannedId('coach:2026-11-21'),
  source: 'repr',
  issuedAt: 1234,
  ref: 'coach:2026-11-21',
  date: '2026-11-21',
  title: 'Easy run',
  plan: { kind: 'easy', durationSec: 2400 },
});

const samples: Record<string, () => unknown> = {
  [EVENT_SESSION_FINISHED]: sessionFinished,
  [EVENT_RUN_COMPLETED]: runCompleted,
  [EVENT_RUN_PLANNED]: runPlanned,
  [EVENT_MEAL_COOKED]: () => fixture<MealCookedEvent>('recpy-meal_cooked'),
};

describe('MANIFEST', () => {
  it('has exactly the five M1a entries', () => {
    expect(MANIFEST.map((e) => e.name).sort()).toEqual(['pantri.add_items', 'recpy.meal_cooked', 'repr.run.planned', 'repr.session.finished', 'runr.run.completed']);
  });
  it('names are unique, lowercase and shaped ${app}.${verb}', () => {
    const names = MANIFEST.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
    for (const e of MANIFEST) {
      expect(e.name).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
      expect(e.name).toBe(`${e.app}.${e.verb}`);
      expect(FLOCK_APPS).toContain(e.app);
      expect(Number.isInteger(e.version) && e.version >= 1).toBe(true);
      expect(e.summary.length).toBeGreaterThan(0);
    }
  });
  it('every maxBytes is at most the one event limit', () => {
    for (const e of MANIFEST) expect(e.maxBytes).toBeLessThanOrEqual(MAX_EVENT_BYTES);
  });
  it('manifestEntry finds an entry by name and is undefined for others', () => {
    expect(manifestEntry('pantri.add_items')?.kind).toBe('apply');
    expect(manifestEntry('recpy.shopping_list')).toBeUndefined();
    expect(manifestEntry('')).toBeUndefined();
  });
  it('the table of 1.3: senders, receivers, data categories', () => {
    const row = (n: string) => manifestEntry(n)!;
    expect(row('repr.session.finished')).toMatchObject({ app: 'repr', to: ['nibbl'], writes: ['training'] });
    expect(row('runr.run.completed')).toMatchObject({ app: 'runr', to: ['repr', 'nibbl'], writes: ['runs'] });
    expect(row('repr.run.planned')).toMatchObject({ app: 'repr', to: ['runr'], writes: ['training'] });
    expect(row('recpy.meal_cooked')).toMatchObject({ app: 'recpy', to: ['nibbl'], writes: ['nutrition'] });
    expect(row('pantri.add_items')).toMatchObject({ app: 'pantri', kind: 'apply', tier: 1, undo: 'none', version: 1, reads: ['stock'], writes: ['lists'] });
  });

  describe('notify entries', () => {
    const notify = MANIFEST.filter((e) => e.kind === 'notify');
    it('are tier 0, undo none, surface app only, with receivers', () => {
      expect(notify).toHaveLength(4);
      for (const e of notify) {
        expect(e).toMatchObject({ tier: 0, undo: 'none', surfaces: ['app'], version: 1 });
        if (e.kind === 'notify') expect(e.to.length).toBeGreaterThan(0);
      }
    });
    it('validate a good event of their type', () => {
      for (const e of notify) {
        const r = e.validate(samples[e.name]());
        expect(r.ok, e.name).toBe(true);
      }
    });
    it('refuse a broken event with errors and never throw', () => {
      for (const e of notify) {
        for (const bad of [null, 5, 'x', [], {}]) {
          const r = e.validate(bad);
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.errors.length).toBeGreaterThan(0);
        }
        const broken = clone(samples[e.name]()) as Record<string, unknown>;
        broken.source = 'nobody';
        expect(e.validate(broken).ok).toBe(false);
      }
    });
    it('hand back the event itself as the value', () => {
      const ev = samples[EVENT_SESSION_FINISHED]();
      const r = manifestEntry(EVENT_SESSION_FINISHED)!.validate(ev);
      expect(r).toEqual({ ok: true, value: ev });
    });
  });

  it('the apply entry validates its input only, not an event', () => {
    const e = manifestEntry('pantri.add_items')!;
    expect(e.validate({ listId: null, subtractStock: false, items: [{ name: 'Milk', qty: 1, unit: 'l' }] }).ok).toBe(true);
    expect(e.validate(samples[EVENT_SESSION_FINISHED]()).ok).toBe(false);
  });
});

describe('apps', () => {
  it('maps every app to a package and back', () => {
    for (const app of FLOCK_APPS) expect(appOfPackage(FLOCK_PACKAGES[app])).toBe(app);
    expect(new Set(Object.values(FLOCK_PACKAGES)).size).toBe(FLOCK_APPS.length);
  });
  it('keeps the Play package id of Repr', () => {
    expect(FLOCK_PACKAGES.repr).toBe('com.repr.app');
    expect(FLOCK_PACKAGES.pantri).toBe('eu.gooseapps.flock.pantri');
  });
  it('an unknown package is null', () => {
    expect(appOfPackage('com.example.app')).toBeNull();
    expect(appOfPackage('')).toBeNull();
  });
});
