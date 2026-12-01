// SPDX-License-Identifier: Apache-2.0

/**
 * The apply event: one app asks the owning app to do something (`flock.action.apply`). The envelope `id`
 * is the action id: the idempotency key, and later the key an undo names. Two one-way events make a
 * reply; M1a sends only the apply. The result and undo type names are reserved, not built.
 */
import { isFlockApp, type FlockApp } from './apps.js';
import { MAX_ID_LENGTH, contentId, eventBytes, parseEnvelope, type FlockEnvelope } from './envelope.js';
import { manifestEntry, type ApplyEntry } from './manifest.js';

export const EVENT_ACTION_APPLY = 'flock.action.apply';
/** Reserved: the owning app's answer and the undo. Not validated or sent yet. */
export const EVENT_ACTION_RESULT = 'flock.action.result';
export const EVENT_ACTION_UNDO = 'flock.action.undo';

/** Who asked. For now: another app on the phone. Doors, the hub, voice and assistants join later. */
export type AskedBy = { kind: 'app'; app: FlockApp };

export interface ActionApplyEvent<I = unknown> extends FlockEnvelope<typeof EVENT_ACTION_APPLY> {
  /** A manifest name of kind 'apply', for example 'pantri.add_items'. */
  action: string;
  /** Version of `input`'s contract. An integer from 1. */
  av: number;
  /** Groups the parts of one request across apps (a meal week). 1 to 100 characters. Optional. */
  groupId?: string;
  askedBy: AskedBy;
  input: I;
}

export type ApplyCheck<I = unknown> =
  | { ok: true; event: ActionApplyEvent<I>; entry: ApplyEntry<I> }
  | { ok: false; reason: 'invalid' | 'unknown-action' | 'newer' | 'too-large'; errors: string[] };

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validate an apply that arrived from outside. Checks, in order: the envelope; the type; `source` is a
 * flock app and equals `askedBy.app`; `action` names an apply entry (else 'unknown-action'); `expect`,
 * when given, equals `action` (else 'invalid'); `av` is an integer from 1 up to the entry's version
 * (above it: 'newer'); the event fits `entry.maxBytes` (else 'too-large'); `groupId` is 1 to 100
 * characters when present; then `entry.validate(input)`, with its errors prefixed `input.`. Never throws.
 */
export function validateActionApply(input: unknown, expect?: string): ApplyCheck {
  const env = parseEnvelope(input);
  if (!env.ok) return { ok: false, reason: 'invalid', errors: env.errors };
  const e = input as Record<string, unknown>;
  const bad = (reason: 'invalid' | 'unknown-action' | 'newer' | 'too-large', ...errors: string[]): ApplyCheck => ({ ok: false, reason, errors });

  if (e.type !== EVENT_ACTION_APPLY) return bad('invalid', `type must be ${EVENT_ACTION_APPLY}`);
  if (!isFlockApp(e.source)) return bad('invalid', 'source must be a flock app');
  if (!isRec(e.askedBy) || e.askedBy.kind !== 'app' || !isFlockApp(e.askedBy.app)) return bad('invalid', 'askedBy must be { kind: "app", app }');
  if (e.askedBy.app !== e.source) return bad('invalid', 'source must equal askedBy.app');

  if (typeof e.action !== 'string' || e.action.length === 0) return bad('invalid', 'action missing or not a string');
  const entry = manifestEntry(e.action);
  if (!entry || entry.kind !== 'apply') return bad('unknown-action', `${e.action.slice(0, 100)} is not an apply action`);
  if (expect !== undefined && expect !== e.action) return bad('invalid', `action is ${e.action}, expected ${expect}`);

  if (typeof e.av !== 'number' || !Number.isInteger(e.av) || e.av < 1) return bad('invalid', 'av must be an integer from 1');
  if (e.av > entry.version) return bad('newer', `${e.action} av ${e.av} is newer than this app knows (${entry.version})`);

  const bytes = eventBytes(input);
  if (bytes > entry.maxBytes) return bad('too-large', `event is ${bytes} bytes, the limit is ${entry.maxBytes}`);

  if (e.groupId !== undefined && (typeof e.groupId !== 'string' || e.groupId.length === 0 || e.groupId.length > MAX_ID_LENGTH)) {
    return bad('invalid', `groupId must be 1 to ${MAX_ID_LENGTH} characters`);
  }

  const r = entry.validate(e.input);
  if (!r.ok) return bad('invalid', ...r.errors.map((m) => `input.${m}`));
  return { ok: true, event: input as ActionApplyEvent, entry: entry as ApplyEntry };
}

/**
 * Build an apply. `id` defaults to contentId(JSON.stringify({ action, av, input })): the same content gives
 * the same id, so an unchanged re-send is a duplicate at the receiver. `issuedAt` is not part of the id.
 * `av` is the entry's version and `askedBy` is `{ kind: 'app', app: source }`. Throws on an unknown action
 * (a programming error, not an input error).
 */
export function buildActionApply<I>(o: { action: string; input: I; source: FlockApp; issuedAt: number; groupId?: string; id?: string }): ActionApplyEvent<I> {
  const entry = manifestEntry(o.action);
  if (!entry || entry.kind !== 'apply') throw new Error(`buildActionApply: ${o.action} is not an apply action`);
  const av = entry.version;
  const ev: ActionApplyEvent<I> = {
    v: 1,
    type: EVENT_ACTION_APPLY,
    id: o.id ?? contentId(JSON.stringify({ action: o.action, av, input: o.input })),
    source: o.source,
    issuedAt: o.issuedAt,
    action: o.action,
    av,
    askedBy: { kind: 'app', app: o.source },
    input: o.input,
  };
  if (o.groupId !== undefined) ev.groupId = o.groupId;
  return ev;
}
