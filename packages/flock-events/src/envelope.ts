// SPDX-License-Identifier: Apache-2.0

/**
 * The one flat envelope every flock event wears, plus the helpers that move an event between apps.
 *
 *   { v: 1, type, id, source, issuedAt, ...the event's own fields }
 *
 * Rules (first written for Recpy's hand-offs, now general):
 *  - `v` is 1. A receiver that sees another `v` says the other app is newer and does nothing.
 *  - `id` makes delivery idempotent. A receiver that has seen the id does nothing.
 *  - Everything arriving from outside is untrusted: validate it like typed input, ignore unknown fields.
 */
import { base64UrlDecode, base64UrlEncode, utf8Decode, utf8Encode } from './codec.js';

export interface FlockEnvelope<T extends string = string> {
  v: 1;
  type: T;
  /** Idempotency key, 1 to 100 characters. */
  id: string;
  /** The app that made the event: 'repr', 'runr', 'recpy', ... */
  source: string;
  /** Epoch ms when the sender built the event. Not part of any content hash. */
  issuedAt: number;
}

export type Validated<E> = { ok: true; event: E } | { ok: false; errors: string[] };

/** Android intent action an app registers to receive events; the JSON travels as the string extra `event`. */
export const IMPORT_EVENT_ACTION = 'eu.gooseapps.flock.action.IMPORT_EVENT';

/**
 * The cap of the two deep-link routes that exist (`repr://runr/report?e=` and `runr://start?e=`). It is a link cap,
 * not an event cap: see MAX_EVENT_BYTES for the size limit of an event itself.
 */
export const MAX_FRAGMENT_BYTES = 8192;

/**
 * The one size limit for any flock event: its UTF-8 JSON, over any transport. Equal to flock-link's
 * FlockLinkStore.MAX_EVENT_BYTES (a test in flock-link reads the Kotlin file and compares).
 */
export const MAX_EVENT_BYTES = 64 * 1024;

export const MAX_ID_LENGTH = 100;

/** Two FNV-1a passes with different seeds: 16 hex chars. Deterministic content id, not a security hash. */
export function contentId(text: string): string {
  const pass = (seed: number): string => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return pass(0x811c9dc5) + pass(0x9747b28c);
}

/** Bytes of `JSON.stringify(event)` as UTF-8 (our own encoder, no TextEncoder). */
export function eventBytes(event: unknown): number {
  const json = JSON.stringify(event);
  return json === undefined ? 0 : utf8Encode(json).length;
}

/** True when the event is at most `max` bytes (default MAX_EVENT_BYTES). */
export function fitsEvent(event: unknown, max: number = MAX_EVENT_BYTES): boolean {
  return eventBytes(event) <= max;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Check the five envelope fields of anything that claims to be a flock event. Never throws. */
export function parseEnvelope(input: unknown): { ok: true; envelope: FlockEnvelope } | { ok: false; errors: string[] } {
  if (!isRecord(input)) return { ok: false, errors: ['event is not an object'] };
  const errors: string[] = [];
  if (input.v !== 1) errors.push(input.v === undefined ? 'v missing' : 'unsupported version');
  if (typeof input.type !== 'string' || input.type.length === 0 || input.type.length > 100) errors.push('type missing or invalid');
  if (typeof input.id !== 'string' || input.id.length === 0 || input.id.length > MAX_ID_LENGTH) errors.push(`id must be 1 to ${MAX_ID_LENGTH} characters`);
  if (typeof input.source !== 'string' || input.source.length === 0 || input.source.length > 40) errors.push('source missing or invalid');
  if (typeof input.issuedAt !== 'number' || !Number.isFinite(input.issuedAt) || input.issuedAt <= 0) errors.push('issuedAt invalid');
  if (errors.length) return { ok: false, errors };
  return { ok: true, envelope: input as unknown as FlockEnvelope };
}

export type EncodedPayload = { ok: true; payload: string; bytes: number } | { ok: false; reason: 'too-large'; bytes: number };

/**
 * The one codec behind every deep link: base64url(UTF-8 JSON), no padding. `encodeFragment` puts it in
 * `#p=`, and a link that carries it in a query (`repr://runr/report?e=<payload>`, `runr://start?e=<payload>`)
 * uses `encodePayload` / `decodePayload` directly, so both forms share size limit and checks.
 */
export function encodePayload(event: unknown): EncodedPayload {
  const bytes = utf8Encode(JSON.stringify(event));
  if (bytes.length > MAX_FRAGMENT_BYTES) return { ok: false, reason: 'too-large', bytes: bytes.length };
  return { ok: true, payload: base64UrlEncode(bytes), bytes: bytes.length };
}

/** Longest base64url text that can hold `MAX_FRAGMENT_BYTES` of JSON. Anything longer is refused before decoding. */
export const MAX_PAYLOAD_CHARS = Math.ceil((MAX_FRAGMENT_BYTES * 4) / 3);

/** Reverse of `encodePayload`; the parsed JSON, or null for anything malformed or too large. Validate it before use. */
export function decodePayload(payload: string): unknown {
  if (typeof payload !== 'string' || payload.length === 0 || payload.length > MAX_PAYLOAD_CHARS) return null;
  const bytes = base64UrlDecode(payload);
  if (!bytes || bytes.length > MAX_FRAGMENT_BYTES) return null;
  const json = utf8Decode(bytes);
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export type EncodedFragment = { ok: true; fragment: string; bytes: number } | { ok: false; reason: 'too-large'; bytes: number };

/** `p=<base64url(UTF-8 JSON)>` for a deep link (`#` + this). Above `MAX_FRAGMENT_BYTES` it says so instead. */
export function encodeFragment(event: FlockEnvelope): EncodedFragment {
  const r = encodePayload(event);
  return r.ok ? { ok: true, fragment: `p=${r.payload}`, bytes: r.bytes } : r;
}

/** Reverse of `encodeFragment` (a leading `#` is fine). Returns the parsed JSON, or null for anything malformed. Validate it before use. */
export function decodeFragment(fragment: string): unknown {
  const m = /^#?p=([A-Za-z0-9_-]+)$/.exec(fragment);
  return m ? decodePayload(m[1]) : null;
}
