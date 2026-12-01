// SPDX-License-Identifier: Apache-2.0

/**
 * The action manifest: what each app tells or lets others do, as data. One entry per notify event or
 * apply verb. Entries carry the facts an assistant or a consent screen needs later (tier, undo, data
 * categories) and the validator for what arrives.
 */
import type { FlockApp } from './apps.js';
import { MAX_EVENT_BYTES, type FlockEnvelope, type Validated } from './envelope.js';
import { ACTION_PANTRI_ADD_ITEMS, validatePantriAddItems } from './pantri.js';
import { EVENT_MEAL_COOKED, validateMealCooked } from './recpy.js';
import { EVENT_SESSION_FINISHED, validateSessionFinished } from './repr.js';
import { EVENT_RUN_COMPLETED, EVENT_RUN_PLANNED, validateRunCompleted, validateRunPlanned } from './runr.js';

export type ActionKind = 'notify' | 'read' | 'propose' | 'apply';
/** 0 read, 1 small and undoable, 2 changes a plan, 3 leaves the phone or cannot be undone. Fixed here; a model never changes it. */
export type ActionTier = 0 | 1 | 2 | 3;
export type UndoKind = 'none' | 'inverse' | 'restore';
/** Where an entry may be used. Today 'app' only (app to app); later doors, the hub, MCP and App Functions. */
export type Surface = 'app' | 'door' | 'hub' | 'mcp' | 'appfunctions';
/** Data categories, for consent rows and assistant scopes later. */
export type DataCategory = 'training' | 'runs' | 'nutrition' | 'recipes' | 'meal_plan' | 'lists' | 'stock';

/** A validator result for anything that is not a whole event. */
export type Checked<T> = { ok: true; value: T } | { ok: false; errors: string[] };

interface EntryBase<T> {
  /** `${app}.${verb}` or, for notify, the event type. Lowercase letters, `_` and `.`; unique. */
  name: string;
  /** The owning app: the sender of a notify, the app that applies an apply. */
  app: FlockApp;
  verb: string;
  /** Contract version, an integer from 1. */
  version: number;
  kind: ActionKind;
  tier: ActionTier;
  undo: UndoKind;
  /** One plain sentence. Later the tool description. */
  summary: string;
  /** At most MAX_EVENT_BYTES; the whole event's size, envelope included. */
  maxBytes: number;
  reads: readonly DataCategory[];
  writes: readonly DataCategory[];
  surfaces: readonly Surface[];
  /** Never throws; lists every problem. Notify: the whole event. Apply: the `input` only. */
  validate(input: unknown): Checked<T>;
}

export interface NotifyEntry<E extends FlockEnvelope = FlockEnvelope> extends EntryBase<E> {
  kind: 'notify';
  tier: 0;
  undo: 'none';
  /** The apps that receive it (documentation and plugin config checks). */
  to: readonly FlockApp[];
}

export interface ApplyEntry<I = unknown> extends EntryBase<I> {
  kind: 'apply';
}

// 'read' and 'propose' are declared kinds only; no entry uses them yet.
export type ManifestEntry = NotifyEntry<any> | ApplyEntry<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Turn a whole-event validator into an entry validator. */
function whole<E>(fn: (input: unknown) => Validated<E>): (input: unknown) => Checked<E> {
  return (input) => {
    const r = fn(input);
    return r.ok ? { ok: true, value: r.event } : { ok: false, errors: r.errors };
  };
}

export const MANIFEST: readonly ManifestEntry[] = [
  {
    name: EVENT_SESSION_FINISHED,
    app: 'repr',
    verb: 'session.finished',
    version: 1,
    kind: 'notify',
    tier: 0,
    undo: 'none',
    summary: 'A training session finished (so Nibbl can raise the day\'s target)',
    maxBytes: MAX_EVENT_BYTES,
    reads: [],
    writes: ['training'],
    surfaces: ['app'],
    to: ['nibbl'],
    validate: whole(validateSessionFinished),
  },
  {
    name: EVENT_RUN_COMPLETED,
    app: 'runr',
    verb: 'run.completed',
    version: 1,
    kind: 'notify',
    tier: 0,
    undo: 'none',
    summary: 'A run was recorded, with its splits',
    maxBytes: MAX_EVENT_BYTES,
    reads: [],
    writes: ['runs'],
    surfaces: ['app'],
    to: ['repr', 'nibbl'],
    validate: whole(validateRunCompleted),
  },
  {
    name: EVENT_RUN_PLANNED,
    app: 'repr',
    verb: 'run.planned',
    version: 1,
    kind: 'notify',
    tier: 0,
    undo: 'none',
    summary: 'Repr planned a run for Runr to start',
    maxBytes: MAX_EVENT_BYTES,
    reads: [],
    writes: ['training'],
    surfaces: ['app'],
    to: ['runr'],
    validate: whole(validateRunPlanned),
  },
  {
    name: EVENT_MEAL_COOKED,
    app: 'recpy',
    verb: 'meal_cooked',
    version: 1,
    kind: 'notify',
    tier: 0,
    undo: 'none',
    summary: 'A meal was cooked, with its macro estimate and range',
    maxBytes: MAX_EVENT_BYTES,
    reads: [],
    writes: ['nutrition'],
    surfaces: ['app'],
    to: ['nibbl'],
    validate: whole(validateMealCooked),
  },
  {
    name: ACTION_PANTRI_ADD_ITEMS,
    app: 'pantri',
    verb: 'add_items',
    version: 1,
    kind: 'apply',
    tier: 1,
    // Becomes 'inverse' when the journal and Undo arrive (metadata only, no wire change).
    undo: 'none',
    summary: 'Add items to a Pantri shopping list',
    maxBytes: MAX_EVENT_BYTES,
    reads: ['stock'],
    writes: ['lists'],
    surfaces: ['app'],
    validate: validatePantriAddItems,
  },
];

/** The entry with this name, if any. */
export function manifestEntry(name: string): ManifestEntry | undefined {
  return MANIFEST.find((e) => e.name === name);
}
