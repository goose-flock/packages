// SPDX-License-Identifier: Apache-2.0

import { EVENT_MEAL_COOKED, validateMealCooked, type MealCookedEvent } from './recpy.js';
import { EVENT_RUN_COMPLETED, EVENT_RUN_PLANNED, validateRunCompleted, validateRunPlanned, type RunCompletedEvent, type RunPlannedEvent } from './runr.js';
import { EVENT_SESSION_FINISHED, validateSessionFinished, type SessionFinishedEvent } from './repr.js';
import { parseEnvelope, type Validated } from './envelope.js';
import { EVENT_ACTION_APPLY, validateActionApply, type ActionApplyEvent } from './action.js';

export { CAP } from './check.js';
export * from './envelope.js';
export * from './repr.js';
export * from './runr.js';
export * from './recpy.js';
export * from './apps.js';
export * from './manifest.js';
export * from './action.js';
export * from './pantri.js';
export { utf8Encode, utf8Decode, base64UrlEncode, base64UrlDecode } from './codec.js';

/** Every event this package knows. */
export type FlockEvent = RunCompletedEvent | RunPlannedEvent | SessionFinishedEvent | MealCookedEvent | ActionApplyEvent;
export type FlockEventType = FlockEvent['type'];

export const EVENT_TYPES = [EVENT_RUN_COMPLETED, EVENT_RUN_PLANNED, EVENT_SESSION_FINISHED, EVENT_MEAL_COOKED, EVENT_ACTION_APPLY] as const;

export type ValidatedFlockEvent = Validated<FlockEvent> | { ok: false; unknownType: true; errors: string[] };

/**
 * Validate anything that arrived from outside: picks the validator by `type`. An envelope-valid event of a
 * type this package does not know comes back with `unknownType: true` (a receiver logs and ignores it).
 */
export function validateFlockEvent(input: unknown): ValidatedFlockEvent {
  const env = parseEnvelope(input);
  if (!env.ok) return env;
  switch (env.envelope.type) {
    case EVENT_RUN_COMPLETED:
      return validateRunCompleted(input);
    case EVENT_RUN_PLANNED:
      return validateRunPlanned(input);
    case EVENT_SESSION_FINISHED:
      return validateSessionFinished(input);
    case EVENT_ACTION_APPLY: {
      const r = validateActionApply(input);
      if (r.ok) return { ok: true, event: r.event };
      // The reason leads each message ("newer: ..."), so a receiver that only keeps `errors` still sees it.
      return { ok: false, errors: r.errors.map((m) => `${r.reason}: ${m}`) };
    }
    case EVENT_MEAL_COOKED:
      return validateMealCooked(input);
    default:
      return { ok: false, unknownType: true, errors: [`unknown event type ${env.envelope.type}`] };
  }
}
