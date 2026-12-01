// SPDX-License-Identifier: Apache-2.0

import { DAY, dayKey, fields, parseDay, wallOf } from './civil.js';
import type { CalendarEvent } from './expand.js';
import { isoInViewerZone } from './expand.js';
import { guestFields, hasRecurrence, isOurs, markPrivateAndOurs } from './ours.js';
import { formatDurationSeconds, parseIsoInstant } from './values.js';
import { intlZone, UTC_ZONE, type Zone } from './zones.js';
import { IcsError, type DateValue, type IcsAlarm, type IcsEvent } from './types.js';
import { instantToWall } from './zones.js';

/** Ember's settings: the parts that shape what the calendar does (the rest is looks). */
export interface CalendarSettings {
  accent: string;
  fontFamily: string;
  /** First day of the week, 0 = Sunday. */
  weekStart: number;
  hourHeight: number;
  agendaWidth: number;
  startHour: number;
  /** Minutes before a new event's start for its reminder; -1 adds none. */
  reminderMinutes: number;
  /** Calendar ids shown next to the main calendar; null picks them automatically. */
  visibleCalendars: string[] | null;
}

export const DEFAULT_SETTINGS: Readonly<CalendarSettings> = {
  accent: '#D98B5F',
  fontFamily: 'Adwaita Sans',
  weekStart: 1,
  hourHeight: 64,
  agendaWidth: 300,
  startHour: 8,
  reminderMinutes: 15,
  visibleCalendars: null,
};

const INTEGER_SETTINGS: Record<string, [number, number]> = {
  weekStart: [0, 6],
  hourHeight: [32, 128],
  agendaWidth: [220, 600],
  startHour: [0, 23],
  reminderMinutes: [-1, 10080],
};

/** Applies changes to settings and checks each one. Throws `IcsError` with Ember's messages. Returns a new object. */
export function validateSettings(values: unknown, base: CalendarSettings = { ...DEFAULT_SETTINGS }): CalendarSettings {
  if (typeof values !== 'object' || values === null || Array.isArray(values)) throw new IcsError('Settings must be an object');
  const result: Record<string, unknown> = { ...base };
  for (const [key, original] of Object.entries(values)) {
    let value: unknown = original;
    if (!(key in DEFAULT_SETTINGS)) throw new IcsError(`Unknown setting: ${key}`);
    const range = INTEGER_SETTINGS[key];
    if (range) {
      const [min, max] = range;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new IcsError(`${key} must be an integer from ${min} to ${max}`);
    } else if (key === 'accent') {
      if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) throw new IcsError('Accent must be a color such as #D98B5F');
      value = value.toUpperCase();
    } else if (key === 'visibleCalendars') {
      if (value !== null && (!Array.isArray(value) || value.length > 100 || !value.every((item) => typeof item === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(item)))) {
        throw new IcsError('visibleCalendars must be null or a list of calendar identifiers');
      }
    } else if (key === 'fontFamily') {
      if (typeof value !== 'string' || !value.trim() || value.length > 128) throw new IcsError('Font family must be a nonempty name');
      // eslint-disable-next-line no-control-regex
      if (/[\u0000-\u001f]/.test(value)) throw new IcsError('Font family cannot contain control characters');
      value = value.trim();
    }
    result[key] = value;
  }
  return result as unknown as CalendarSettings;
}

/** A reminder: a display alarm that Google turns into a phone notification. Ember adds one to every new event. */
export function reminderAlarm(summary: string, minutes: number): IcsAlarm {
  return { action: 'DISPLAY', description: summary, trigger: { kind: 'relative', duration: formatDurationSeconds(-60 * minutes), related: 'START' }, extra: [] };
}

// ----- Which calendars show -----

export interface CalendarSource {
  id: string;
  name: string;
  /** The account the calendar belongs to; null for a calendar kept only on this device. */
  account: string | null;
  color?: string;
}

export interface CalendarModel {
  id: string;
  name: string;
  color: string;
  main: boolean;
  local: boolean;
}

/** The region whose holiday calendar is shown once, when the automatic choice is on. */
export const HOLIDAY_REGION = 'Romania';

/**
 * The main calendar first, then the others shown read-along. A calendar kept only on this device shows alone.
 * With a list chosen, those siblings in the main calendar's account that are in the list. With none chosen
 * (`null`), the account's own calendars plus one copy of the local public holidays; other holiday feeds and
 * Google's contact birthdays (Ember shows Contacts birthdays itself) stay hidden. The others sort by name.
 */
export function visibleCalendars(sources: CalendarSource[], mainId: string, chosen: string[] | null, region: string = HOLIDAY_REGION): CalendarSource[] {
  const main = sources.find((s) => s.id === mainId);
  if (!main) throw new IcsError('The main calendar is missing');
  if (main.account === null) return [main];
  const siblings = sources.filter((s) => s.account === main.account && s.id !== main.id);
  let others: CalendarSource[];
  if (chosen !== null) {
    others = siblings.filter((s) => chosen.includes(s.id));
  } else {
    others = [];
    let seenHolidays = false;
    for (const source of [...siblings].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      if (source.name === 'Birthdays') continue;
      if (source.name.toLowerCase().includes('holiday')) {
        if (source.name !== `Holidays in ${region}` || seenHolidays) continue;
        seenHolidays = true;
      }
      others.push(source);
    }
    others.sort((a, b) => {
      const x = a.name.toLowerCase();
      const y = b.name.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    });
  }
  return [main, ...others];
}

export function calendarModel(source: CalendarSource, mainId: string, settings: Pick<CalendarSettings, 'accent'>): CalendarModel {
  const main = source.id === mainId;
  return { id: source.id, name: source.name, color: main ? settings.accent : (source.color || settings.accent).toUpperCase(), main, local: source.account === null };
}

// ----- Contact birthdays -----

export const BIRTHDAYS_CALENDAR = { id: 'goose-contacts-birthdays', name: 'Birthdays', color: '#C78BD9' } as const;

export interface BirthdayEntry {
  uid: string;
  summary: string;
  month: number;
  day: number;
  /** The one day, for a birthday that does not repeat. */
  single: string | null;
}

/** The yearly all-day events of a birthdays file. Anything else in it is ignored. */
export function parseBirthdays(events: IcsEvent[]): BirthdayEntry[] {
  const out: BirthdayEntry[] = [];
  for (const event of events) {
    const yearly = !event.rrule || event.rrule.freq === 'YEARLY';
    if (event.uid && yearly && event.start.kind === 'date') {
      const [, m, d] = event.start.date.split('-').map(Number) as [number, number, number];
      out.push({ uid: event.uid, summary: event.summary || 'Birthday', month: m, day: d, single: event.rrule ? null : event.start.date });
    }
  }
  return out;
}

/** The birthdays in `[begin, finish)`. 29 February has no birthday in a common year. */
export function birthdayEvents(entries: BirthdayEntry[], begin: string, finish: string): CalendarEvent[] {
  const b = parseDay(begin);
  const f = parseDay(finish);
  if (b === null || f === null) throw new IcsError('The range must be days in YYYY-MM-DD format');
  const out: CalendarEvent[] = [];
  for (const entry of entries) {
    const days: string[] = [];
    if (entry.single !== null) {
      const wall = parseDay(entry.single);
      if (wall !== null && wall >= b && wall < f) days.push(entry.single);
    } else {
      for (let year = fields(b).y - 1; year < fields(f).y + 2; year++) {
        const wall = wallOf(year, entry.month, entry.day);
        if (fields(wall).m !== entry.month) continue;
        if (wall >= b && wall < f) days.push(dayKey(wall));
      }
    }
    for (const day of days) {
      out.push({
        uid: entry.uid, calendarId: BIRTHDAYS_CALENDAR.id, rid: day, summary: entry.summary, description: '', location: '',
        start: day, end: dayKey(parseDay(day)! + DAY), allDay: true, recurring: entry.single === null, editable: false, ours: false,
      });
    }
  }
  return out;
}

// ----- Saving one event -----

const NUL = '\0';

function cleanText(value: unknown, label: string, maximum: number, required = false): string {
  const raw: unknown = value === null || value === undefined ? '' : value;
  if (typeof raw !== 'string' || raw.includes(NUL) || raw.length > maximum) throw new IcsError(`${label} must be text with at most ${maximum} characters`);
  if (!required) return raw;
  const text = raw.trim();
  if (!text) throw new IcsError('Give the event a title');
  return text;
}

function parsedDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new IcsError(`${label} must be a date in YYYY-MM-DD format`);
  if (parseDay(value) === null) throw new IcsError(`${label} is not a valid date`);
  return value;
}

function parsedInstant(value: unknown, label: string): number {
  if (typeof value !== 'string' || !value.includes('T')) throw new IcsError(`${label} must include a date and time`);
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value)) throw new IcsError(`${label} must include its UTC offset, such as +03:00`);
  const instant = parseIsoInstant(value);
  if (instant === null) throw new IcsError(`${label} is not a valid date and time`);
  return instant;
}

export interface SaveInput {
  uid?: string;
  calendarId?: string;
  rid?: string;
  summary?: unknown;
  description?: unknown;
  location?: unknown;
  allDay?: unknown;
  /** A day for an all-day event, otherwise an ISO text with its offset. */
  start?: unknown;
  /** The day AFTER the last day for an all-day event, otherwise an ISO text with its offset. */
  end?: unknown;
  /** Mailgoose's quick adds: only you see them, and only Mailgoose's own marker lets it delete them again. */
  private?: unknown;
  /** For a new event: the UID to use. Saving the same thing twice finds what the first save made. */
  fixedUid?: unknown;
}

export interface SaveContext {
  /** The viewer's zone: times are stored in it. */
  zone: string;
  /** Instant of now, in milliseconds. */
  now: number;
  settings: Pick<CalendarSettings, 'reminderMinutes'>;
  /** Makes the UID of a new event. */
  newUid: () => string;
  /** The stored events with `input.uid` (an edit) or with `input.fixedUid` (a retry check). */
  stored?: IcsEvent[];
  me?: ReadonlySet<string>;
}

export interface SaveResult {
  event: IcsEvent;
  /** `unchanged`: a retry that found what the first save made, so nothing is written. */
  action: 'create' | 'update' | 'unchanged';
}

function stampValue(now: number): DateValue {
  return { kind: 'utc', local: new Date(now).toISOString().slice(0, 19) };
}

/**
 * Ember's save, without the store: checks the input, builds the event to write. An edit keeps everything the
 * form does not show (alarms, guests, other properties) and raises SEQUENCE. A series cannot be edited yet.
 */
export function prepareSave(input: SaveInput, context: SaveContext): SaveResult {
  if (typeof input !== 'object' || input === null) throw new IcsError('Event must be an object');
  if (input.rid) throw new IcsError('Recurring events are read-only in this version');
  const summary = cleanText(input.summary, 'Title', 512, true);
  const description = cleanText(input.description, 'Notes', 65536);
  const location = cleanText(input.location, 'Location', 2048);
  const allDay = input.allDay ?? false;
  if (typeof allDay !== 'boolean') throw new IcsError('All-day must be true or false');
  const isPrivate = input.private ?? false;
  if (typeof isPrivate !== 'boolean') throw new IcsError('Private must be true or false');
  const zone: Zone = context.zone === 'UTC' ? UTC_ZONE : (intlZone(context.zone) ?? (() => { throw new IcsError(`Unknown time zone: ${context.zone}`); })());
  let start: DateValue;
  let end: DateValue;
  if (allDay) {
    const s = parsedDate(input.start, 'Start');
    const e = parsedDate(input.end, 'End');
    if (!(e > s)) throw new IcsError('The event must end after it starts');
    start = { kind: 'date', date: s };
    end = { kind: 'date', date: e };
  } else {
    const s = parsedInstant(input.start, 'Start');
    const e = parsedInstant(input.end, 'End');
    if (!(e > s)) throw new IcsError('The event must end after it starts');
    const zoned = (instant: number): DateValue => ({ kind: 'zoned', tzid: context.zone, local: isoInViewerZone(instant, zone).slice(0, 19) });
    start = zoned(s);
    end = zoned(e);
  }
  let fixed: string | undefined;
  if (input.fixedUid !== undefined && input.fixedUid !== null) {
    fixed = cleanText(input.fixedUid, 'UID', 512, true);
    if (input.uid) throw new IcsError('A fixed UID is only for a new event');
  }
  const me = context.me ?? new Set<string>();
  const stored = context.stored ?? [];
  if (fixed && stored.length) {
    if (!stored.every((e) => isOurs(e, me))) throw new IcsError('An event with this UID is already on the calendar and Mailgoose did not make it');
    return { event: stored[0]!, action: 'unchanged' };
  }
  const stamp = stampValue(context.now);
  let event: IcsEvent;
  if (input.uid) {
    if (!stored.length) throw new IcsError('The event no longer exists');
    if (stored.length !== 1 || stored.some(hasRecurrence)) throw new IcsError('Recurring events are read-only in this version');
    const { duration: _duration, ...rest } = stored[0]!;
    event = { ...rest, sequence: (stored[0]!.sequence ?? 0) + 1 };
  } else {
    event = {
      uid: fixed ?? context.newUid(), start, rdates: [], exdates: [], alarms: [], attendees: [], extra: [], extraComponents: [], created: stamp,
    };
    if (context.settings.reminderMinutes >= 0) event.alarms.push(reminderAlarm(summary, context.settings.reminderMinutes));
    if (isPrivate) event = markPrivateAndOurs(event);
  }
  event.summary = summary;
  if (description) event.description = description;
  else delete event.description;
  if (location) event.location = location;
  else delete event.location;
  event.start = start;
  event.end = end;
  event.dtstamp = stamp;
  event.lastModified = stamp;
  return { event, action: input.uid ? 'update' : 'create' };
}

/** Whether an event may be deleted, as Ember decides: a single plain event, or (`series`) a whole family that is all ours. */
export function checkDelete(family: IcsEvent[], options: { series?: boolean; me?: ReadonlySet<string> } = {}): void {
  if (!family.length) throw new IcsError('The event no longer exists');
  if (options.series) {
    if (!family.every((e) => isOurs(e, options.me))) throw new IcsError('Mailgoose only deletes events it created');
    return;
  }
  if (family.length !== 1 || family.some(hasRecurrence)) throw new IcsError('Recurring events are read-only in this version');
}

// ----- Snapshots -----

export const SNAPSHOTS_KEPT = 30;
/** A burst of writes must not push out what was there before it. */
export const SNAPSHOT_PRE_BURST_MS = 30 * 60 * 1000;
const SNAPSHOT_STAMP = /\d{8}T\d{6}\.\d{6}Z/;

/** `20261201T101500.123000Z`, the stamp in a snapshot's name. */
export function snapshotStamp(now: number): string {
  const iso = new Date(now).toISOString();
  return iso.slice(0, 19).replace(/[-:]/g, '') + '.' + iso.slice(20, 23) + '000Z';
}

/**
 * Which snapshot names to delete: keep the newest 30 of a calendar, and also the newest one older than 30
 * minutes (the state before a burst of writes). A name is `<calendar>-<stamp>-<reason>-<random>.ics`.
 */
export function snapshotsToDelete(names: string[], calendarId: string, now: number): string[] {
  const previous = names.filter((n) => n.startsWith(`${calendarId}-`) && n.endsWith('.ics')).sort();
  const keep = new Set(previous.slice(-SNAPSHOTS_KEPT));
  const cutoff = snapshotStamp(now - SNAPSHOT_PRE_BURST_MS);
  for (const name of [...previous].reverse()) {
    const found = SNAPSHOT_STAMP.exec(name.slice(calendarId.length));
    if (found && found[0] < cutoff) {
      keep.add(name);
      break;
    }
  }
  return previous.filter((n) => !keep.has(n));
}

