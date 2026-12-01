// SPDX-License-Identifier: Apache-2.0

/**
 * Repr's side of the flock contracts.
 *
 * `ExternalSessionInput` is exactly what Repr's `SessionRepo.importExternal` takes: another app
 * (runr) hands Repr a finished session in this shape. `repr.session.finished` is what Repr tells
 * Nibbl when a session ends, so Nibbl can adjust the day's target.
 */
import { Check, CAP, isCalendarDay, type Rec } from './check.js';
import { MAX_ID_LENGTH, parseEnvelope, type FlockEnvelope, type Validated } from './envelope.js';

export const FEELS = ['too_easy', 'right', 'too_hard', 'pain'] as const;
export type Feel = (typeof FEELS)[number];

export interface SetValues {
  reps?: number;
  weightKg?: number;
  addedLoadKg?: number;
  durationSec?: number;
  distanceM?: number;
  rounds?: number;
  rpe?: number;
}

export type ExternalSetInput = SetValues & { kind?: 'work' | 'warmup'; note?: string };

/** What `SessionRepo.importExternal` takes. Idempotent on (source, externalId). */
export interface ExternalSessionInput {
  source: string;
  externalId: string;
  name: string;
  startedAt: number;
  durationSec?: number;
  programDayId?: string;
  feel?: Feel;
  notes?: string;
  exercises: {
    exerciseId: string;
    notes?: string;
    feel?: Feel;
    sets: ExternalSetInput[];
  }[];
}

// ---------------------------------------------------------------- repr.session.finished

export const EVENT_SESSION_FINISHED = 'repr.session.finished';
export const SESSION_KINDS = ['strength', 'conditioning', 'run', 'mixed', 'mobility'] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

/**
 * Repr tells Nibbl that a training session finished. One adjustment per `sessionId`: a re-send with
 * a new envelope `id` and the same `sessionId` (an edited session) replaces the earlier adjustment.
 */
export interface SessionFinishedEvent extends FlockEnvelope<typeof EVENT_SESSION_FINISHED> {
  source: 'repr';
  sessionId: string;
  /** The local calendar day of the session, YYYY-MM-DD (Repr's day, the day the user looks at in Nibbl). */
  date: string;
  startedAt: number;
  completedAt: number;
  /** Wall-clock minutes including rests. */
  durationMin: number;
  kind: SessionKind;
  setsCompleted?: number;
  /** Total lifted volume in kg (sum of reps x load). */
  volumeKg?: number;
  /** Distance in metres, for runs. */
  distanceM?: number;
  /** Average rate of perceived exertion, 1 to 10. */
  avgRpe?: number;
  /** Only from a real measurement (a wearable). Repr does not estimate calories. Net of resting. */
  measuredKcal?: number;
  feel?: Feel;
  title?: string;
  /**
   * Set when the session came from another app (runr's run, through `importExternal`): `source` and
   * `externalId` are the pair it was imported under. A receiver that also hears from that app directly
   * (Nibbl hears runr) uses it to count the session once.
   */
  origin?: { source: string; externalId: string };
}

export function validateSessionFinished(input: unknown): Validated<SessionFinishedEvent> {
  const env = parseEnvelope(input);
  if (!env.ok) return env;
  const e = input as Rec;
  const c = new Check();
  if (e.type !== EVENT_SESSION_FINISHED) c.fail(`type must be ${EVENT_SESSION_FINISHED}`);
  if (e.source !== 'repr') c.fail('source must be "repr"');
  c.str(e, 'sessionId', '', 100);
  if (!isCalendarDay(e.date)) c.fail('date must be a calendar day YYYY-MM-DD');
  c.num(e, 'startedAt', '', { gt: 0 });
  c.num(e, 'completedAt', '', { gt: 0 });
  if (typeof e.startedAt === 'number' && typeof e.completedAt === 'number' && e.completedAt < e.startedAt) c.fail('completedAt before startedAt');
  c.num(e, 'durationMin', '', { gt: 0 });
  if (typeof e.durationMin === 'number' && e.durationMin >= 24 * 60) c.fail('durationMin must be under 24 hours');
  c.oneOf(e, 'kind', '', SESSION_KINDS);
  c.num(e, 'setsCompleted', '', { min: 0, int: true, optional: true });
  c.num(e, 'volumeKg', '', { min: 0, optional: true });
  c.num(e, 'distanceM', '', { min: 0, optional: true });
  c.num(e, 'avgRpe', '', { min: 1, max: 10, optional: true });
  c.num(e, 'measuredKcal', '', { min: 0, max: 4999, optional: true });
  c.oneOf(e, 'feel', '', FEELS, true);
  c.str(e, 'title', '', CAP.title, { optional: true });
  if (e.origin !== undefined) {
    const o = c.obj(e, 'origin', '');
    if (o) {
      c.str(o, 'source', 'origin.', 40);
      c.str(o, 'externalId', 'origin.', MAX_ID_LENGTH);
    }
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, event: input as SessionFinishedEvent };
}

