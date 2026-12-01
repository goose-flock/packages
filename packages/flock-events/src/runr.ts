// SPDX-License-Identifier: Apache-2.0

/**
 * `runr.run.completed` v1: runr reports a finished run to Repr.
 *
 * `session` is exactly what Repr's `SessionRepo.importExternal` takes: source "runr", externalId = the
 * run id, one exercise (Repr's built-in "Run", distance_and_duration) holding ONE completed work set
 * with the distance and the pause-corrected duration. One set on purpose: a set per km would turn every
 * run's fastest km into a pace PR. `run` carries what Repr's session model has no place for.
 *
 * The builders (run -> event) stay in runr; this package holds the contract and the receiving side.
 */
import { Check, CAP, isCalendarDay, isNum, isRecord, isStr, mondayOf, type Rec } from './check.js';
import { MAX_ID_LENGTH, parseEnvelope, type FlockEnvelope, type Validated } from './envelope.js';
import { FEELS, type ExternalSessionInput } from './repr.js';

export const EVENT_RUN_COMPLETED = 'runr.run.completed';
export const RUNR_SOURCE = 'runr';

/**
 * Placeholder id the report carries for "the Run exercise". runr cannot know the id of Repr's exercise
 * row and `importExternal` throws on an unknown one, so the receiver resolves it to its own Run
 * exercise with `bindRunExercise` before importing.
 */
export const REPR_RUN_EXERCISE_ID = 'run';

/** What the Repr program day asked for, echoed back so the coach can compare. */
export const RUN_KINDS = ['easy', 'long', 'tempo', 'intervals', 'recovery', 'run_walk'] as const;
export type RunKind = (typeof RUN_KINDS)[number];

export interface RunPlan {
  /** Free text, at most `MAX_PLAN_DESCRIPTION` characters. */
  description?: string;
  distanceM?: number;
  durationSec?: number;
  /** One target pace. A pace range from Repr travels as `paceRangeSecPerKm`. */
  paceSecPerKm?: number;
  /** Repr's own reference for the day (for example "coach:2026-11-21"), echoed back verbatim. */
  ref?: string;
  kind?: RunKind;
  /** Heart-rate zone 1 to 5. */
  zone?: 1 | 2 | 3 | 4 | 5;
  /** [fast, slow] seconds per km. */
  paceRangeSecPerKm?: [fast: number, slow: number];
  intervals?: { reps: number; workSec: number; restSec: number };
}

export const MAX_PLAN_DESCRIPTION = 300;

export interface RunSplit {
  index: number;
  distanceM: number;
  durationSec: number;
  paceSecPerKm: number | null;
}

export interface RunCompletedEvent extends FlockEnvelope<typeof EVENT_RUN_COMPLETED> {
  source: typeof RUNR_SOURCE;
  /** Fed to `SessionRepo.importExternal` unchanged (after `bindRunExercise`). */
  session: ExternalSessionInput;
  /** Extras for Repr's coach and the run card; Repr may ignore any of it. */
  run: {
    id: string;
    distanceM: number;
    movingSec: number;
    elapsedSec: number;
    avgPaceSecPerKm: number | null;
    elevationGainM: number | null;
    avgHeartRate: number | null;
    caloriesKcal: number | null;
    splits: RunSplit[];
    planned?: RunPlan;
  };
}

/** The envelope `id` of a run's event: stable per run, so a re-send is a duplicate. */
export const runCompletedId = (runId: string): string => `runr:run:${runId}`;

/** Receiver side: swap the placeholder for the id of Repr's own Run exercise. Returns a copy. */
export function bindRunExercise(session: ExternalSessionInput, exerciseId: string): ExternalSessionInput {
  return {
    ...session,
    exercises: session.exercises.map((x) => (x.exerciseId === REPR_RUN_EXERCISE_ID ? { ...x, exerciseId } : x)),
  };
}

/**
 * Validates an event that arrived from outside (deep link, intent, file). Repr calls this before
 * `importExternal`; it never throws and returns every problem it finds.
 */
export function validateRunCompleted(input: unknown): Validated<RunCompletedEvent> {
  const env = parseEnvelope(input);
  if (!env.ok) return env;
  const e = input as Rec;
  const errors: string[] = [];
  if (e.type !== EVENT_RUN_COMPLETED) errors.push(`type must be ${EVENT_RUN_COMPLETED}`);
  if (e.source !== RUNR_SOURCE) errors.push('source must be "runr"');
  const s = e.session;
  if (!isRecord(s)) errors.push('session missing');
  else {
    if (s.source !== RUNR_SOURCE) errors.push('session.source must be "runr"');
    if (!isStr(s.externalId)) errors.push('session.externalId missing');
    if (!isStr(s.name)) errors.push('session.name missing');
    if (typeof s.name === 'string' && s.name.length > CAP.name) errors.push(`session.name longer than ${CAP.name}`);
    if (!isNum(s.startedAt) || s.startedAt <= 0) errors.push('session.startedAt invalid');
    if (s.durationSec !== undefined && (!isNum(s.durationSec) || s.durationSec < 0)) errors.push('session.durationSec invalid');
    if (s.feel !== undefined && !(FEELS as readonly unknown[]).includes(s.feel)) errors.push('session.feel invalid');
    if (typeof s.notes === 'string' && s.notes.length > 2000) errors.push('session.notes too long');
    const ex = s.exercises;
    if (!Array.isArray(ex) || ex.length !== 1) errors.push('session.exercises must hold exactly one exercise');
    else {
      const x = ex[0] as Rec | null;
      if (!isRecord(x)) errors.push('session.exercises[0] is not an object');
      else {
        if (x.exerciseId !== REPR_RUN_EXERCISE_ID) errors.push(`exerciseId must be "${REPR_RUN_EXERCISE_ID}"`);
        const sets = x.sets;
        const set = Array.isArray(sets) ? (sets[0] as Rec | undefined) : undefined;
        if (!Array.isArray(sets) || sets.length !== 1 || !isRecord(set)) errors.push('exactly one set expected');
        else {
          if (!isNum(set.distanceM) || set.distanceM <= 0) errors.push('set.distanceM must be > 0');
          if (!isNum(set.durationSec) || set.durationSec <= 0) errors.push('set.durationSec must be > 0');
          if (set.rpe !== undefined && (!isNum(set.rpe) || set.rpe < 1 || set.rpe > 10)) errors.push('set.rpe must be 1..10');
          if (typeof set.note === 'string' && set.note.length > CAP.note) errors.push(`set.note longer than ${CAP.note}`);
        }
      }
    }
  }
  const run = e.run;
  if (!isRecord(run) || !isStr(run.id)) errors.push('run.id missing');
  else {
    if (isRecord(s) && run.id !== s.externalId) errors.push('run.id must equal session.externalId');
    if (e.id !== runCompletedId(run.id)) errors.push(`id must be "${runCompletedId(run.id)}"`);
    const c = new Check();
    c.num(run, 'distanceM', 'run.', { min: 0 });
    c.num(run, 'movingSec', 'run.', { min: 0 });
    c.num(run, 'elapsedSec', 'run.', { min: 0 });
    if (run.planned !== undefined) {
      if (!isRecord(run.planned)) c.fail('run.planned is not an object');
      else checkRunPlan(c, run.planned, 'run.planned.');
    }
    const splits = c.arr(run, 'splits', 'run.', 1000);
    if (splits) {
      splits.forEach((sp, i) => {
        if (!isRecord(sp) || !isNum(sp.index) || !isNum(sp.distanceM) || !isNum(sp.durationSec)) c.fail(`run.splits[${i}] invalid`);
      });
    }
    errors.push(...c.errors);
  }
  return errors.length ? { ok: false, errors } : { ok: true, event: input as RunCompletedEvent };
}

/** Checks a `run.planned` echo: every field optional, strings length-limited. */
function checkRunPlan(c: Check, p: Rec, path: string): void {
  c.str(p, 'description', path, MAX_PLAN_DESCRIPTION, { optional: true });
  c.num(p, 'distanceM', path, { gt: 0, optional: true });
  c.num(p, 'durationSec', path, { gt: 0, optional: true });
  c.num(p, 'paceSecPerKm', path, { gt: 0, optional: true });
  c.str(p, 'ref', path, CAP.ref, { optional: true });
  c.oneOf(p, 'kind', path, RUN_KINDS, true);
  c.num(p, 'zone', path, { min: 1, max: 5, int: true, optional: true });
  if (p.paceRangeSecPerKm !== undefined) checkPaceRange(c, p.paceRangeSecPerKm, `${path}paceRangeSecPerKm`);
  if (p.intervals !== undefined) {
    if (!isRecord(p.intervals)) c.fail(`${path}intervals is not an object`);
    else {
      c.num(p.intervals, 'reps', `${path}intervals.`, { min: 1, max: 100, int: true });
      c.num(p.intervals, 'workSec', `${path}intervals.`, { gt: 0 });
      c.num(p.intervals, 'restSec', `${path}intervals.`, { min: 0 });
    }
  }
}

function checkPaceRange(c: Check, v: unknown, path: string): void {
  if (!Array.isArray(v) || v.length !== 2 || !isNum(v[0]) || !isNum(v[1]) || v[0] <= 0 || v[1] < v[0]) c.fail(`${path} must be [fast, slow] seconds per km, fast <= slow`);
}

export const EVENT_RUN_PLANNED = 'repr.run.planned';
export const REPR_SOURCE = 'repr';

/**
 * `repr.run.planned` v1: Repr tells runr what run its coach (or a program day) asks for, so runr can show it
 * and echo it back in `run.planned`. Flat envelope like every flock event (id, source, issuedAt).
 */
export interface RunPlannedEvent extends FlockEnvelope<typeof EVENT_RUN_PLANNED> {
  source: typeof REPR_SOURCE;
  /** Repr's own reference for the day, echoed back verbatim in `run.planned.ref`. */
  ref: string;
  /** Only for a manual `program_day` row; absent for coach days. */
  programDayId?: string;
  /** The local day it is for, YYYY-MM-DD. */
  date: string;
  title: string;
  /** Repr's one-sentence why, shown by runr verbatim. 1 to `CAP.reason` (140) characters. */
  reason?: string;
  plan: {
    kind: RunKind;
    durationSec?: number;
    zone?: 1 | 2 | 3 | 4 | 5;
    /** [fast, slow]; becomes `RunPlan.paceRangeSecPerKm`. */
    paceSecPerKm?: [fast: number, slow: number];
    intervals?: { reps: number; workSec: number; restSec: number };
    distanceM?: number;
  };
  /** Every planned run day of the Monday-to-Sunday week that holds `date`, at most 7. A newer event replaces the list. */
  week?: RunPlannedDay[];
}

/** One planned run day inside `RunPlannedEvent.week`. */
export interface RunPlannedDay {
  /** YYYY-MM-DD, inside the Monday week of the event's `date`. */
  date: string;
  kind: RunKind;
  distanceM?: number;
  durationSec?: number;
}

/** The envelope `id` of a planned run: stable per Repr reference, so a re-send is a duplicate. */
export const runPlannedId = (ref: string): string => `repr:run-plan:${ref}`;

/** Validates a plan that arrived from outside. Never throws; lists every problem. */
export function validateRunPlanned(input: unknown): Validated<RunPlannedEvent> {
  const env = parseEnvelope(input);
  if (!env.ok) return env;
  const e = input as Rec;
  const c = new Check();
  if (e.type !== EVENT_RUN_PLANNED) c.fail(`type must be ${EVENT_RUN_PLANNED}`);
  if (e.source !== REPR_SOURCE) c.fail('source must be "repr"');
  c.str(e, 'ref', '', CAP.ref);
  if (typeof e.ref === 'string' && e.ref && e.id !== runPlannedId(e.ref)) c.fail(`id must be "${runPlannedId(e.ref)}"`);
  c.str(e, 'programDayId', '', MAX_ID_LENGTH, { optional: true });
  const dateOk = isCalendarDay(e.date);
  if (!dateOk) c.fail('date must be YYYY-MM-DD');
  c.str(e, 'title', '', CAP.title);
  c.str(e, 'reason', '', CAP.reason, { optional: true });
  if (e.week !== undefined) {
    const week = c.arr(e, 'week', '', 7);
    if (week) {
      const monday = dateOk ? mondayOf(e.date as string) : null;
      const seen = new Set<string>();
      week.forEach((d, i) => {
        const at = `week[${i}].`;
        if (!isRecord(d)) return c.fail(`week[${i}] is not an object`);
        if (!isCalendarDay(d.date)) c.fail(`${at}date must be YYYY-MM-DD`);
        else {
          if (monday !== null && mondayOf(d.date as string) !== monday) c.fail(`${at}date is not in the week of date`);
          if (seen.has(d.date as string)) c.fail(`${at}date repeats`);
          seen.add(d.date as string);
        }
        c.oneOf(d, 'kind', at, RUN_KINDS);
        c.num(d, 'distanceM', at, { gt: 0, optional: true });
        c.num(d, 'durationSec', at, { gt: 0, optional: true });
      });
    }
  }
  const plan = c.obj(e, 'plan', '');
  if (plan) {
    c.oneOf(plan, 'kind', 'plan.', RUN_KINDS);
    c.num(plan, 'durationSec', 'plan.', { gt: 0, optional: true });
    c.num(plan, 'distanceM', 'plan.', { gt: 0, optional: true });
    c.num(plan, 'zone', 'plan.', { min: 1, max: 5, int: true, optional: true });
    if (plan.paceSecPerKm !== undefined) checkPaceRange(c, plan.paceSecPerKm, 'plan.paceSecPerKm');
    if (plan.intervals !== undefined) {
      if (!isRecord(plan.intervals)) c.fail('plan.intervals is not an object');
      else {
        c.num(plan.intervals, 'reps', 'plan.intervals.', { min: 1, max: 100, int: true });
        c.num(plan.intervals, 'workSec', 'plan.intervals.', { gt: 0 });
        c.num(plan.intervals, 'restSec', 'plan.intervals.', { min: 0 });
      }
    }
    if (plan.durationSec === undefined && plan.distanceM === undefined && plan.intervals === undefined) c.fail('plan needs a durationSec, distanceM or intervals');
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, event: input as RunPlannedEvent };
}

/** Receiver side: a run plan as the `run.planned` echo a finished run carries. */
export function runPlanFromPlanned(ev: RunPlannedEvent): RunPlan {
  const p = ev.plan;
  return {
    ref: ev.ref,
    description: ev.title,
    kind: p.kind,
    ...(p.durationSec !== undefined ? { durationSec: p.durationSec } : null),
    ...(p.distanceM !== undefined ? { distanceM: p.distanceM } : null),
    ...(p.zone !== undefined ? { zone: p.zone } : null),
    ...(p.paceSecPerKm !== undefined ? { paceRangeSecPerKm: p.paceSecPerKm } : null),
    ...(p.intervals !== undefined ? { intervals: p.intervals } : null),
  };
}
