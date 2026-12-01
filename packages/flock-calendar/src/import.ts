// SPDX-License-Identifier: Apache-2.0

import { MAX_ICS_BYTES, parseIcs } from './codec.js';
import { firstProp, utf8Length } from './ics-lines.js';
import { reminderAlarm } from './ember.js';
import { hasRecurrence, isOurs, isOverride, markPrivateAndOurs } from './ours.js';
import { createZoneResolver, toIanaName, UnknownZoneError, WINDOWS_ZONES } from './zones.js';
import { IcsError, type DateValue, type IcsComponent, type IcsEvent } from './types.js';

/** Ember's limit: a file may carry at most this many different events (UIDs) when it is added from mail. */
export const MAX_IMPORT_EVENTS = 5;

export interface ImportOptions {
  /** Instant of now, in milliseconds: the new DTSTAMP. */
  now: number;
  /** Minutes before the start for the one reminder the event gets; -1 adds none. The default is 15. */
  reminderMinutes?: number;
  /** Text appended to the notes of the series (the mail it came from). At most 8192 characters. */
  description?: string;
  /** The stored events that share a UID with the file, from any visible calendar. */
  stored?: IcsEvent[];
  /** The owner's own addresses, lower case. */
  me?: ReadonlySet<string>;
}

export interface ImportGroup {
  uid: string;
  /** The series first, then its changed occurrences. */
  events: IcsEvent[];
  /** `update`: replace the one plain event Mailgoose made earlier. `create`: write these. */
  action: 'create' | 'update';
}

export interface ImportResult {
  groups: ImportGroup[];
  /** The file's own zone definitions that the events still need (Windows names never are). */
  timezones: IcsComponent[];
}

function mapValue(value: DateValue, fix: (tzid: string) => string): DateValue {
  return value.kind === 'zoned' ? { ...value, tzid: fix(value.tzid) } : value;
}

/**
 * Reads an iCalendar file the way Ember adds events from mail, and says what to write. It writes nothing.
 *
 * - METHOD, ATTENDEE, ORGANIZER and every VALARM of the sender are removed, so nothing can send an email.
 * - An Outlook zone name such as `GTB Standard Time` is always stored as its IANA zone, on DTSTART, DTEND,
 *   RECURRENCE-ID, EXDATE and RDATE; its VTIMEZONE is ignored. A TZID that is neither a zone the platform
 *   knows nor defined in the file is refused.
 * - The event is CLASS:PRIVATE and carries `X-MAILGOOSE-SOURCE:mail`. UID, RRULE and SEQUENCE are kept. One
 *   default reminder is added to the series.
 * - Refused before anything is written: an event with the same UID that Mailgoose did not make, a UID that
 *   has only occurrences (RECURRENCE-ID) and no series, a repeating or multi-part event that is already
 *   stored, and more than 5 distinct UIDs.
 *
 * Throws `IcsError`; its message is fit for a person.
 */
export function importIcs(source: unknown, options: ImportOptions): ImportResult {
  if (typeof source !== 'string' || !source.trim() || source.includes('\0') || utf8Length(source) > MAX_ICS_BYTES) throw new IcsError('The calendar file must be text of at most 1 MB');
  const note = options.description ?? '';
  if (typeof note !== 'string' || note.includes('\0') || note.length > 8192) throw new IcsError('Description must be text with at most 8192 characters');
  const reminderMinutes = options.reminderMinutes ?? 15;
  const me = options.me ?? new Set<string>();

  const calendar = parseIcs(source, { strict: true });
  // A Windows name is read as its IANA zone: its own rules are never used.
  const kept = calendar.timezones.filter((tz) => !(firstProp(tz, 'TZID')?.value.trim().toLowerCase() ?? '') || !((firstProp(tz, 'TZID')?.value.trim().toLowerCase() ?? '') in WINDOWS_ZONES));
  const resolve = createZoneResolver(kept);

  const groups = new Map<string, IcsEvent[]>();
  for (const event of calendar.events) {
    const list = groups.get(event.uid);
    if (list) list.push(event);
    else groups.set(event.uid, [event]);
  }
  if (!groups.size) throw new IcsError('The file has no event');
  if (groups.size > MAX_IMPORT_EVENTS) throw new IcsError(`The file has more than ${MAX_IMPORT_EVENTS} events`);
  for (const events of groups.values()) {
    // A cancelled or moved occurrence of a series says nothing about the series.
    if (events.every(isOverride)) throw new IcsError('The file has an occurrence without its series');
  }

  const fixZone = (tzid: string): string => {
    const mapped = WINDOWS_ZONES[tzid.trim().toLowerCase()];
    if (mapped !== undefined) return mapped;
    const iana = toIanaName(tzid);
    if (iana) return iana;
    try {
      resolve(tzid);
    } catch (error) {
      if (error instanceof UnknownZoneError) throw error;
      throw error;
    }
    return tzid;
  };

  const now: DateValue = { kind: 'utc', local: new Date(options.now).toISOString().slice(0, 19) };
  const prepared = new Map<string, IcsEvent[]>();
  for (const [uid, events] of groups) {
    // The series itself first, then its changed occurrences.
    const ordered = [...events].sort((a, b) => Number(isOverride(a)) - Number(isOverride(b)));
    const out = ordered.map((original) => {
      let event: IcsEvent = {
        ...original,
        attendees: [],
        alarms: [],
        dtstamp: now,
        start: mapValue(original.start, fixZone),
        exdates: original.exdates.map((v) => mapValue(v, fixZone)),
        rdates: original.rdates.map((r) => {
          const next = { ...r, value: mapValue(r.value, fixZone) };
          if (r.periodEnd) next.periodEnd = mapValue(r.periodEnd, fixZone);
          return next;
        }),
      };
      delete event.organizer;
      if (original.end) event.end = mapValue(original.end, fixZone);
      if (original.recurrenceId) event.recurrenceId = { ...original.recurrenceId, value: mapValue(original.recurrenceId.value, fixZone) };
      event = markPrivateAndOurs(event);
      return event;
    });
    const master = out[0]!;
    if (note) {
      const existing = (master.description ?? '').replace(/\s+$/, '');
      master.description = `${existing}\n\n${note}`.trim();
    }
    if (reminderMinutes >= 0) master.alarms.push(reminderAlarm(master.summary ?? '', reminderMinutes));
    prepared.set(uid, out);
  }

  const stored = options.stored ?? [];
  const result: ImportGroup[] = [];
  // Check everything before writing anything: a refusal leaves the calendar as it was.
  for (const [uid, events] of prepared) {
    const existing = stored.filter((e) => e.uid === uid);
    if (existing.length && !existing.every((e) => isOurs(e, me))) throw new IcsError('An event with this UID is already on the calendar and Mailgoose did not make it');
    const single = events.length === 1 && existing.length === 1 && !hasRecurrence(events[0]!) && !hasRecurrence(existing[0]!);
    if (existing.length && !single) throw new IcsError('A repeating event Mailgoose added cannot be updated here; remove it and add it again');
    result.push({ uid, events, action: existing.length ? 'update' : 'create' });
  }
  return { groups: result, timezones: kept };
}
