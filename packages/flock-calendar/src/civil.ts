// SPDX-License-Identifier: Apache-2.0

/**
 * Civil (wall clock) arithmetic.
 *
 * A "wall" is a number of milliseconds since 1970-01-01T00:00:00 as if the wall clock were UTC. It carries no
 * zone: adding exactly one day is `+ DAY`, and the fields come back with `fields()`. Zones (zones.ts) turn a
 * wall into an instant and back. Nothing here uses the machine's own time zone.
 */

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface Fields {
  y: number;
  /** 1 to 12. */
  m: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  /** Weekday, 0 = Sunday to 6 = Saturday. */
  wd: number;
}

export function wallOf(y: number, m: number, d: number, h = 0, mi = 0, s = 0): number {
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  date.setUTCHours(h, mi, s, 0);
  return date.getTime();
}

export function fields(wall: number): Fields {
  const date = new Date(wall);
  return {
    y: date.getUTCFullYear(),
    m: date.getUTCMonth() + 1,
    d: date.getUTCDate(),
    h: date.getUTCHours(),
    mi: date.getUTCMinutes(),
    s: date.getUTCSeconds(),
    wd: date.getUTCDay(),
  };
}

const pad = (value: number, width = 2): string => String(Math.abs(value)).padStart(width, '0');

/** `YYYY-MM-DD` of the wall's day. */
export function dayKey(wall: number): string {
  const f = fields(wall);
  return `${pad(f.y, 4)}-${pad(f.m)}-${pad(f.d)}`;
}

/** `YYYY-MM-DDTHH:MM:SS` of the wall. */
export function localKey(wall: number): string {
  const f = fields(wall);
  return `${pad(f.y, 4)}-${pad(f.m)}-${pad(f.d)}T${pad(f.h)}:${pad(f.mi)}:${pad(f.s)}`;
}

export function startOfDay(wall: number): number {
  return wall - mod(wall, DAY);
}

export function mod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/;

/** The wall of a `YYYY-MM-DD` day (midnight), or null when the text is not a real calendar day. */
export function parseDay(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const match = DAY_RE.exec(text);
  if (!match) return null;
  const wall = wallOf(+match[1]!, +match[2]!, +match[3]!);
  return dayKey(wall) === text ? wall : null;
}

/** The wall of a `YYYY-MM-DDTHH:MM:SS` local time, or null when it is not a real clock reading. */
export function parseLocal(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const match = LOCAL_RE.exec(text);
  if (!match) return null;
  const [y, m, d, h, mi, s] = match.slice(1).map(Number) as [number, number, number, number, number, number];
  if (h > 23 || mi > 59 || s > 59) return null;
  const wall = wallOf(y, m, d, h, mi, s);
  return localKey(wall) === text ? wall : null;
}

/** `addDays('2026-03-28', 2)` is `'2026-03-30'`. Null for a text that is not a day. */
export function addDays(day: string, count: number): string | null {
  const wall = parseDay(day);
  return wall === null ? null : dayKey(wall + count * DAY);
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
}

/** The first day of the week (0 = Sunday) that holds this day. */
export function weekStartOf(wall: number, firstDay: number): number {
  const start = startOfDay(wall);
  return start - mod(fields(start).wd - firstDay, 7) * DAY;
}

/** The week 1 start of a year: the week that holds 4 January, which is the first week with at least 4 days in the year. */
export function weekOneStart(y: number, firstDay: number): number {
  return weekStartOf(wallOf(y, 1, 4), firstDay);
}

/** The week of the year of a day, with the year it belongs to (the ISO rule when weeks start on Monday). */
export function weekOfYear(wall: number, firstDay: number): { year: number; week: number } {
  const start = weekStartOf(wall, firstDay);
  const y = fields(wall).y;
  let year = y;
  if (start >= weekOneStart(y + 1, firstDay)) year = y + 1;
  else if (start < weekOneStart(y, firstDay)) year = y - 1;
  return { year, week: Math.round((start - weekOneStart(year, firstDay)) / (7 * DAY)) + 1 };
}

export function weeksInYear(y: number, firstDay: number): number {
  return Math.round((weekOneStart(y + 1, firstDay) - weekOneStart(y, firstDay)) / (7 * DAY));
}
