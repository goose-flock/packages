// SPDX-License-Identifier: Apache-2.0

/**
 * The shared JavaScript half of receiving: draining the native inbox without losing an event, and deciding who may hand the
 * app something (the sender check, the one-time "accept this build" hold). It imports nothing from React Native or Expo, so
 * an app's tests can run it in plain Node.
 *
 * `drainInbox` enforces the crash rules of the README ("Draining the inbox"). `createFlockInbox` is the trust half; its
 * behaviour is Repr's original `src/flock/inbox.ts` and `trust.ts`, moved here so Repr, Nibbl and Pantri share one copy.
 */
import type { InboxEntry } from './index.js';

// ---------------------------------------------------------------- draining

/** An entry that has been handed to JS more often than this is a poison entry: it is acked without being handled. */
export const MAX_PEEKS = 5;

export interface InboxSource {
  peekInbox(): InboxEntry[];
  ack(ids: string[]): number;
}

/** 'done': the effect is committed, ack it. 'retry': leave it for the next drain. */
export type EntryOutcome = 'done' | 'retry';

export interface DrainReport {
  /** Entries handled and acked. */
  done: number;
  /** Entries left in the queue for the next drain: the one that stopped the pass (the handler asked, or threw, or the ack failed) and every entry behind it. */
  retry: number;
  /** Poison entries: acked without being handled. */
  dropped: InboxEntry[];
}

// One drain at a time per process: a second call waits for the first and then peeks again.
let chain: Promise<unknown> = Promise.resolve();

const isEntry = (e: unknown): e is InboxEntry => typeof e === 'object' && e !== null && typeof (e as InboxEntry).id === 'string' && (e as InboxEntry).id.length > 0;

async function drainOnce(
  source: InboxSource,
  handle: (entry: InboxEntry) => Promise<EntryOutcome>,
  maxPeeks: number,
  onDrop?: (entry: InboxEntry) => void | Promise<void>,
): Promise<DrainReport> {
  const report: DrainReport = { done: 0, retry: 0, dropped: [] };
  let peeked: InboxEntry[];
  try {
    const list = source.peekInbox();
    peeked = Array.isArray(list) ? list.filter(isEntry) : [];
  } catch {
    return report;
  }
  // Rule 7: only ids this peek returned are ever acked.
  const mine = new Set(peeked.map((e) => e.id));
  const ack = (id: string): boolean => {
    if (!mine.has(id)) return false;
    try {
      source.ack([id]);
      return true;
    } catch {
      return false;
    }
  };
  for (const [i, entry] of peeked.entries()) {
    // Head of line: entries are handled in order and the pass stops at the first one that has to stay. The ones behind it wait for
    // the next drain, so each is handled at most once per successful pass and the order is kept.
    const stay = () => {
      report.retry = peeked.length - i; // this entry and everything behind it are still in the queue
    };
    // Poison counts time at the head, not time in the queue: the native store adds 1 to `peeks` only for the oldest entry of a
    // peek, so an entry that waited behind a stuck head is never mistaken for poison when it reaches the head.
    if (i === 0 && entry.peeks > maxPeeks) {
      // Rule 4: a poison entry (the head of the queue, peeked too often) ends. Record it first; a failing recorder must not keep the entry alive.
      try {
        await onDrop?.(entry);
      } catch {
        // the entry is acked anyway
      }
      if (ack(entry.id)) {
        report.dropped.push(entry);
        continue;
      }
      stay();
      break;
    }
    let outcome: EntryOutcome;
    try {
      outcome = await handle(entry);
    } catch {
      outcome = 'retry'; // a thrown handler (a database error) is a retry
    }
    // Rule 1: the ack follows each entry at once, only after its effect is committed.
    if (outcome === 'done' && ack(entry.id)) {
      report.done++;
      continue;
    }
    stay();
    break;
  }
  return report;
}

/**
 * Drain the native inbox, one entry at a time: peek, handle, commit, ack (rules 1, 3, 4, 5 and 7 of the README).
 *
 * - `handle` resolves 'done' for every final outcome (applied, duplicate, ignored, invalid, refused, "newer", held for
 *   accept) and 'retry' for a transient failure. A throw from `handle` counts as 'retry'.
 * - Head of line: the pass stops at the first entry whose outcome is 'retry'; the entries behind it wait for the next drain.
 * - The oldest entry, when it has `peeks > maxPeeks` (default MAX_PEEKS), is acked without being handled and passed to `onDrop`.
 * - Calls are serialised per process: a second call waits for the first, then peeks again.
 * - Never throws.
 */
export function drainInbox(
  source: InboxSource,
  handle: (entry: InboxEntry) => Promise<EntryOutcome>,
  o?: { maxPeeks?: number; onDrop?: (entry: InboxEntry) => void | Promise<void> },
): Promise<DrainReport> {
  const run = chain.then(() => drainOnce(source, handle, o?.maxPeeks ?? MAX_PEEKS, o?.onDrop));
  chain = run.catch(() => undefined);
  return run.catch(() => ({ done: 0, retry: 0, dropped: [] }));
}

// ---------------------------------------------------------------- trust

/**
 * Who may hand an app an event: the sender's package must be one the app lists in `known`, and its signing certificate must be
 * one of that package's Play certificates, or one the person accepted once ("Accept ... from this build?", for a build made from
 * source). Pure. The provider reads the caller (calling uid, its one package, the SHA-256 of its signing certificate) and
 * stores the event; it decides nothing. This decides.
 *
 * The public React Native debug certificate (the same key signs every flock app built from source, and any stranger's debug
 * build) is never trusted here: `checkSender` ignores it even if someone lists it, so a debug-signed sender is always "accept
 * once". It matches the plugin's refusal to list it in `knownCerts`.
 */
export interface Sender {
  /** The calling package as the system reports it (the provider's Binder uid, one package). Null when unknown; a caller never names itself. */
  packageName: string | null;
  /** SHA-256 of the sender's signing certificate, lowercase hex. Null when the sender has several signers or none can be read. */
  certSha256: string | null;
}

/** SHA-256 of the public React Native debug keystore's certificate (android/app/debug.keystore, in all five flock apps). Equal to the plugin's constant (a test compares). Never trusted. */
export const PUBLIC_DEBUG_CERT_SHA256 = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';

/** The packages an app accepts from, each with its Play signing certificates (SHA-256, lowercase hex). An empty list is normal until Play exists. */
export type KnownCerts = Readonly<Record<string, readonly string[]>>;

export type Trust =
  | { ok: true; how: 'known' | 'accepted' }
  | { ok: false; reason: 'unknown-sender' | 'no-certificate' }
  | { ok: false; reason: 'needs-accept'; packageName: string; certSha256: string };

const HEX64 = /^[0-9a-f]{64}$/;
const has = (known: KnownCerts, pkg: string): boolean => Object.prototype.hasOwnProperty.call(known, pkg);

/** What "accepted once" stores: the package and the exact certificate, so a rebuilt (re-signed) app asks again. */
export const acceptKey = (packageName: string, certSha256: string): string => `${packageName}:${certSha256.toLowerCase()}`;

export function checkSender(sender: Sender, accepted: readonly string[], known: KnownCerts): Trust {
  const pkg = sender.packageName;
  if (!pkg || !has(known, pkg)) return { ok: false, reason: 'unknown-sender' };
  const cert = sender.certSha256?.toLowerCase() ?? null;
  if (!cert || !HEX64.test(cert)) return { ok: false, reason: 'no-certificate' };
  if (cert !== PUBLIC_DEBUG_CERT_SHA256 && known[pkg]!.some((c) => c.toLowerCase() === cert)) return { ok: true, how: 'known' };
  if (accepted.includes(acceptKey(pkg, cert))) return { ok: true, how: 'accepted' };
  return { ok: false, reason: 'needs-accept', packageName: pkg, certSha256: cert };
}

// ---------------------------------------------------------------- held events and accept once

/** The app's small key-value store (Repr's `repos.kv`, Nibbl's `repos.local`, Pantri's `repos.local`). */
export interface KvLike {
  get<T>(key: string, fallback: T): Promise<T>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

/** A held event: raw text, so nothing is trusted before it is validated at acceptance time. */
export interface PendingEvent {
  eventJson: string;
  packageName: string;
  certSha256: string;
  at: number;
}

/** The sender Accept and "Not now" are about: the newest held event's (the one the question was last asked for). */
export interface ShownSender {
  packageName: string;
  certSha256: string;
}

export function shownSender(held: readonly PendingEvent[]): ShownSender | null {
  const h = held[held.length - 1];
  return h ? { packageName: h.packageName, certSha256: h.certSha256 } : null;
}

export type InboxOutcome<R> =
  | { kind: 'handled'; result: R }
  | { kind: 'refused'; reason: 'unknown-sender' | 'no-certificate' }
  | { kind: 'needs-accept'; held: PendingEvent[] }
  | { kind: 'invalid'; errors: string[] }; // not JSON

export interface FlockInbox<R> {
  /**
   * Trust check, then hold (needs-accept) or parse and hand to `handle`. A throw from `handle` propagates (a retry). `handle`
   * runs inside the inbox's one-at-a-time queue, so it must not call back into this inbox.
   */
  receive(entry: Pick<InboxEntry, 'event' | 'sender' | 'cert' | 'at'>): Promise<InboxOutcome<R>>;
  /**
   * The person said yes to `shown` (default: the newest held sender): remember it, then hand its held events to `handle`,
   * oldest first, one at a time. A held event leaves the list only after `handle` returned for it, so a throw or a kill leaves
   * it held (the next Accept handles it again).
   */
  accept(shown?: ShownSender | null): Promise<InboxOutcome<R>[]>;
  /** "Not now": drop that sender's held events (undefined: all of them; null: none, no question was showing). */
  decline(shown?: ShownSender | null): Promise<void>;
  /** The held events, oldest first. An old single value reads as a list of one; anything unreadable is dropped. */
  held(): Promise<PendingEvent[]>;
}

const isPending = (v: unknown): v is PendingEvent => {
  const o = v as Partial<PendingEvent> | null;
  return !!o && typeof o === 'object' && typeof o.eventJson === 'string' && typeof o.packageName === 'string' && typeof o.certSha256 === 'string' && typeof o.at === 'number';
};

const sameEntry = (a: PendingEvent, b: PendingEvent): boolean =>
  a.eventJson === b.eventJson && a.packageName === b.packageName && a.certSha256 === b.certSha256 && a.at === b.at;

const isShown = (h: PendingEvent, s: ShownSender): boolean => h.packageName === s.packageName && h.certSha256 === s.certSha256;

/** Parse JSON that came in an entry; undefined for anything that is not JSON. */
function parse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

/**
 * Held events live in kv under `keys.pending` as a list (at most `maxHeld`, the newest kept: with quiet sends several events can
 * arrive before the person answers) and the accepted senders under `keys.accepted`. Accept trusts a package plus a certificate,
 * not a build: every build signed with the same certificate is trusted from then on. Only packages in `known` are remembered; a
 * held entry for any other package is dropped.
 */
export function createFlockInbox<R>(o: {
  kv: KvLike;
  known: KnownCerts;
  handle: (event: unknown, from: { packageName: string; certSha256: string }) => Promise<R>;
  /** Defaults 'flock.accepted' and 'flock.pending' (Repr's existing keys, so Repr needs no data migration). */
  keys?: { accepted: string; pending: string };
  /** Default 20; over it the oldest held events are dropped. */
  maxHeld?: number;
}): FlockInbox<R> {
  const { kv, known, handle } = o;
  const keyAccepted = o.keys?.accepted ?? 'flock.accepted';
  const keyPending = o.keys?.pending ?? 'flock.pending';
  const maxHeld = o.maxHeld ?? 20;

  // One writer at a time: a drain holding an event, an Accept and a "Not now" never read and write the lists over each other.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };

  const readHeld = async (): Promise<PendingEvent[]> => {
    const raw = await kv.get<unknown>(keyPending, []);
    return (Array.isArray(raw) ? raw : [raw]).filter(isPending);
  };
  const readAccepted = async (): Promise<string[]> => {
    const raw = await kv.get<unknown>(keyAccepted, []);
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  };
  const writeHeld = async (list: PendingEvent[]): Promise<void> => {
    if (list.length) await kv.set(keyPending, list);
    else await kv.remove(keyPending);
  };

  const run = async (eventJson: string, from: { packageName: string; certSha256: string }): Promise<InboxOutcome<R>> => {
    const input = parse(eventJson);
    if (input === undefined) return { kind: 'invalid', errors: ['the event is not JSON'] };
    return { kind: 'handled', result: await handle(input, from) };
  };

  return {
    held: () => serial(readHeld),

    receive(entry) {
      return serial(async (): Promise<InboxOutcome<R>> => {
        const trust = checkSender({ packageName: entry.sender, certSha256: entry.cert }, await readAccepted(), known);
        if (!trust.ok) {
          if (trust.reason !== 'needs-accept') return { kind: 'refused', reason: trust.reason };
          const held = await readHeld();
          const hold: PendingEvent = { eventJson: entry.event, packageName: trust.packageName, certSha256: trust.certSha256, at: entry.at };
          // the same event twice (a re-send) is held once
          const next = held.some((h) => h.eventJson === hold.eventJson && h.packageName === hold.packageName && h.certSha256 === hold.certSha256) ? held : [...held, hold].slice(-maxHeld);
          if (next !== held) await kv.set(keyPending, next);
          return { kind: 'needs-accept', held: next };
        }
        // trust.ok: both are set and the certificate is valid hex
        return run(entry.event, { packageName: entry.sender!, certSha256: entry.cert!.toLowerCase() });
      });
    },

    async accept(shown) {
      // Step 1: remember the sender (when it is a known package) and find out whose held events to take in.
      const who = await serial(async () => {
        const held = await readHeld();
        const w = shown === undefined ? shownSender(held) : shown;
        if (!w || !held.some((h) => isShown(h, w))) return null;
        if (has(known, w.packageName)) {
          const accepted = await readAccepted();
          const key = acceptKey(w.packageName, w.certSha256);
          if (!accepted.includes(key)) await kv.set(keyAccepted, [...accepted, key]);
        } else {
          await writeHeld(held.filter((h) => !isShown(h, w))); // a package the app does not know: dropped, never remembered
          return null;
        }
        return w;
      });
      if (!who) return [];
      // Step 2: one held event at a time, oldest first. It leaves the list only after `handle` returned for it. The list is read
      // again each time, so an event of this sender that was held meanwhile is taken in too.
      const results: InboxOutcome<R>[] = [];
      for (;;) {
        const next = await serial(async () => {
          const mine = (await readHeld()).find((h) => isShown(h, who));
          if (!mine) return null;
          const outcome = await run(mine.eventJson, { packageName: mine.packageName, certSha256: mine.certSha256 });
          await writeHeld((await readHeld()).filter((h) => !sameEntry(h, mine)));
          return outcome;
        });
        if (!next) break;
        results.push(next);
      }
      return results;
    },

    decline(shown) {
      return serial(async () => {
        if (shown === null) return; // no question was showing: nothing was answered
        if (shown === undefined) {
          await kv.remove(keyPending);
          return;
        }
        await writeHeld((await readHeld()).filter((h) => !isShown(h, shown)));
      });
    },
  };
}
