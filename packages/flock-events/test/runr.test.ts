import { describe, expect, it } from 'vitest';
import {
  bindRunExercise,
  CAP,
  decodePayload,
  encodePayload,
  decodeFragment,
  encodeFragment,
  EVENT_RUN_COMPLETED,
  EVENT_RUN_PLANNED,
  runPlannedId,
  runPlanFromPlanned,
  validateFlockEvent,
  validateRunPlanned,
  type RunPlannedEvent,
  REPR_RUN_EXERCISE_ID,
  runCompletedId,
  validateRunCompleted,
  type RunCompletedEvent,
} from '../src/index.js';
import { clone } from './helpers.js';

/** What runr's builder makes for a 5 km run, in the unified flat envelope. */
function event(over: { name?: string; splits?: number } = {}): RunCompletedEvent {
  const splits = Array.from({ length: over.splits ?? 5 }, (_, i) => ({ index: i + 1, distanceM: 1000, durationSec: 330, paceSecPerKm: 330 }));
  return {
    v: 1,
    type: EVENT_RUN_COMPLETED,
    id: runCompletedId('run_abc'),
    source: 'runr',
    issuedAt: 1234,
    session: {
      source: 'runr',
      externalId: 'run_abc',
      name: over.name ?? 'Morning run',
      startedAt: Date.UTC(2026, 10, 6, 6, 45),
      durationSec: 1700,
      exercises: [{ exerciseId: REPR_RUN_EXERCISE_ID, sets: [{ kind: 'work', distanceM: 5021, durationSec: 1650, note: '5.02 km' }] }],
    },
    run: { id: 'run_abc', distanceM: 5021, movingSec: 1650, elapsedSec: 1700, avgPaceSecPerKm: 329, elevationGainM: null, avgHeartRate: null, caloriesKcal: null, splits },
  };
}

describe('validateRunCompleted', () => {
  it('accepts its own flat event and the id is runr:run:<runId>', () => {
    const e = event();
    expect(e.id).toBe('runr:run:run_abc');
    expect(validateRunCompleted(e)).toEqual({ ok: true, event: e });
  });
  it('every field it checks fails with a reason', () => {
    const bad = clone(event());
    bad.session.source = 'strava';
    bad.session.exercises[0].exerciseId = 'bench';
    bad.session.exercises[0].sets[0].distanceM = -1;
    bad.session.exercises[0].sets[0].rpe = 11;
    bad.run.id = 'other';
    const r = validateRunCompleted(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' | ')).toMatch(/source[\s\S]*exerciseId[\s\S]*distanceM[\s\S]*rpe[\s\S]*run\.id/);
  });
  it('rejects non-events', () => {
    expect(validateRunCompleted(null).ok).toBe(false);
    expect(validateRunCompleted({ type: 'x' }).ok).toBe(false);
    expect(validateRunCompleted('str').ok).toBe(false);
  });
  it("rejects runr's old envelope (sentAt, no id or source)", () => {
    const old = clone(event()) as unknown as Record<string, unknown>;
    delete old.id;
    delete old.source;
    delete old.issuedAt;
    old.sentAt = 1234;
    const r = validateRunCompleted(old);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' | ')).toMatch(/id/);
  });
  it('the envelope id must match the run (one event per run)', () => {
    const e = clone(event());
    e.id = 'runr:run:somebody_else';
    const r = validateRunCompleted(e);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' | ')).toMatch(/id must be "runr:run:run_abc"/);
  });
  it('rejects a wrong type, source, version and shape of exercises', () => {
    const a = clone(event());
    (a as { type: string }).type = 'runr.other';
    expect(validateRunCompleted(a).ok).toBe(false);
    const b = clone(event());
    (b as { source: string }).source = 'repr';
    expect(validateRunCompleted(b).ok).toBe(false);
    const c = clone(event());
    (c as { v: number }).v = 2;
    expect(validateRunCompleted(c).ok).toBe(false);
    const d = clone(event());
    d.session.exercises.push(clone(d.session.exercises[0]));
    expect(validateRunCompleted(d).ok).toBe(false);
    const f = clone(event());
    f.session.exercises[0].sets = [];
    expect(validateRunCompleted(f).ok).toBe(false);
    const g = clone(event());
    g.session.exercises = [null as never];
    expect(validateRunCompleted(g).ok).toBe(false);
  });
  it('checks optional fields when present', () => {
    const e = clone(event());
    (e.session as { feel: string }).feel = 'great';
    e.session.durationSec = -5;
    e.session.startedAt = 0;
    const r = validateRunCompleted(e);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' | ')).toMatch(/startedAt[\s\S]*durationSec[\s\S]*feel/);
  });
  it('allows a zero-rounded run block but the session set itself must still be > 0', () => {
    const e = clone(event());
    e.run.movingSec = 0;
    expect(validateRunCompleted(e).ok).toBe(true);
    e.session.exercises[0].sets[0].durationSec = 0;
    expect(validateRunCompleted(e).ok).toBe(false);
  });
});

describe('bindRunExercise', () => {
  it('swaps the placeholder for the receiver id and returns a copy', () => {
    const e = event();
    const bound = bindRunExercise(e.session, 'ex_42');
    expect(bound.exercises[0].exerciseId).toBe('ex_42');
    expect(e.session.exercises[0].exerciseId).toBe(REPR_RUN_EXERCISE_ID);
    expect(bound.exercises[0].sets).toEqual(e.session.exercises[0].sets);
  });
  it('leaves other exercises alone', () => {
    const s = clone(event().session);
    s.exercises.push({ exerciseId: 'bench', sets: [] });
    expect(bindRunExercise(s, 'ex_42').exercises.map((x) => x.exerciseId)).toEqual(['ex_42', 'bench']);
  });
});

describe('deep link payload', () => {
  it('round-trips, including non-ASCII names, and still validates', () => {
    const e = event({ name: 'Løpetur Ă – 走' });
    const enc = encodeFragment(e);
    expect(enc.ok).toBe(true);
    if (!enc.ok) return;
    const back = decodeFragment(enc.fragment);
    expect(back).toEqual(e);
    expect(validateRunCompleted(back).ok).toBe(true);
  });
  it('a long run with 42 splits stays under the 8 kB fragment cap', () => {
    expect(encodeFragment(event({ splits: 43 })).ok).toBe(true);
  });
});

describe('run.planned echo', () => {
  it('accepts the first set of plan fields', () => {
    const e = event();
    e.run.planned = { ref: 'coach:2026-11-21', kind: 'intervals', zone: 4, paceRangeSecPerKm: [300, 330], intervals: { reps: 6, workSec: 60, restSec: 30 }, durationSec: 1800, description: 'Hills' };
    expect(validateRunCompleted(e).ok).toBe(true);
  });
  it('limits description and checks the new fields', () => {
    const e = event();
    e.run.planned = { description: 'x'.repeat(301), kind: 'nope' as never, zone: 9 as never, paceRangeSecPerKm: [330, 300] };
    const r = validateRunCompleted(e);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('|')).toMatch(/description longer than 300.*kind must be one of.*zone must be <= 5.*paceRangeSecPerKm/);
  });
});

describe('validateRunPlanned', () => {
  const planned = (): RunPlannedEvent => ({
    v: 1,
    type: EVENT_RUN_PLANNED,
    id: runPlannedId('coach:2026-11-21'),
    source: 'repr',
    issuedAt: 1792308600000,
    ref: 'coach:2026-11-21',
    date: '2026-11-21',
    title: 'Easy run',
    plan: { kind: 'easy', durationSec: 1800, zone: 2, paceSecPerKm: [340, 370], distanceM: 5000 },
  });
  it('accepts the documented example in the flat envelope', () => {
    expect(validateRunPlanned(planned())).toEqual({ ok: true, event: planned() });
    expect(validateFlockEvent(planned()).ok).toBe(true);
  });
  it('maps to the run.planned echo (range keeps its own name)', () => {
    expect(runPlanFromPlanned(planned())).toMatchObject({ ref: 'coach:2026-11-21', kind: 'easy', paceRangeSecPerKm: [340, 370], description: 'Easy run' });
  });
  describe('reason and week (0.1.1)', () => {
    const errs = (e: unknown) => {
      const r = validateRunPlanned(e);
      return r.ok ? '' : r.errors.join(' | ');
    };
    it('exports the reason cap', () => expect(CAP.reason).toBe(140));
    it('takes a reason of 1 to 140 characters', () => {
      expect(validateRunPlanned({ ...planned(), reason: 'Easy the day before your 16 km long run.' }).ok).toBe(true);
      expect(validateRunPlanned({ ...planned(), reason: 'x'.repeat(140) }).ok).toBe(true);
      expect(errs({ ...planned(), reason: 'x'.repeat(141) })).toMatch(/reason longer than 140/);
      expect(errs({ ...planned(), reason: '' })).toMatch(/reason missing or not a string/);
      expect(errs({ ...planned(), reason: 5 })).toMatch(/reason/);
    });
    it('takes a week of up to 7 run days inside the Monday week of date', () => {
      // 2026-11-21 is a Saturday: the week is Mon 2026-11-16 to Sun 2026-11-22
      const week = [
        { date: '2026-11-16', kind: 'easy', distanceM: 5000 },
        { date: '2026-11-21', kind: 'easy', durationSec: 1800 },
        { date: '2026-11-22', kind: 'long', distanceM: 16000 },
      ];
      expect(validateRunPlanned({ ...planned(), week }).ok).toBe(true);
      expect(validateRunPlanned({ ...planned(), week: [] }).ok).toBe(true);
      const seven = ['16', '17', '18', '19', '20', '21', '22'].map((d) => ({ date: `2026-11-${d}`, kind: 'easy' }));
      expect(validateRunPlanned({ ...planned(), week: seven }).ok).toBe(true);
      expect(errs({ ...planned(), week: [...seven, { date: '2026-11-22', kind: 'easy' }] })).toMatch(/more than 7/);
    });
    it('rejects a day outside that week, a repeat, a bad kind and non-positive numbers', () => {
      expect(errs({ ...planned(), week: [{ date: '2026-11-23', kind: 'easy' }] })).toMatch(/week\[0\]\.date is not in the week of date/);
      expect(errs({ ...planned(), week: [{ date: '2026-11-15', kind: 'easy' }] })).toMatch(/not in the week/);
      expect(errs({ ...planned(), week: [{ date: '2026-11-21', kind: 'easy' }, { date: '2026-11-21', kind: 'long' }] })).toMatch(/repeats/);
      expect(errs({ ...planned(), week: [{ date: '2026-11-21', kind: 'jog' }] })).toMatch(/week\[0\]\.kind must be one of/);
      expect(errs({ ...planned(), week: [{ date: '2026-11-21', kind: 'easy', distanceM: 0 }] })).toMatch(/distanceM must be > 0/);
      expect(errs({ ...planned(), week: [{ date: '2026-11-21', kind: 'easy', durationSec: -1 }] })).toMatch(/durationSec must be > 0/);
      expect(errs({ ...planned(), week: [{ date: '2026-02-30', kind: 'easy' }] })).toMatch(/date must be YYYY-MM-DD/);
      expect(errs({ ...planned(), week: 'mon' })).toMatch(/week missing or not a list/);
      expect(errs({ ...planned(), week: [null] })).toMatch(/not an object/);
    });
    it('a week on a Monday and on a Sunday sits in the right Monday week', () => {
      expect(validateRunPlanned({ ...planned(), date: '2026-11-16', week: [{ date: '2026-11-22', kind: 'easy' }] }).ok).toBe(true);
      expect(validateRunPlanned({ ...planned(), date: '2026-11-22', week: [{ date: '2026-11-16', kind: 'easy' }] }).ok).toBe(true);
      expect(errs({ ...planned(), date: '2026-11-22', week: [{ date: '2026-11-23', kind: 'easy' }] })).toMatch(/not in the week/);
    });
    it('a week across a month and year end', () => {
      // Thursday 2026-12-31: week Mon 2026-12-28 to Sun 2027-01-03
      const e = { ...planned(), date: '2026-12-31', week: [{ date: '2026-12-28', kind: 'easy' }, { date: '2027-01-03', kind: 'long' }] };
      expect(validateRunPlanned(e).ok).toBe(true);
    });
    it('survives the deep-link codec with both fields', () => {
      const e = { ...planned(), reason: 'Easy the day before your long run.', week: [{ date: '2026-11-22', kind: 'long', distanceM: 16000 }] };
      const enc = encodePayload(e);
      expect(enc.ok).toBe(true);
      if (enc.ok) expect(validateRunPlanned(decodePayload(enc.payload))).toEqual({ ok: true, event: e });
    });
    it('0.1.0 events without them still pass', () => expect(validateRunPlanned(planned()).ok).toBe(true));
  });
  it('lists problems and never throws', () => {
    for (const bad of [null, 5, {}, { ...planned(), sentAt: 1, issuedAt: undefined }]) expect(validateRunPlanned(bad).ok).toBe(false);
    const e = planned();
    e.title = 'x'.repeat(121);
    e.date = '21-11-2026';
    e.id = 'other';
    e.plan = { kind: 'easy', paceSecPerKm: [370, 340] };
    const r = validateRunPlanned(e);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBeGreaterThanOrEqual(4);
  });
});
