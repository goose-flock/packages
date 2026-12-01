import { describe, expect, it } from 'vitest';
import {
  contentId,
  decodeFragment,
  decodePayload,
  encodePayload,
  MAX_PAYLOAD_CHARS,
  encodeFragment,
  IMPORT_EVENT_ACTION,
  MAX_FRAGMENT_BYTES,
  MAX_EVENT_BYTES,
  eventBytes,
  fitsEvent,
  parseEnvelope,
  type FlockEnvelope,
} from '../src/index.js';
import { base64UrlDecode, base64UrlEncode, utf8Decode, utf8Encode } from '../src/codec.js';

const env = (over: Record<string, unknown> = {}) => ({ v: 1, type: 'x.y', id: 'i1', source: 'x', issuedAt: 1, ...over });

describe('parseEnvelope', () => {
  it('accepts the flat envelope and keeps the rest of the event', () => {
    const r = parseEnvelope({ ...env(), extra: 5 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.envelope).toMatchObject({ v: 1, type: 'x.y', id: 'i1', source: 'x', issuedAt: 1 });
  });
  it('rejects non-objects without throwing', () => {
    for (const bad of [null, undefined, 'str', 5, [], true]) expect(parseEnvelope(bad)).toEqual({ ok: false, errors: ['event is not an object'] });
  });
  it('says what is wrong, field by field', () => {
    const r = parseEnvelope({ v: 2, type: '', id: 'x'.repeat(101), source: 5, issuedAt: 'now' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('|')).toMatch(/unsupported version[\s\S]*type[\s\S]*id[\s\S]*source[\s\S]*issuedAt/);
  });
  it('v missing is its own message; the old nibbl and runr envelopes do not pass', () => {
    expect(parseEnvelope({ ...env(), v: undefined })).toMatchObject({ ok: false, errors: ['v missing'] });
    expect(parseEnvelope({ id: 'a', type: 't', version: 1, occurredAt: 1, source: 'nibbl', payload: {} }).ok).toBe(false);
    expect(parseEnvelope({ type: 't', v: 1, sentAt: 5 }).ok).toBe(false);
  });
  it('issuedAt must be positive and finite', () => {
    expect(parseEnvelope(env({ issuedAt: 0 })).ok).toBe(false);
    expect(parseEnvelope(env({ issuedAt: Infinity })).ok).toBe(false);
    expect(parseEnvelope(env({ issuedAt: NaN })).ok).toBe(false);
  });
});

describe('contentId', () => {
  it('is 16 hex chars and deterministic over the text', () => {
    expect(contentId('hello')).toMatch(/^[0-9a-f]{16}$/);
    expect(contentId('hello')).toBe(contentId('hello'));
    expect(contentId('hello')).not.toBe(contentId('hellp'));
    expect(contentId('')).toBe('811c9dc59747b28c');
  });
});

describe('fragment', () => {
  const ev: FlockEnvelope = { v: 1, type: 'x.y', id: 'a', source: 'x', issuedAt: 5 };
  it('round-trips and tolerates a leading #', () => {
    const e = encodeFragment(ev);
    expect(e.ok).toBe(true);
    if (!e.ok) return;
    expect(e.fragment.startsWith('p=')).toBe(true);
    expect(e.fragment.slice(2)).not.toMatch(/[+/=]/);
    expect(decodeFragment(e.fragment)).toEqual(ev);
    expect(decodeFragment('#' + e.fragment)).toEqual(ev);
  });
  it('round-trips non-ASCII UTF-8 through its own code (accents, CJK, emoji)', () => {
    const odd = { ...ev, title: 'Løpetur Ă – 走る 🦆 Crème brûlée' };
    const e = encodeFragment(odd);
    expect(e.ok).toBe(true);
    if (e.ok) {
      expect(decodeFragment(e.fragment)).toEqual(odd);
      // byte count is UTF-8 bytes of the JSON, matching Node's own encoder
      expect(e.bytes).toBe(Buffer.byteLength(JSON.stringify(odd), 'utf8'));
      // and agrees with Node's base64url
      expect(e.fragment).toBe('p=' + Buffer.from(JSON.stringify(odd), 'utf8').toString('base64url'));
    }
  });
  it('caps the JSON at 8192 bytes', () => {
    const exact = (n: number) => {
      const base = JSON.stringify({ ...ev, pad: '' }).length;
      return { ...ev, pad: 'a'.repeat(n - base) };
    };
    const ok = encodeFragment(exact(MAX_FRAGMENT_BYTES) as FlockEnvelope);
    expect(ok.ok).toBe(true);
    const big = encodeFragment(exact(MAX_FRAGMENT_BYTES + 1) as FlockEnvelope);
    expect(big).toEqual({ ok: false, reason: 'too-large', bytes: MAX_FRAGMENT_BYTES + 1 });
  });
  it('counts bytes, not characters, against the cap', () => {
    const wide = { ...ev, pad: '走'.repeat(3000) }; // 9000 bytes, 3000 chars
    expect(encodeFragment(wide as FlockEnvelope).ok).toBe(false);
  });
  it('decodes garbage to null, never throws', () => {
    for (const bad of ['', 'p=', 'x=abc', 'p=%%%', 'p=a', 'p=e30*', '#p=bm90IGpzb24', 'p=' + 'A'.repeat(12000)]) expect(decodeFragment(bad)).toBeNull();
  });
  it('rejects invalid UTF-8 inside a valid base64url', () => {
    expect(decodeFragment('p=' + base64UrlEncode([0xff, 0xfe, 0x7b]))).toBeNull();
  });
  it('names the Android action', () => {
    expect(IMPORT_EVENT_ACTION).toBe('eu.gooseapps.flock.action.IMPORT_EVENT');
  });
});

describe('codec', () => {
  it('utf8 matches Node on edge cases', () => {
    for (const s of ['', 'a', 'é', '€', '𝄞', 'a\u0000b', '\u{10ffff}', 'mixed é€𝄞 text']) {
      expect(utf8Encode(s)).toEqual([...Buffer.from(s, 'utf8')]);
      expect(utf8Decode(utf8Encode(s))).toBe(s);
    }
  });
  it('encodes a lone surrogate as U+FFFD like TextEncoder', () => {
    expect(utf8Encode('\ud800')).toEqual([...new TextEncoder().encode('\ud800')]);
  });
  it('rejects overlong, surrogate and truncated sequences', () => {
    expect(utf8Decode([0xc0, 0x80])).toBeNull();
    expect(utf8Decode([0xed, 0xa0, 0x80])).toBeNull();
    expect(utf8Decode([0xe2, 0x82])).toBeNull();
    expect(utf8Decode([0xf5, 0x80, 0x80, 0x80])).toBeNull();
  });
  it('base64url matches Node for every length mod 3', () => {
    for (let n = 0; n < 12; n++) {
      const bytes = Array.from({ length: n }, (_, i) => (i * 37 + 250) & 255);
      expect(base64UrlEncode(bytes)).toBe(Buffer.from(bytes).toString('base64url'));
      expect(base64UrlDecode(base64UrlEncode(bytes))).toEqual(bytes);
    }
  });
  it('base64url decode is strict', () => {
    expect(base64UrlDecode('ab+/')).toBeNull();
    expect(base64UrlDecode('abcde')).toBeNull();
  });
  it('shares one codec between #p= and ?e= links', () => {
    const ev = { ...env(), v: 1 as const, title: "t" };
    const p = encodePayload(ev);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(decodePayload(p.payload)).toEqual(ev);
      expect(`p=${p.payload}`).toBe((encodeFragment(ev) as { fragment: string }).fragment);
    }
    expect(decodePayload('')).toBeNull();
  });
  it('refuses an oversized payload before decoding it', () => {
    const big = 'A'.repeat(MAX_PAYLOAD_CHARS + 1);
    expect(decodePayload(big)).toBeNull();
    expect(decodeFragment('p=' + 'A'.repeat(5_000_000))).toBeNull();
    expect(MAX_PAYLOAD_CHARS).toBe(Math.ceil((MAX_FRAGMENT_BYTES * 4) / 3));
  });
});

describe('the one event size limit', () => {
  it('is 64 KB, and the link cap stays 8192', () => {
    expect(MAX_EVENT_BYTES).toBe(65536);
    expect(MAX_FRAGMENT_BYTES).toBe(8192);
  });
  it('eventBytes counts UTF-8 bytes of the JSON, like Node', () => {
    for (const e of [{ a: 1 }, { t: 'é€𝄞 走る' }, 'x', [1, 2], null]) expect(eventBytes(e)).toBe(Buffer.byteLength(JSON.stringify(e), 'utf8'));
    expect(eventBytes({ t: '走' })).toBe(Buffer.byteLength('{"t":"走"}', 'utf8'));
    expect(eventBytes(undefined)).toBe(0);
  });
  it('fitsEvent is true at the edge and false one byte over', () => {
    const exact = (n: number) => {
      const base = JSON.stringify({ pad: '' }).length;
      return { pad: 'a'.repeat(n - base) };
    };
    expect(eventBytes(exact(MAX_EVENT_BYTES))).toBe(MAX_EVENT_BYTES);
    expect(fitsEvent(exact(MAX_EVENT_BYTES))).toBe(true);
    expect(fitsEvent(exact(MAX_EVENT_BYTES + 1))).toBe(false);
  });
  it('fitsEvent takes its own max and counts bytes, not characters', () => {
    expect(fitsEvent({ a: 1 }, 7)).toBe(true);
    expect(fitsEvent({ a: 1 }, 6)).toBe(false);
    expect(fitsEvent({ t: '走'.repeat(30000) })).toBe(false); // 90000 bytes, 30000 characters
  });
});
