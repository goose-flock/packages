import { describe, expect, it } from 'vitest';
import {
  PUBLIC_DEBUG_CERT_SHA256,
  acceptKey,
  checkSender,
  createFlockInbox,
  shownSender,
  type FlockInbox,
  type InboxOutcome,
  type KvLike,
  type PendingEvent,
} from '../src/inbox.js';

const RUNR = 'eu.gooseapps.flock.runr';
const REPR = 'com.repr.app';
const CERT = 'ab'.repeat(32);
const OTHER = 'cd'.repeat(32);
const KNOWN = { [RUNR]: [] as string[], [REPR]: [] as string[] };

/** An in-memory KvLike that holds JSON, like the apps' real key-value tables. */
function memoryKv(): KvLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async get<T>(key: string, fallback: T): Promise<T> {
      await Promise.resolve();
      const raw = data.get(key);
      return raw === undefined ? fallback : (JSON.parse(raw) as T);
    },
    async set(key: string, value: unknown) {
      await Promise.resolve();
      data.set(key, JSON.stringify(value));
    },
    async remove(key: string) {
      await Promise.resolve();
      data.delete(key);
    },
  };
}

const json = (id: string) => JSON.stringify({ v: 1, type: 'x.y', id, source: 'runr', issuedAt: 1 });
const from = (event: string, cert: string | null = CERT, sender: string | null = RUNR, at = 1) => ({ event, sender, cert, at });

function setup(over: { known?: Record<string, string[]>; failOn?: Set<string>; maxHeld?: number } = {}) {
  const kv = memoryKv();
  const handled: { id: string; from: { packageName: string; certSha256: string } }[] = [];
  const inbox: FlockInbox<string> = createFlockInbox<string>({
    kv,
    known: over.known ?? KNOWN,
    maxHeld: over.maxHeld,
    handle: async (ev, f) => {
      const id = (ev as { id: string }).id;
      if (over.failOn?.has(id)) throw new Error('database is locked');
      handled.push({ id, from: f });
      return id;
    },
  });
  return { kv, inbox, handled };
}
const kinds = (rs: InboxOutcome<string>[]) => rs.map((r) => r.kind);

describe('checkSender', () => {
  it('knows a package by name and Play certificate (case-insensitive)', () => {
    const known = { [RUNR]: [CERT] };
    const s = { packageName: RUNR, certSha256: CERT };
    expect(checkSender(s, [], known)).toEqual({ ok: true, how: 'known' });
    expect(checkSender({ ...s, certSha256: CERT.toUpperCase() }, [], known)).toEqual({ ok: true, how: 'known' });
    expect(checkSender(s, [], { [RUNR]: [CERT.toUpperCase()] })).toEqual({ ok: true, how: 'known' });
  });
  it('refuses every other package and a missing or malformed certificate', () => {
    const none = (s: { packageName: string | null; certSha256: string | null }) => checkSender(s, [], KNOWN);
    expect(none({ packageName: 'com.evil.app', certSha256: CERT })).toEqual({ ok: false, reason: 'unknown-sender' });
    expect(none({ packageName: null, certSha256: CERT })).toEqual({ ok: false, reason: 'unknown-sender' });
    expect(none({ packageName: '', certSha256: CERT })).toEqual({ ok: false, reason: 'unknown-sender' });
    expect(none({ packageName: RUNR, certSha256: null })).toEqual({ ok: false, reason: 'no-certificate' });
    expect(none({ packageName: RUNR, certSha256: 'abc' })).toEqual({ ok: false, reason: 'no-certificate' });
  });
  it('a package name that is an Object property is not a known sender', () => {
    for (const packageName of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(checkSender({ packageName, certSha256: CERT }, [], KNOWN)).toEqual({ ok: false, reason: 'unknown-sender' });
    }
  });
  it('asks once for an unknown certificate and remembers the exact certificate', () => {
    const s = { packageName: RUNR, certSha256: CERT };
    expect(checkSender(s, [], KNOWN)).toEqual({ ok: false, reason: 'needs-accept', packageName: RUNR, certSha256: CERT });
    expect(checkSender(s, [acceptKey(RUNR, CERT)], KNOWN)).toEqual({ ok: true, how: 'accepted' });
    expect(checkSender({ ...s, certSha256: OTHER }, [acceptKey(RUNR, CERT)], KNOWN)).toMatchObject({ ok: false, reason: 'needs-accept' });
    // accepting a package does not accept another one with the same certificate
    expect(checkSender({ packageName: REPR, certSha256: CERT }, [acceptKey(RUNR, CERT)], KNOWN)).toMatchObject({ ok: false, reason: 'needs-accept' });
  });
  it('acceptKey is package:certificate in lowercase', () => {
    expect(acceptKey(RUNR, 'AB'.repeat(32))).toBe(`${RUNR}:${CERT}`);
  });
});

describe('the public React Native debug certificate', () => {
  it('is the debug keystore certificate (SHA-256, lowercase hex)', () => {
    expect(PUBLIC_DEBUG_CERT_SHA256).toBe('fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c');
  });
  it('checkSender does not trust it even when someone lists it', () => {
    const known = { [RUNR]: [PUBLIC_DEBUG_CERT_SHA256] };
    const debug = { packageName: RUNR, certSha256: PUBLIC_DEBUG_CERT_SHA256 };
    expect(checkSender(debug, [], known)).toEqual({ ok: false, reason: 'needs-accept', packageName: RUNR, certSha256: PUBLIC_DEBUG_CERT_SHA256 });
    expect(checkSender({ ...debug, certSha256: PUBLIC_DEBUG_CERT_SHA256.toUpperCase() }, [], known)).toMatchObject({ ok: false, reason: 'needs-accept' });
    // the person may still accept that one build, once
    expect(checkSender(debug, [acceptKey(RUNR, PUBLIC_DEBUG_CERT_SHA256)], known)).toEqual({ ok: true, how: 'accepted' });
  });
  it('a debug-signed sender always asks in the inbox', async () => {
    const { inbox, handled } = setup({ known: { [RUNR]: [PUBLIC_DEBUG_CERT_SHA256] } });
    const r = await inbox.receive(from(json('run-1'), PUBLIC_DEBUG_CERT_SHA256));
    expect(r.kind).toBe('needs-accept');
    expect(handled).toEqual([]);
  });
});

describe('createFlockInbox: receive', () => {
  it('refuses another app, an unnamed sender and a sender with no readable certificate, and holds and handles nothing', async () => {
    const { inbox, handled } = setup();
    expect(await inbox.receive(from(json('a'), CERT, 'com.evil.app'))).toEqual({ kind: 'refused', reason: 'unknown-sender' });
    expect(await inbox.receive(from(json('a'), null, null))).toEqual({ kind: 'refused', reason: 'unknown-sender' });
    expect(await inbox.receive(from(json('a'), null))).toEqual({ kind: 'refused', reason: 'no-certificate' });
    expect(await inbox.held()).toEqual([]);
    expect(handled).toEqual([]);
  });

  it('hands an accepted sender straight to handle, with the sender the system reported', async () => {
    const { inbox, kv, handled } = setup();
    await kv.set('flock.accepted', [acceptKey(RUNR, CERT)]);
    expect(await inbox.receive(from(json('run-1'), CERT.toUpperCase()))).toEqual({ kind: 'handled', result: 'run-1' });
    expect(handled).toEqual([{ id: 'run-1', from: { packageName: RUNR, certSha256: CERT } }]);
  });

  it('a trusted sender with a broken event is invalid, not a crash', async () => {
    const { inbox, kv, handled } = setup();
    await kv.set('flock.accepted', [acceptKey(RUNR, CERT)]);
    expect(await inbox.receive(from('{not json'))).toEqual({ kind: 'invalid', errors: ['the event is not JSON'] });
    expect(handled).toEqual([]);
  });

  it('a throw from handle reaches the caller (a retry) and the inbox keeps working', async () => {
    const { inbox, kv, handled } = setup({ failOn: new Set(['bad']) });
    await kv.set('flock.accepted', [acceptKey(RUNR, CERT)]);
    await expect(inbox.receive(from(json('bad')))).rejects.toThrow('database is locked');
    expect(await inbox.receive(from(json('good')))).toMatchObject({ kind: 'handled' });
    expect(handled.map((h) => h.id)).toEqual(['good']);
  });

  it('uses the keys it is given, and the Repr defaults otherwise', async () => {
    const kv = memoryKv();
    const inbox = createFlockInbox({ kv, known: KNOWN, handle: async () => 1, keys: { accepted: 'a.k', pending: 'p.k' } });
    await inbox.receive(from(json('a')));
    expect([...kv.data.keys()]).toEqual(['p.k']);
    await inbox.accept();
    expect([...kv.data.keys()]).toEqual(['a.k']);
    const d = setup();
    await d.inbox.receive(from(json('a')));
    expect([...d.kv.data.keys()]).toEqual(['flock.pending']);
  });
});

describe('createFlockInbox: hold, accept, decline', () => {
  it('holds the first event from an unknown build until the person accepts, then handles it and trusts the build', async () => {
    const { inbox, kv, handled } = setup();
    const r = await inbox.receive(from(json('run-1'), CERT, RUNR, 1000));
    expect(r.kind).toBe('needs-accept');
    expect(handled).toEqual([]);
    expect(await inbox.held()).toMatchObject([{ packageName: RUNR, certSha256: CERT, at: 1000 }]);

    expect(kinds(await inbox.accept())).toEqual(['handled']);
    expect(handled.map((h) => h.id)).toEqual(['run-1']);
    expect(await inbox.held()).toEqual([]);
    expect(await kv.get('flock.accepted', [])).toEqual([acceptKey(RUNR, CERT)]);
    expect(kv.data.has('flock.pending')).toBe(false);

    // the next event from the same build goes straight in
    expect(await inbox.receive(from(json('run-2')))).toMatchObject({ kind: 'handled' });
    expect(handled.map((h) => h.id)).toEqual(['run-1', 'run-2']);
  });

  it('declining drops the held event and asks again next time', async () => {
    const { inbox, kv, handled } = setup();
    await inbox.receive(from(json('run-1')));
    await inbox.decline();
    expect(await inbox.accept()).toEqual([]);
    expect(await inbox.held()).toEqual([]);
    expect(await kv.get('flock.pending', null)).toBeNull();
    expect((await inbox.receive(from(json('run-1')))).kind).toBe('needs-accept');
    expect(handled).toEqual([]);
  });

  it('keeps every event that arrives before the person answers, and one Accept takes them all in, oldest first', async () => {
    const { inbox, handled } = setup();
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1000));
    const second = await inbox.receive(from(json('run-2'), CERT, RUNR, 2000));
    const third = await inbox.receive(from(json('run-3'), CERT, RUNR, 3000));
    expect(third.kind).toBe('needs-accept');
    expect(second.kind === 'needs-accept' && second.held.map((h) => h.at)).toEqual([1000, 2000]);
    expect((await inbox.held()).map((h) => h.at)).toEqual([1000, 2000, 3000]);
    expect(handled).toEqual([]);
    expect(kinds(await inbox.accept())).toEqual(['handled', 'handled', 'handled']);
    expect(handled.map((h) => h.id)).toEqual(['run-1', 'run-2', 'run-3']);
    expect(await inbox.held()).toEqual([]);
  });

  it('holds the same event once, and at most maxHeld (the newest)', async () => {
    const { inbox } = setup();
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1));
    await inbox.receive(from(json('run-1'), CERT, RUNR, 2));
    expect(await inbox.held()).toHaveLength(1);
    for (let i = 2; i <= 25; i++) await inbox.receive(from(json(`run-${i}`), CERT, RUNR, i * 10));
    const held = await inbox.held();
    expect(held).toHaveLength(20);
    expect(held[0]!.eventJson).toBe(json('run-6'));
    expect(held[19]!.eventJson).toBe(json('run-25'));
    const small = setup({ maxHeld: 2 });
    for (let i = 1; i <= 4; i++) await small.inbox.receive(from(json(`e${i}`), CERT, RUNR, i));
    expect((await small.inbox.held()).map((h) => h.eventJson)).toEqual([json('e3'), json('e4')]);
  });

  it('"Not now" without a sender drops all held events', async () => {
    const { inbox, handled } = setup();
    await inbox.receive(from(json('run-1')));
    await inbox.receive(from(json('run-2')));
    await inbox.decline();
    expect(await inbox.held()).toEqual([]);
    expect(handled).toEqual([]);
  });

  it('reads the single value an older build stored, and ignores junk', async () => {
    const { inbox, kv, handled } = setup();
    const old: PendingEvent = { eventJson: json('run-1'), packageName: RUNR, certSha256: CERT, at: 5 };
    await kv.set('flock.pending', old);
    expect(await inbox.held()).toEqual([old]);
    await kv.set('flock.pending', [old, { nope: true }, 7, null]);
    expect(await inbox.held()).toEqual([old]);
    await kv.set('flock.pending', 'garbage');
    expect(await inbox.held()).toEqual([]);
    await kv.set('flock.pending', [old]);
    expect(kinds(await inbox.accept())).toEqual(['handled']);
    expect(handled.map((h) => h.id)).toEqual(['run-1']);
  });

  it('survives an unreadable accepted list', async () => {
    const { inbox, kv } = setup();
    await kv.set('flock.accepted', 'garbage');
    expect((await inbox.receive(from(json('a')))).kind).toBe('needs-accept');
    await inbox.accept();
    expect(await kv.get('flock.accepted', [])).toEqual([acceptKey(RUNR, CERT)]);
  });

  it('Accept stores only the certificate of the sender the question showed, and keeps the other held', async () => {
    const { inbox, kv, handled } = setup();
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1000));
    await inbox.receive(from(json('run-2'), OTHER, RUNR, 2000));
    const held = await inbox.held();
    expect(shownSender(held)).toEqual({ packageName: RUNR, certSha256: OTHER });
    expect(kinds(await inbox.accept(shownSender(held)))).toEqual(['handled']);
    expect(await kv.get('flock.accepted', [])).toEqual([acceptKey(RUNR, OTHER)]);
    expect((await inbox.held()).map((h) => h.certSha256)).toEqual([CERT]); // the first sender asks again
    expect(handled.map((h) => h.id)).toEqual(['run-2']);
  });

  it('"Not now" drops only the shown sender\'s events; null drops nothing', async () => {
    const { inbox } = setup();
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1000));
    await inbox.receive(from(json('run-2'), OTHER, RUNR, 2000));
    await inbox.decline({ packageName: RUNR, certSha256: OTHER });
    expect((await inbox.held()).map((h) => h.certSha256)).toEqual([CERT]);
    await inbox.decline(null);
    expect(await inbox.held()).toHaveLength(1);
  });

  it('shownSender is the newest held event\'s sender, or null', () => {
    expect(shownSender([])).toBeNull();
    const a: PendingEvent = { eventJson: '1', packageName: RUNR, certSha256: CERT, at: 1 };
    const b: PendingEvent = { eventJson: '2', packageName: REPR, certSha256: OTHER, at: 2 };
    expect(shownSender([a, b])).toEqual({ packageName: REPR, certSha256: OTHER });
  });

  it('an Accept that overlaps a receive loses no event: it is handled or still held, never gone', async () => {
    const { inbox, kv, handled } = setup();
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1000));
    const accepting = inbox.accept();
    const arriving = inbox.receive(from(json('run-2'), CERT, RUNR, 2000));
    await Promise.all([accepting, arriving]);
    const held = await inbox.held();
    expect(handled.length + held.length).toBe(2);
    expect(await kv.get('flock.accepted', [])).toEqual([acceptKey(RUNR, CERT)]);
  });

  it('an event of the accepted sender that was held a moment before is taken in by the same Accept', async () => {
    const { inbox, handled } = setup();
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1000));
    await inbox.receive(from(json('run-2'), CERT, RUNR, 2000));
    await inbox.accept();
    expect(handled.map((h) => h.id)).toEqual(['run-1', 'run-2']);
    expect(await inbox.held()).toEqual([]);
  });

  it('never remembers or handles a held entry from a package the app does not know', async () => {
    const { inbox, kv, handled } = setup();
    await kv.set('flock.pending', [{ eventJson: json('run-1'), packageName: 'com.evil.app', certSha256: CERT, at: 1 }]);
    expect(await inbox.accept()).toEqual([]);
    expect(await kv.get('flock.accepted', [])).toEqual([]);
    expect(await inbox.held()).toEqual([]); // dropped
    expect(handled).toEqual([]);
  });

  it('a held event that is not JSON comes back invalid at Accept and leaves the list', async () => {
    const { inbox } = setup();
    await inbox.receive(from('{broken'));
    expect(await inbox.accept()).toEqual([{ kind: 'invalid', errors: ['the event is not JSON'] }]);
    expect(await inbox.held()).toEqual([]);
  });

  it('a throw while handling a held event at Accept keeps that event held, and the next Accept handles it', async () => {
    const failOn = new Set(['run-2']);
    const { inbox, handled } = setup({ failOn });
    await inbox.receive(from(json('run-1'), CERT, RUNR, 1));
    await inbox.receive(from(json('run-2'), CERT, RUNR, 2));
    await expect(inbox.accept()).rejects.toThrow('database is locked');
    expect(handled.map((h) => h.id)).toEqual(['run-1']);
    expect((await inbox.held()).map((h) => h.eventJson)).toEqual([json('run-2')]);
    failOn.clear();
    expect(kinds(await inbox.accept())).toEqual(['handled']);
    expect(handled.map((h) => h.id)).toEqual(['run-1', 'run-2']);
    expect(await inbox.held()).toEqual([]);
  });

  it('Accept with nothing held does nothing', async () => {
    const { inbox, kv } = setup();
    expect(await inbox.accept()).toEqual([]);
    expect(await inbox.accept({ packageName: RUNR, certSha256: CERT })).toEqual([]);
    expect(kv.data.size).toBe(0);
  });

  it('two accepted packages are kept apart', async () => {
    const { inbox, handled } = setup();
    await inbox.receive(from(json('r-1'), CERT, RUNR, 1));
    await inbox.receive(from(json('p-1'), CERT, REPR, 2));
    expect(kinds(await inbox.accept({ packageName: RUNR, certSha256: CERT }))).toEqual(['handled']);
    expect(handled.map((h) => h.from.packageName)).toEqual([RUNR]);
    expect((await inbox.held()).map((h) => h.packageName)).toEqual([REPR]);
  });
});
