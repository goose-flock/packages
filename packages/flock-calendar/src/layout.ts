// SPDX-License-Identifier: Apache-2.0

import { DAY, MINUTE, addDays as addDaysText, dayKey, fields, parseDay, startOfDay, weekOfYear, weekStartOf } from './civil.js';
import type { CalendarEvent } from './expand.js';
import { instantToWall, wallToInstant, type Zone } from './zones.js';
import { parseIsoInstant } from './values.js';

/**
 * The week grid's rules, ported from Ember's `Calendar.js`. Ember used the machine's own zone; here the zone
 * is always an argument, so the same day lays out the same way on every device.
 */

export const dateKey = dayKey;

export { parseDay as parseDate };

export function addDays(day: string, count: number): string | null {
  return addDaysText(day, count);
}

/** The first day of the week (0 = Sunday) that holds this day. */
export function weekStart(day: string, firstDay: number): string | null {
  const wall = parseDay(day);
  return wall === null ? null : dayKey(weekStartOf(wall, firstDay));
}

/** The seven days of the week that holds this day. */
export function weekDays(day: string, firstDay: number): string[] {
  const wall = parseDay(day);
  if (wall === null) return [];
  const start = weekStartOf(wall, firstDay);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => dayKey(start + i * DAY));
}

/** The ISO week number. */
export function weekNumber(day: string): number | null {
  const wall = parseDay(day);
  return wall === null ? null : weekOfYear(wall, 1).week;
}

function instantOf(text: string): number {
  return parseIsoInstant(text) ?? NaN;
}

/** Minutes after midnight of the clock in the zone, with the seconds as a fraction. */
function minutesOfDay(instant: number, zone: Zone): number {
  const f = fields(instantToWall(zone, instant));
  return f.h * 60 + f.mi + f.s / 60;
}

export function clockOf(instant: number, zone: Zone): string {
  const f = fields(instantToWall(zone, instant));
  return `${String(f.h).padStart(2, '0')}:${String(f.mi).padStart(2, '0')}`;
}

/** `All day`, or `09:00 – 10:00`, with ` · clock change` when the offset differs between start and end. */
export function timeLabel(event: Pick<CalendarEvent, 'allDay' | 'start' | 'end'>, zone: Zone): string {
  if (event.allDay) return 'All day';
  const start = instantOf(event.start);
  const end = instantOf(event.end);
  return `${clockOf(start, zone)} – ${clockOf(end, zone)}${zone.offsetAt(start) !== zone.offsetAt(end) ? ' · clock change' : ''}`;
}

/** All-day events that cover the day. */
export function allDayForDay<E extends Pick<CalendarEvent, 'allDay' | 'start' | 'end'>>(events: E[], day: string): E[] {
  return events.filter((e) => e.allDay && e.start <= day && e.end > day);
}

/** The events of a day, all-day first, then by start, then by title. */
export function agendaForDay<E extends Pick<CalendarEvent, 'allDay' | 'start' | 'end' | 'summary'>>(events: E[], day: string, zone: Zone): E[] {
  const wall = parseDay(day);
  if (wall === null) return [];
  const start = wallToInstant(zone, wall);
  const end = wallToInstant(zone, wall + DAY);
  return events
    .filter((e) => (e.allDay ? e.start <= day && e.end > day : instantOf(e.start) < end && instantOf(e.end) > start))
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      const order = a.allDay ? compare(a.start, b.start) : instantOf(a.start) - instantOf(b.start);
      return order || compare(a.summary || '', b.summary || '');
    });
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface Segment<E> {
  event: E;
  startMinute: number;
  endMinute: number;
  startsBefore: boolean;
  endsAfter: boolean;
  /** The column inside its group of overlapping events, from 0. */
  column: number;
  /** How many columns the group has. */
  columns: number;
}

/**
 * The boxes of one day in the week grid. Each day clips an event on its own; events that overlap share
 * columns. A repeated autumn hour can end earlier on the wall clock than it began, so such a box keeps its real
 * length and the time label (`timeLabel`) says the clock changed.
 */
export function segmentsForDay<E extends Pick<CalendarEvent, 'allDay' | 'start' | 'end' | 'uid'>>(events: E[], day: string, zone: Zone): Array<Segment<E>> {
  const wall = parseDay(day);
  if (wall === null) return [];
  const start = wallToInstant(zone, wall);
  const end = wallToInstant(zone, wall + DAY);
  const result: Array<Segment<E>> = [];
  for (const event of events) {
    if (event.allDay) continue;
    const es = instantOf(event.start);
    const ee = instantOf(event.end);
    if (!Number.isFinite(es) || !Number.isFinite(ee) || ee <= es || es >= end || ee <= start) continue;
    const visualStart = es <= start ? 0 : minutesOfDay(es, zone);
    let visualEnd = ee >= end ? 1440 : minutesOfDay(ee, zone);
    if (visualEnd <= visualStart) visualEnd = Math.min(1440, visualStart + Math.max(1, (Math.min(end, ee) - Math.max(start, es)) / MINUTE));
    result.push({ event, startMinute: visualStart, endMinute: visualEnd, startsBefore: es < start, endsAfter: ee > end, column: 0, columns: 1 });
  }
  result.sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute || compare(a.event.uid, b.event.uid));
  let group: Array<Segment<E>> = [];
  let occupied: number[] = [];
  let groupEnd = -1;
  const finish = () => {
    for (const segment of group) segment.columns = occupied.length;
    group = [];
    occupied = [];
  };
  for (const segment of result) {
    if (group.length && segment.startMinute >= groupEnd) finish();
    if (!group.length) groupEnd = -1;
    let column = 0;
    while (column < occupied.length && occupied[column]! > segment.startMinute) column++;
    segment.column = column;
    occupied[column] = segment.endMinute;
    group.push(segment);
    groupEnd = Math.max(groupEnd, segment.endMinute);
  }
  finish();
  return result;
}

