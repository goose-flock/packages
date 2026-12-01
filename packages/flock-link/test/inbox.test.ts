import { describe, expect, it } from 'vitest';
import { drainInbox, MAX_PEEKS, type InboxSource } from '../src/inbox.js';
import type { InboxEntry } from '../src/index.js';

/** Mimics FlockLinkStore.kt: ids, `peeks` counted on every peek for the oldest entry only, ack removes, entries that arrive later are not in an earlier peek. */
class FakeStore implements InboxSource {
  entries: InboxEntry[] = [];
  private n = 0;
  log: string[] = [];
  peekCalls = 0;
  /** Process death: nothing after it reaches the file. */
  dead = false;
  append(event: string, extra: Partial<InboxEntry> = {}): InboxEntry {
    const e: InboxEntry = { id: `id-${++this.n}`, event, sender: 'eu.gooseapps.flock.runr', cert: 'ab'.repeat(32), at: this.n, peeks: 0, ...extra };
    this.entries.push(e);
    return e;
  }
  peekInbox(): InboxEntry[] {
    this.peekCalls++;
    if (this.entries[0]) this.entries[0].peeks++;
    return this.entries.map((e) => ({ ...e }));
  }
  ack(ids: string[]): number {
    this.log.push(`ack ${ids.join(',')}`);
    if (this.dead) return 0;
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => !ids.includes(e.id));
    return before - this.entries.length;
  }
  ids = () => this.entries.map((e) => e.id);
}

const done = async () => 'done' as const;

describe('drainInbox', () => {
  it('hands entries over oldest first and acks each one at once, after its handler', async () => {
    const s = new FakeStore();
    s.append('a');
    s.append('b');
    s.append('c');
    const log: string[] = [];
    const r = await drainInbox(s, async (e) => {
      log.push(`handle ${e.event}`);
      s.log.push(`handled ${e.event}`);
      return 'done';
    });
    expect(r).toEqual({ done: 3, retry: 0, dropped: [] });
    expect(log).toEqual(['handle a', 'handle b', 'handle c']);
    expect(s.log).toEqual(['handled a', 'ack id-1', 'handled b', 'ack id-2', 'handled c', 'ack id-3']);
    expect(s.entries).toEqual([]);
  });

  it('an empty inbox is a no-op', async () => {
    const s = new FakeStore();
    expect(await drainInbox(s, done)).toEqual({ done: 0, retry: 0, dropped: [] });
    expect(s.log).toEqual([]);
  });

  it('retry leaves the entry, and the next drain sees it again with peeks counted', async () => {
    const s = new FakeStore();
    s.append('a');
    s.append('b');
    const seen: number[] = [];
    const r1 = await drainInbox(s, async (e) => (e.event === 'a' ? 'retry' : 'done'));
    expect(r1).toEqual({ done: 0, retry: 2, dropped: [] });
    expect(s.ids()).toEqual(['id-1', 'id-2']);
    const r2 = await drainInbox(s, async (e) => {
      seen.push(e.peeks);
      return 'done';
    });
    expect(seen).toEqual([2, 0]); // only the head is counted: b waited behind a and was never peeked as the head
    expect(r2.done).toBe(2);
    expect(s.entries).toEqual([]);
  });

  it('a throwing handler is a retry: the entry stays, the pass stops there, nothing escapes', async () => {
    const s = new FakeStore();
    s.append('boom');
    s.append('ok');
    const handled: string[] = [];
    const r = await drainInbox(s, async (e) => {
      handled.push(e.event);
      if (e.event === 'boom') throw new Error('database is locked');
      return 'done';
    });
    expect(r).toEqual({ done: 0, retry: 2, dropped: [] });
    expect(handled).toEqual(['boom']); // 'ok' waits for the next drain
    expect(s.ids()).toEqual(['id-1', 'id-2']);
  });

  it('head of line: the pass stops at the first retry, the entries before it are acked and the ones behind it wait', async () => {
    const s = new FakeStore();
    for (const e of ['a', 'b', 'c', 'd']) s.append(e);
    const handled: string[] = [];
    let stuck = true;
    const handle = async (e: InboxEntry) => {
      handled.push(e.event);
      return e.event === 'b' && stuck ? ('retry' as const) : ('done' as const);
    };
    const r1 = await drainInbox(s, handle);
    expect(r1).toEqual({ done: 1, retry: 3, dropped: [] }); // b, c and d are counted
    expect(handled).toEqual(['a', 'b']);
    expect(s.ids()).toEqual(['id-2', 'id-3', 'id-4']);
    stuck = false;
    const r2 = await drainInbox(s, handle);
    expect(r2).toEqual({ done: 3, retry: 0, dropped: [] });
    expect(handled).toEqual(['a', 'b', 'b', 'c', 'd']); // c and d were handled once each
  });

  it('an entry that waited behind a stuck head is not poison when it reaches the head', async () => {
    const s = new FakeStore();
    s.append('stuck');
    s.append('waiting');
    // the head is retried many times (the store counts only the head); the entry behind it is never counted
    for (let i = 0; i < MAX_PEEKS - 1; i++) await drainInbox(s, async (e) => (e.event === 'stuck' ? 'retry' : 'done'));
    expect(s.entries.map((e) => e.peeks)).toEqual([MAX_PEEKS - 1, 0]);
    // the head finally succeeds; the other one is handled in the same pass with no poison check (it was never counted)
    const dropped: string[] = [];
    const handled: string[] = [];
    await drainInbox(
      s,
      async (e) => {
        handled.push(e.event);
        return 'done';
      },
      { onDrop: (e) => void dropped.push(e.event) },
    );
    expect(dropped).toEqual([]);
    expect(handled).toEqual(['stuck', 'waiting']);
    expect(s.entries).toEqual([]);
  });

  it('an entry handled more than MAX_PEEKS times is dropped: acked unhandled and passed to onDrop', async () => {
    expect(MAX_PEEKS).toBe(5);
    const s = new FakeStore();
    s.append('poison');
    let handled = 0;
    const handle = async () => {
      handled++;
      return 'retry' as const;
    };
    for (let i = 1; i <= MAX_PEEKS; i++) {
      const r = await drainInbox(s, handle);
      expect(r).toEqual({ done: 0, retry: 1, dropped: [] });
    }
    expect(handled).toBe(5);
    expect(s.entries[0]!.peeks).toBe(5);
    const dropped: InboxEntry[] = [];
    const last = await drainInbox(s, handle, { onDrop: (e) => void dropped.push(e) });
    expect(handled).toBe(5); // not handled a sixth time
    expect(last.dropped.map((e) => e.id)).toEqual(['id-1']);
    expect(dropped.map((e) => e.id)).toEqual(['id-1']);
    expect(dropped[0]!.peeks).toBe(6);
    expect(s.entries).toEqual([]);
  });

  it('a kill loop ends: an entry that crashes the process each time is dropped after the peeks run out', async () => {
    const s = new FakeStore();
    s.append('crashes the app');
    let handled = 0;
    // Each "process" peeks (the count is written first), starts the handler, and dies before it can ack or finish.
    for (let boot = 0; boot < 20 && s.entries.length; boot++) {
      s.dead = false;
      await drainInbox(
        s,
        async () => {
          handled++;
          s.dead = true;
          return 'retry';
        },
        {},
      );
    }
    expect(s.entries).toEqual([]);
    expect(handled).toBe(MAX_PEEKS);
  });

  it('a crasher at the head of the queue does not take the good entries behind it', async () => {
    const s = new FakeStore();
    s.append('crasher');
    s.append('good 1');
    s.append('good 2');
    const handledEvents: string[] = [];
    const dropped: string[] = [];
    for (let boot = 0; boot < 30 && s.entries.length; boot++) {
      s.dead = false;
      await drainInbox(
        s,
        async (e) => {
          if (e.event === 'crasher') {
            s.dead = true; // the process dies inside this handler
            return 'retry';
          }
          handledEvents.push(e.event);
          return 'done';
        },
        { onDrop: (e) => void dropped.push(e.event) },
      );
    }
    expect(s.entries).toEqual([]);
    expect(handledEvents).toEqual(['good 1', 'good 2']);
    expect(dropped).toEqual(['crasher']);
  });

  it('maxPeeks can be changed', async () => {
    const s = new FakeStore();
    s.append('a', { peeks: 2 });
    const r = await drainInbox(s, done, { maxPeeks: 2 });
    expect(r.dropped).toHaveLength(1);
  });

  it('an onDrop that throws still ends the entry', async () => {
    const s = new FakeStore();
    s.append('a', { peeks: 9 });
    const r = await drainInbox(s, done, {
      onDrop: () => {
        throw new Error('log is full');
      },
    });
    expect(r.dropped).toHaveLength(1);
    expect(s.entries).toEqual([]);
  });

  it('an async onDrop is awaited before the ack', async () => {
    const s = new FakeStore();
    s.append('a', { peeks: 9 });
    await drainInbox(s, done, {
      onDrop: async () => {
        await Promise.resolve();
        s.log.push('recorded');
      },
    });
    expect(s.log).toEqual(['recorded', 'ack id-1']);
  });

  it('two drains at once never run two handlers at the same time, and the second sees what the first left', async () => {
    const s = new FakeStore();
    s.append('a');
    s.append('b');
    let running = 0;
    let maxRunning = 0;
    const handledBy: string[] = [];
    const handle = async (e: InboxEntry) => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 5));
      handledBy.push(e.event);
      running--;
      return 'done' as const;
    };
    const [r1, r2] = await Promise.all([drainInbox(s, handle), drainInbox(s, handle)]);
    expect(maxRunning).toBe(1);
    expect(handledBy).toEqual(['a', 'b']); // each entry reached a handler once
    expect(r1.done + r2.done).toBe(2);
    expect(s.peekCalls).toBe(2); // the second drain peeked again, after the first finished
    expect(s.entries).toEqual([]);
  });

  it('a drain that fails does not block the next one', async () => {
    const s = new FakeStore();
    s.append('a');
    s.peekInbox = () => {
      throw new Error('native module gone');
    };
    expect(await drainInbox(s, done)).toEqual({ done: 0, retry: 0, dropped: [] });
    delete (s as { peekInbox?: unknown }).peekInbox;
    expect((await drainInbox(s, done)).done).toBe(1);
  });

  describe('the kill simulation (rules 1 and 2)', () => {
    /** A tiny idempotent "database": applies an event once per envelope id. */
    const makeDb = () => {
      const applied = new Map<string, number>();
      return {
        applied,
        apply(event: string) {
          if (!applied.has(event)) applied.set(event, 0);
          applied.set(event, applied.get(event)! + 1);
        },
        rows: () => [...applied.keys()],
      };
    };

    it('a kill after the commit and before the ack delivers the entry again; an idempotent handler counts it once', async () => {
      const s = new FakeStore();
      s.append('e1');
      const db = makeDb();
      const seen = new Set<string>();
      // process 1: commit e1, then die before the ack
      await drainInbox(s, async (e) => {
        if (seen.has(e.event)) return 'done'; // dedupe on the envelope id: a duplicate is a final outcome
        seen.add(e.event);
        db.apply(e.event);
        s.dead = true; // killed here: the ack never reaches the file
        return 'done';
      });
      expect(s.ids()).toEqual(['id-1']);
      expect(db.rows()).toEqual(['e1']);
      // process 2: a new drain meets the same entry again (peeks 2)
      s.dead = false;
      const peeks: number[] = [];
      const r2 = await drainInbox(s, async (e) => {
        peeks.push(e.peeks);
        if (!db.applied.has(e.event)) db.apply(e.event);
        return 'done';
      });
      expect(peeks).toEqual([2]);
      expect(r2.done).toBe(1);
      expect(s.entries).toEqual([]);
      expect(db.applied.get('e1')).toBe(1);
    });

    it('a kill in the middle of three entries re-does at most the one in hand; every event lands exactly once', async () => {
      const s = new FakeStore();
      for (const e of ['e1', 'e2', 'e3']) s.append(e);
      const db = makeDb();
      const idempotent = async (e: InboxEntry) => {
        if (!db.applied.has(e.event)) db.apply(e.event);
        return 'done' as const;
      };
      // process 1: e1 fully done; e2 committed then killed (no ack); e3 never started
      await drainInbox(s, async (e) => {
        if (s.dead) return 'retry'; // a dead process does nothing
        await idempotent(e);
        if (e.event === 'e2') s.dead = true;
        return 'done';
      });
      expect(s.ids()).toEqual(['id-2', 'id-3']); // e1 acked; e2 and e3 still there
      expect(db.rows()).toEqual(['e1', 'e2']);
      // process 2
      s.dead = false;
      const r = await drainInbox(s, idempotent);
      expect(r.done).toBe(2);
      expect(s.entries).toEqual([]);
      expect(db.rows()).toEqual(['e1', 'e2', 'e3']);
      for (const n of db.applied.values()) expect(n).toBe(1);
    });

    it('a kill before the commit loses nothing: the entry is still there', async () => {
      const s = new FakeStore();
      s.append('e1');
      const db = makeDb();
      await drainInbox(s, async () => {
        s.dead = true; // killed before anything was stored
        return 'retry';
      });
      expect(db.rows()).toEqual([]);
      expect(s.ids()).toEqual(['id-1']);
    });
  });

  describe('rule 7: never ack an id this drain did not peek', () => {
    it('an entry that arrives during the drain is neither handled nor acked', async () => {
      const s = new FakeStore();
      s.append('a');
      const handled: string[] = [];
      await drainInbox(s, async (e) => {
        handled.push(e.event);
        s.append('late'); // the provider stored a new event while we were busy
        return 'done';
      });
      expect(handled).toEqual(['a']);
      expect(s.entries.map((e) => e.event)).toEqual(['late']);
      expect(s.log).toEqual(['ack id-1']);
    });

    it('acks only the id of each entry it handled', async () => {
      const s = new FakeStore();
      for (const e of ['a', 'b', 'c']) s.append(e);
      await drainInbox(s, async (e) => (e.event === 'b' ? 'retry' : 'done'));
      expect(s.log).toEqual(['ack id-1']); // the pass stops at b, so c is not touched
    });

    it('an entry without a usable id is skipped and never acked', async () => {
      const s = new FakeStore();
      s.append('good');
      const peek = s.peekInbox.bind(s);
      s.peekInbox = () => [...peek(), { id: '', event: 'x', sender: null, cert: null, at: 1, peeks: 1 }, null as never, { event: 'y' } as never];
      const r = await drainInbox(s, done);
      expect(r.done).toBe(1);
      expect(s.log).toEqual(['ack id-1']);
    });
  });

  it('a failing ack leaves the entry for the next drain and counts as a retry', async () => {
    const s = new FakeStore();
    s.append('a');
    s.ack = () => {
      throw new Error('disk full');
    };
    expect(await drainInbox(s, done)).toEqual({ done: 0, retry: 1, dropped: [] });
    expect(s.ids()).toEqual(['id-1']);
  });
});
