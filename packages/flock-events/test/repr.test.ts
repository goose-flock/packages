import { describe, expect, it } from 'vitest';
import { EVENT_SESSION_FINISHED, validateFlockEvent, validateSessionFinished, type SessionFinishedEvent } from '../src/index.js';

const ev = (over: Record<string, unknown> = {}): SessionFinishedEvent =>
  ({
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
    ...over,
  }) as SessionFinishedEvent;
const errs = (r: { ok: boolean; errors?: string[] }) => (r.ok ? '' : (r.errors ?? []).join(' | '));

describe('repr.session.finished', () => {
  it('accepts the minimal and the full event', () => {
    expect(validateSessionFinished(ev()).ok).toBe(true);
    const full = ev({ setsCompleted: 18, volumeKg: 8450.5, distanceM: 0, avgRpe: 7.5, measuredKcal: 320, feel: 'right', title: 'Rings' });
    expect(validateFlockEvent(full)).toEqual({ ok: true, event: full });
  });
  it('is flat: the nibbl draft (payload, version, occurredAt) does not pass', () => {
    const draft = { id: 'e1', type: 'repr.session.finished', version: 1, occurredAt: 1, source: 'repr', payload: { sessionId: 's1' } };
    expect(validateSessionFinished(draft).ok).toBe(false);
  });
  it('checks the day, the kind and the times', () => {
    expect(errs(validateSessionFinished(ev({ date: '2026-02-30' })))).toMatch(/calendar day/);
    expect(errs(validateSessionFinished(ev({ date: '06/11/2026' })))).toMatch(/calendar day/);
    expect(errs(validateSessionFinished(ev({ kind: 'yoga' })))).toMatch(/kind must be/);
    expect(errs(validateSessionFinished(ev({ completedAt: 5 })))).toMatch(/completedAt before startedAt/);
    expect(errs(validateSessionFinished(ev({ durationMin: 0 })))).toMatch(/durationMin/);
    expect(errs(validateSessionFinished(ev({ durationMin: 24 * 60 })))).toMatch(/under 24 hours/);
  });
  it('checks the optional numbers when present', () => {
    expect(errs(validateSessionFinished(ev({ avgRpe: 11 })))).toMatch(/avgRpe/);
    expect(errs(validateSessionFinished(ev({ measuredKcal: 5000 })))).toMatch(/measuredKcal/);
    expect(errs(validateSessionFinished(ev({ setsCompleted: 1.5 })))).toMatch(/setsCompleted/);
    expect(errs(validateSessionFinished(ev({ volumeKg: -1 })))).toMatch(/volumeKg/);
    expect(errs(validateSessionFinished(ev({ feel: 'meh' })))).toMatch(/feel must be/);
    expect(errs(validateSessionFinished(ev({ title: 'x'.repeat(121) })))).toMatch(/title longer than 120/);
  });
  it('takes an origin (the app a session was imported from) and checks it', () => {
    const origin = { source: 'runr', externalId: 'run_abc' };
    expect(validateSessionFinished(ev({ kind: 'run', origin })).ok).toBe(true);
    expect(validateSessionFinished(ev()).ok).toBe(true);
    expect(errs(validateSessionFinished(ev({ origin: 'runr' })))).toMatch(/origin missing or not an object/);
    expect(errs(validateSessionFinished(ev({ origin: { source: 'runr' } })))).toMatch(/origin\.externalId/);
    expect(errs(validateSessionFinished(ev({ origin: { source: '', externalId: 'x' } })))).toMatch(/origin\.source/);
    expect(errs(validateSessionFinished(ev({ origin: { source: 'runr', externalId: 'x'.repeat(101) } })))).toMatch(/origin\.externalId longer than 100/);
  });
  it('is from repr and nobody else', () => {
    expect(errs(validateSessionFinished(ev({ source: 'runr' })))).toMatch(/source must be "repr"/);
    expect(errs(validateSessionFinished(ev({ type: 'repr.other' })))).toMatch(/type must be/);
  });
});
