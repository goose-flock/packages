// SPDX-License-Identifier: Apache-2.0

import { dayKey, localKey, parseDay, parseLocal, DAY, HOUR, MINUTE, SECOND } from './civil.js';
import { IcsError, type DateValue, type IcsProperty } from './types.js';

const COMPACT_DATE = /^(\d{4})(\d{2})(\d{2})$/;
const COMPACT_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/i;

/** Reads a DATE or DATE-TIME value of a property (with its VALUE and TZID parameters). */
export function parseDateValue(property: IcsProperty): DateValue {
  const text = property.value.trim();
  const wanted = property.params.VALUE?.[0]?.toUpperCase();
  const bad = () => new IcsError(`An event has an invalid calendar time (${property.name}:${text.slice(0, 40)})`);
  const dateMatch = COMPACT_DATE.exec(text);
  if (dateMatch && wanted !== 'DATE-TIME') {
    const date = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    if (parseDay(date) === null) throw bad();
    return { kind: 'date', date };
  }
  const match = COMPACT_TIME.exec(text);
  if (!match || wanted === 'DATE') throw bad();
  const seconds = match[6] ?? '00';
  // A leap second (60) is read as 59.
  const local = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${seconds === '60' ? '59' : seconds}`;
  if (parseLocal(local) === null) throw bad();
  if (match[7]) return { kind: 'utc', local };
  const tzid = property.params.TZID?.[0]?.trim();
  return tzid ? { kind: 'zoned', local, tzid } : { kind: 'floating', local };
}

/** The value text and parameters that write a DateValue back. */
export function formatDateValue(value: DateValue): { value: string; params: Record<string, string[]> } {
  if (value.kind === 'date') return { value: value.date.replace(/-/g, ''), params: { VALUE: ['DATE'] } };
  const compact = value.local.replace(/[-:]/g, '');
  if (value.kind === 'utc') return { value: compact + 'Z', params: {} };
  if (value.kind === 'zoned') return { value: compact, params: { TZID: [value.tzid] } };
  return { value: compact, params: {} };
}

export function dateValueProp(name: string, value: DateValue): IcsProperty {
  const f = formatDateValue(value);
  return { name, params: f.params, value: f.value };
}

export interface Duration {
  negative: boolean;
  weeks: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const DURATION = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i;

export function parseDuration(text: string): Duration {
  const trimmed = text.trim();
  const match = DURATION.exec(trimmed);
  if (!match || trimmed.endsWith('T') || /^[+-]?P$/i.test(trimmed)) throw new IcsError(`Not a duration: ${trimmed.slice(0, 40)}`);
  return {
    negative: match[1] === '-',
    weeks: +(match[2] ?? 0),
    days: +(match[3] ?? 0),
    hours: +(match[4] ?? 0),
    minutes: +(match[5] ?? 0),
    seconds: +(match[6] ?? 0),
  };
}

/** The whole days of a duration (weeks count as 7 days), and the rest in milliseconds. Both carry the sign. */
export function durationParts(d: Duration): { days: number; ms: number } {
  const sign = d.negative ? -1 : 1;
  return { days: sign * (d.weeks * 7 + d.days), ms: sign * (d.hours * HOUR + d.minutes * MINUTE + d.seconds * SECOND) };
}

export function durationMs(d: Duration): number {
  const p = durationParts(d);
  return p.days * DAY + p.ms;
}

/** `-PT15M` for -900 seconds. Whole days and weeks stay as days. */
export function formatDurationSeconds(total: number): string {
  const sign = total < 0 ? '-' : '';
  let rest = Math.abs(Math.round(total));
  if (rest === 0) return 'PT0S';
  const weeks = Math.floor(rest / 604800);
  if (weeks && rest % 604800 === 0) return `${sign}P${weeks}W`;
  const days = Math.floor(rest / 86400);
  rest -= days * 86400;
  const hours = Math.floor(rest / 3600);
  rest -= hours * 3600;
  const minutes = Math.floor(rest / 60);
  const seconds = rest - minutes * 60;
  let out = `${sign}P`;
  if (days) out += `${days}D`;
  if (hours || minutes || seconds) {
    out += 'T';
    if (hours) out += `${hours}H`;
    if (minutes) out += `${minutes}M`;
    if (seconds) out += `${seconds}S`;
  }
  return out;
}

/** `+0200` or `-033000` to milliseconds east of UTC. */
export function parseUtcOffset(text: string): number {
  const match = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(text.trim());
  if (!match) throw new IcsError(`Not a UTC offset: ${text.slice(0, 20)}`);
  const ms = +match[2]! * HOUR + +match[3]! * MINUTE + +(match[4] ?? 0) * SECOND;
  return match[1] === '-' ? -ms : ms;
}

export function formatUtcOffset(ms: number, withSeconds = false): string {
  const sign = ms < 0 ? '-' : '+';
  let rest = Math.abs(ms) / SECOND;
  const h = Math.floor(rest / 3600);
  rest -= h * 3600;
  const m = Math.floor(rest / 60);
  const s = rest - m * 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return sign + two(h) + two(m) + (withSeconds || s ? two(s) : '');
}

/** `+03:00` style, for ISO strings. */
export function formatIsoOffset(ms: number): string {
  const sign = ms < 0 ? '-' : '+';
  const minutes = Math.round(Math.abs(ms) / MINUTE);
  return `${sign}${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const ISO_OFFSET = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/;

/** An instant from an ISO text that carries its offset (`2026-09-28T10:00:00+03:00` or `...Z`). Null otherwise. */
export function parseIsoInstant(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const match = ISO_OFFSET.exec(text);
  if (!match) return null;
  const wall = parseLocal(match[1]);
  if (wall === null) return null;
  if (match[2] === 'Z') return wall;
  const offset = parseUtcOffset(match[2]!.replace(':', ''));
  return wall - offset;
}

