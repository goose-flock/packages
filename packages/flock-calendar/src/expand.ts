// SPDX-License-Identifier: Apache-2.0

import { DAY, dayKey, fields, localKey, parseDay, parseLocal, startOfDay } from './civil.js';
import { hasRecurrence, guestFields } from './ours.js';
import { iterateStarts } from './rrule.js';
import { createZoneResolver, instantToWall, intlZone, UTC_ZONE, wallToInstant, type Zone, type ZoneResolver } from './zones.js';
import { durationParts, formatIsoOffset, parseDuration } from './values.js';
import { IcsError, type DateValue, type IcsComponent, type IcsEvent, type RRule } from './types.js';

/** An event as the UI lists it: Ember's shape. Times are ISO with the viewer's offset; all-day events are plain days with an exclusive end. */
export interface CalendarEvent {
  uid: string;
  calendarId: string;
  /** For an occurrence of a series, the start of that occurrence (in this same text form). Empty for a single event. */
  rid: string;
  summary: string;
  description: string;
  location: string;
  start: string;
  end: string;
  allDay: boolean;
  recurring: boolean;
  /** True for a single event in a writable calendar. A series is read-only until the series editor exists. */
  editable: boolean;
  /** The number of guests, when there are any. */
  attendees?: number;
  /** My own answer, when I am a guest. */
  partstat?: string;
  /** True for what Mailgoose made. */
  ours: boolean;
}

export interface ExpandContext {
  /** The viewer's zone (an IANA name). Floating times and the display of every time use it. */
  zone: string;
  /** Only needed for a zone the platform does not know and the file defines itself. */
  resolve?: ZoneResolver;
  calendarId?: string;
  writable?: boolean;
  /** The owner's own addresses, lower case. */
  me?: ReadonlySet<string>;
  /** List events whose STATUS is CANCELLED too. The default leaves them out. */
  includeCancelled?: boolean;
}

export interface DayRange {
  /** First day, `YYYY-MM-DD`, in the viewer's zone. */
  startDay: string;
  /** The day after the last one: the range is `[startDay, endDay)`. */
  endDay: string;
}

/** Ember's limit: a range spans 1 to 370 days. */
export const MAX_RANGE_DAYS = 370;
const MAX_EVENTS = 10000;

function viewerZone(id: string): Zone {
  const zone = id === 'UTC' ? UTC_ZONE : intlZone(id);
  if (!zone) throw new IcsError(`Unknown time zone: ${id}`);
  return zone;
}

/** ISO text of an instant in the viewer's zone, with its offset: `2026-09-28T10:00:00+03:00`. */
export function isoInViewerZone(instant: number, zone: Zone): string {
  const offset = zone.offsetAt(instant);
  return localKey(instant + offset) + formatIsoOffset(offset);
}

interface Span {
  allDay: boolean;
  /** Days for an all-day event. */
  days: number;
  /** Milliseconds for a timed event. */
  ms: number;
}

interface Ctx {
  display: Zone;
  resolve: ZoneResolver;
}

function zoneOf(value: DateValue, ctx: Ctx): Zone {
  return value.kind === 'utc' ? UTC_ZONE : value.kind === 'zoned' ? ctx.resolve(value.tzid) : ctx.display;
}

function wallOfValue(value: DateValue): number {
  return value.kind === 'date' ? parseDay(value.date)! : parseLocal(value.local)!;
}

function instantOfValue(value: DateValue, ctx: Ctx): number {
  return wallToInstant(zoneOf(value, ctx), wallOfValue(value));
}

function spanOf(event: IcsEvent, ctx: Ctx): Span {
  const allDay = event.start.kind === 'date';
  if (allDay) {
    let days = 1;
    if (event.end) days = Math.round((wallOfValue(event.end) - wallOfValue(event.start)) / DAY);
    else if (event.duration) days = durationParts(parseDuration(event.duration)).days;
    return { allDay, days: days >= 1 ? days : 1, ms: 0 };
  }
  let ms = 0;
  if (event.end) ms = instantOfValue(event.end, ctx) - instantOfValue(event.start, ctx);
  else if (event.duration) {
    const parts = durationParts(parseDuration(event.duration));
    ms = parts.days * DAY + parts.ms;
  }
  return { allDay, days: 0, ms: ms > 0 ? ms : 0 };
}

function untilTest(rule: RRule, startZone: Zone, ctx: Ctx): ((wall: number) => boolean) | undefined {
  const until = rule.until;
  if (!until) return undefined;
  if (until.kind === 'date') {
    const limit = parseDay(until.date)!;
    return (wall) => startOfDay(wall) > limit;
  }
  if (until.kind === 'utc') {
    const limit = parseLocal(until.local)!;
    return (wall) => wallToInstant(startZone, wall) > limit;
  }
  const limit = until.kind === 'zoned' ? instantOfValue(until, ctx) : parseLocal(until.local)!;
  return until.kind === 'zoned' ? (wall) => wallToInstant(startZone, wall) > limit : (wall) => wall > limit;
}

interface Pending {
  event: IcsEvent;
  recurring: boolean;
  allDay: boolean;
  /** The key of the occurrence this stands for: an instant, or a day wall. */
  key: number;
  startMs: number;
  endMs: number;
  startDay: string;
  endDay: string;
}

function standalone(event: IcsEvent, recurring: boolean, ctx: Ctx, key?: number): Pending {
  const span = spanOf(event, ctx);
  if (span.allDay) {
    const start = wallOfValue(event.start);
    return { event, recurring, allDay: true, key: key ?? start, startMs: 0, endMs: 0, startDay: dayKey(start), endDay: dayKey(start + span.days * DAY) };
  }
  const startMs = instantOfValue(event.start, ctx);
  return { event, recurring, allDay: false, key: key ?? startMs, startMs, endMs: startMs + span.ms, startDay: '', endDay: '' };
}

function keyOfRecurrenceId(value: DateValue, ctx: Ctx): number {
  return value.kind === 'date' ? parseDay(value.date)! : instantOfValue(value, ctx);
}

function* series(master: IcsEvent, overrides: Map<number, IcsEvent>, consumed: Set<number>, range: { fromMs: number; toMs: number; fromDay: number; toDay: number }, ctx: Ctx): Generator<Pending> {
  const span = spanOf(master, ctx);
  const startZone = zoneOf(master.start, ctx);
  const startWall = wallOfValue(master.start);
  const allDay = span.allDay;

  const excludedInstants = new Set<number>();
  const excludedDays = new Set<number>();
  for (const x of master.exdates) {
    if (x.kind === 'date') excludedDays.add(parseDay(x.date)!);
    else if (allDay) excludedDays.add(startOfDay(wallOfValue(x)));
    else excludedInstants.add(instantOfValue(x, ctx));
  }

  const walls: Array<{ wall: number; span: Span }> = [];
  const lowerWall = allDay ? range.fromDay - span.days * DAY : range.fromMs - span.ms - 2 * DAY;
  const upperWall = allDay ? range.toDay : range.toMs + 2 * DAY;
  if (master.rrule) {
    const until = untilTest(master.rrule, startZone, ctx);
    for (const wall of iterateStarts(master.rrule, startWall, { skipBefore: lowerWall, ...(until ? { pastUntil: until } : {}) })) {
      if (wall >= upperWall) break;
      if (wall >= lowerWall) walls.push({ wall, span });
      if (walls.length > MAX_EVENTS) break;
    }
  } else walls.push({ wall: startWall, span });
  for (const r of master.rdates) {
    if (allDay) {
      walls.push({ wall: startOfDay(wallOfValue(r.value)), span });
    } else {
      const wall = instantToWall(startZone, instantOfValue(r.value, ctx));
      let own = span;
      if (r.periodEnd) own = { ...span, ms: Math.max(0, instantOfValue(r.periodEnd, ctx) - instantOfValue(r.value, ctx)) };
      else if (r.periodDuration) {
        const parts = durationParts(parseDuration(r.periodDuration));
        own = { ...span, ms: parts.days * DAY + parts.ms };
      }
      walls.push({ wall, span: own });
    }
  }
  walls.sort((a, b) => a.wall - b.wall);
  let last = NaN;
  for (const { wall, span: s } of walls) {
    if (wall === last) continue;
    last = wall;
    if (allDay) {
      if (excludedDays.has(wall)) continue;
      const hit = overrides.get(wall);
      if (hit) {
        consumed.add(wall);
        yield standalone(hit, true, ctx, wall);
        continue;
      }
      yield { event: master, recurring: true, allDay: true, key: wall, startMs: 0, endMs: 0, startDay: dayKey(wall), endDay: dayKey(wall + s.days * DAY) };
    } else {
      const startMs = wallToInstant(startZone, wall);
      if (excludedInstants.has(startMs) || excludedDays.has(startOfDay(wall))) continue;
      const hit = overrides.get(startMs);
      if (hit) {
        consumed.add(startMs);
        yield standalone(hit, true, ctx, startMs);
        continue;
      }
      yield { event: master, recurring: true, allDay: false, key: startMs, startMs, endMs: startMs + s.ms, startDay: '', endDay: '' };
    }
  }
}

function pendingToEvent(p: Pending, ctx: Ctx, options: ExpandContext): CalendarEvent {
  const writable = options.writable ?? true;
  const keyText = p.allDay ? dayKey(p.key) : isoInViewerZone(p.key, ctx.display);
  const event = p.event;
  const out: CalendarEvent = {
    uid: event.uid,
    calendarId: options.calendarId ?? '',
    rid: p.recurring ? keyText : '',
    summary: event.summary || 'Untitled event',
    description: event.description ?? '',
    location: event.location ?? '',
    start: p.allDay ? p.startDay : isoInViewerZone(p.startMs, ctx.display),
    end: p.allDay ? p.endDay : isoInViewerZone(p.endMs, ctx.display),
    allDay: p.allDay,
    recurring: p.recurring,
    editable: writable && !p.recurring,
    ...guestFields(event, options.me),
  };
  return out;
}

/** Whether an event of the same UID family has a repeat part anywhere (Ember: a series stays read-only). */
function familyRecurs(family: IcsEvent[]): boolean {
  return family.some((e) => hasRecurrence(e));
}

/**
 * The events and occurrences that overlap a range of days, in Ember's shape and order: by start text, then end
 * text, then title. A single event overlaps when it starts before the range ends and ends after it starts (or
 * starts inside it); the end of an all-day event is exclusive.
 */
export function listEvents(events: IcsEvent[], range: DayRange, context: ExpandContext, timezones: IcsComponent[] = []): CalendarEvent[] {
  const begin = parseDay(range.startDay);
  const finish = parseDay(range.endDay);
  if (begin === null) throw new IcsError('Range start must be a date in YYYY-MM-DD format');
  if (finish === null) throw new IcsError('Range end must be a date in YYYY-MM-DD format');
  const length = Math.round((finish - begin) / DAY);
  if (!(length > 0 && length <= MAX_RANGE_DAYS)) throw new IcsError(`The calendar range must span 1 to ${MAX_RANGE_DAYS} days`);
  const ctx: Ctx = { display: viewerZone(context.zone), resolve: context.resolve ?? createZoneResolver(timezones) };
  const fromMs = wallToInstant(ctx.display, begin);
  const toMs = wallToInstant(ctx.display, finish);
  const bounds = { fromMs, toMs, fromDay: begin, toDay: finish };

  const families = new Map<string, IcsEvent[]>();
  for (const event of events) {
    const list = families.get(event.uid);
    if (list) list.push(event);
    else families.set(event.uid, [event]);
  }

  const out: CalendarEvent[] = [];
  for (const family of families.values()) {
    const recurs = familyRecurs(family);
    const masters = family.filter((e) => !e.recurrenceId);
    const overrides = family.filter((e) => !!e.recurrenceId);
    const overrideMap = new Map<number, IcsEvent>();
    for (const o of overrides) overrideMap.set(keyOfRecurrenceId(o.recurrenceId!.value, ctx), o);
    const consumed = new Set<number>();
    const pendings: Pending[] = [];
    for (const master of masters) {
      if (master.status === 'CANCELLED' && !context.includeCancelled) continue;
      if (master.rrule || master.rdates.length) pendings.push(...series(master, overrideMap, consumed, bounds, ctx));
      else pendings.push(standalone(master, recurs, ctx));
    }
    for (const [key, o] of overrideMap) if (!consumed.has(key)) pendings.push(standalone(o, true, ctx, key));
    for (const p of pendings) {
      if (p.event.status === 'CANCELLED' && !context.includeCancelled) continue;
      const overlaps = p.allDay
        ? p.startDay < range.endDay && p.endDay > range.startDay
        : p.startMs < toMs && (p.endMs > fromMs || p.startMs >= fromMs);
      if (!overlaps) continue;
      out.push(pendingToEvent(p, ctx, context));
      if (out.length > MAX_EVENTS) throw new IcsError('Too many events in the selected range');
    }
  }
  out.sort((a, b) => cmp(a.start, b.start) || cmp(a.end, b.end) || cmp(a.summary.toLowerCase(), b.summary.toLowerCase()));
  return out;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

