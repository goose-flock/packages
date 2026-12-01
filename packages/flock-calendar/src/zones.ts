// SPDX-License-Identifier: Apache-2.0

import { DAY, HOUR, MINUTE, fields, localKey, parseLocal, wallOf } from './civil.js';
import { allProps, firstProp } from './ics-lines.js';
import { iterateStarts, parseRRule } from './rrule.js';
import { parseDateValue, parseUtcOffset, formatUtcOffset } from './values.js';
import { IcsError, type DateValue, type IcsComponent } from './types.js';

/** A time zone: how far its clock is from UTC at an instant. */
export interface Zone {
  readonly id: string;
  /** Milliseconds east of UTC at this instant. */
  offsetAt(utcMs: number): number;
}

export class UnknownZoneError extends IcsError {
  constructor(readonly tzid: string) {
    super(`Unknown event timezone: ${tzid}`);
    this.name = 'UnknownZoneError';
  }
}

export const UTC_ZONE: Zone = { id: 'UTC', offsetAt: () => 0 };

/** Windows time zone names (Outlook) by their IANA name. Ember's table, lower case keys. */
export const WINDOWS_ZONES: Readonly<Record<string, string>> = {
  'utc': 'UTC',
  'gmt standard time': 'Europe/London',
  'greenwich standard time': 'Atlantic/Reykjavik',
  'w. europe standard time': 'Europe/Berlin',
  'central europe standard time': 'Europe/Budapest',
  'central european standard time': 'Europe/Warsaw',
  'romance standard time': 'Europe/Paris',
  'gtb standard time': 'Europe/Bucharest',
  'fle standard time': 'Europe/Helsinki',
  'e. europe standard time': 'Europe/Chisinau',
  'russian standard time': 'Europe/Moscow',
  'turkey standard time': 'Europe/Istanbul',
  'arab standard time': 'Asia/Riyadh',
  'arabian standard time': 'Asia/Dubai',
  'india standard time': 'Asia/Kolkata',
  'china standard time': 'Asia/Shanghai',
  'singapore standard time': 'Asia/Singapore',
  'tokyo standard time': 'Asia/Tokyo',
  'aus eastern standard time': 'Australia/Sydney',
  'pacific standard time': 'America/Los_Angeles',
  'mountain standard time': 'America/Denver',
  'us mountain standard time': 'America/Phoenix',
  'central standard time': 'America/Chicago',
  'eastern standard time': 'America/New_York',
  'atlantic standard time': 'America/Halifax',
  'hawaiian standard time': 'Pacific/Honolulu',
  'e. south america standard time': 'America/Sao_Paulo',
};

const formatters = new Map<string, Intl.DateTimeFormat | null>();

function formatterFor(id: string): Intl.DateTimeFormat | null {
  let found = formatters.get(id);
  if (found === undefined) {
    try {
      found = new Intl.DateTimeFormat('en-US', {
        timeZone: id,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
    } catch {
      found = null;
    }
    formatters.set(id, found);
  }
  return found;
}

/** The IANA zone of this name through the platform's `Intl`, or null when the platform does not know it. */
export function intlZone(id: string): Zone | null {
  const format = formatterFor(id);
  if (!format) return null;
  return {
    id,
    offsetAt(utcMs: number): number {
      const parts = format.formatToParts(new Date(utcMs));
      const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
      const wall = wallOf(pick('year'), pick('month'), pick('day'), pick('hour') % 24, pick('minute'), pick('second'));
      return wall - Math.floor(utcMs / 1000) * 1000;
    },
  };
}

/**
 * The IANA name for a TZID: an IANA name as it is, a Windows name mapped (Ember's table), or a name with a
 * calendar vendor's prefix (`/mozilla.org/20050126_1/Europe/Berlin`) stripped. Null when none of these is a zone.
 */
export function toIanaName(tzid: string): string | null {
  const trimmed = tzid.trim();
  if (!trimmed) return null;
  const windows = WINDOWS_ZONES[trimmed.toLowerCase()];
  if (windows) return windows;
  if (formatterFor(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    // A vendor prefix: the zone is the last two, three or four segments (America/Argentina/Buenos_Aires).
    const parts = trimmed.split('/').filter(Boolean);
    for (const n of [2, 3, 4, 1]) {
      if (parts.length < n) continue;
      const candidate = parts.slice(-n).join('/');
      if (formatterFor(candidate)) return candidate;
    }
  }
  return null;
}

/** The zone of a VTIMEZONE component, from its own rules (STANDARD and DAYLIGHT parts). */
export function zoneFromVtimezone(component: IcsComponent): Zone {
  const tzid = firstProp(component, 'TZID')?.value.trim();
  if (!tzid) throw new IcsError('A time zone definition has no TZID');
  interface Transition {
    at: number;
    from: number;
    to: number;
  }
  let transitions: Transition[] | null = null;

  function build(): Transition[] {
    const list: Transition[] = [];
    for (const part of component.children) {
      if (part.name !== 'STANDARD' && part.name !== 'DAYLIGHT') continue;
      const startProp = firstProp(part, 'DTSTART');
      const fromProp = firstProp(part, 'TZOFFSETFROM');
      const toProp = firstProp(part, 'TZOFFSETTO');
      if (!startProp || !fromProp || !toProp) throw new IcsError(`The time zone ${tzid} has a part without its start or offsets`);
      const start = parseDateValue({ ...startProp, params: { ...startProp.params } });
      const startWall = parseLocal(start.kind === 'date' ? `${start.date}T00:00:00` : start.local);
      if (startWall === null) throw new IcsError(`The time zone ${tzid} has an unreadable start`);
      const from = parseUtcOffset(fromProp.value);
      const to = parseUtcOffset(toProp.value);
      const walls = new Set<number>([startWall]);
      for (const r of allProps(part, 'RDATE')) {
        for (const text of r.value.split(',')) {
          const v = parseDateValue({ ...r, value: text.split('/')[0]! });
          walls.add(parseLocal(v.kind === 'date' ? `${v.date}T00:00:00` : v.local)!);
        }
      }
      const rruleProp = firstProp(part, 'RRULE');
      if (rruleProp) {
        const rule = parseRRule(rruleProp.value);
        const lastWall = wallOf(2100, 1, 1);
        for (const wall of iterateStarts(rule, startWall, {
          pastUntil: (w) => w > lastWall || (rule.until !== undefined && w > (untilWall(rule.until) ?? Infinity)),
        })) {
          walls.add(wall);
        }
      }
      for (const wall of walls) {
        list.push({ at: wall - from, from, to });
      }
    }
    list.sort((a, b) => a.at - b.at);
    if (list.length === 0) throw new IcsError(`The time zone ${tzid} has no rules`);
    return list;
  }

  return {
    id: tzid,
    offsetAt(utcMs: number): number {
      transitions ??= build();
      let lo = 0;
      let hi = transitions.length - 1;
      if (utcMs < transitions[0]!.at) return transitions[0]!.from;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (transitions[mid]!.at <= utcMs) lo = mid;
        else hi = mid - 1;
      }
      return transitions[lo]!.to;
    },
  };
}

function untilWall(value: DateValue): number | null {
  if (value.kind === 'date') return parseLocal(`${value.date}T23:59:59`);
  return parseLocal(value.local);
}

export type ZoneResolver = (tzid: string) => Zone;

/**
 * A resolver for TZIDs. An IANA or Windows name goes to the platform's `Intl` (Ember trusts the platform's rules
 * over a file's own copy); other names need a VTIMEZONE of that name in `definitions`. Anything else throws
 * `UnknownZoneError`.
 */
export function createZoneResolver(definitions: IcsComponent[] = []): ZoneResolver {
  const cache = new Map<string, Zone>();
  return (tzid: string): Zone => {
    const hit = cache.get(tzid);
    if (hit) return hit;
    let zone: Zone | null = null;
    const iana = toIanaName(tzid);
    if (iana) zone = iana === 'UTC' ? UTC_ZONE : intlZone(iana);
    if (!zone) {
      const own = definitions.find((d) => d.name === 'VTIMEZONE' && firstProp(d, 'TZID')?.value.trim() === tzid);
      if (own) zone = zoneFromVtimezone(own);
    }
    if (!zone) throw new UnknownZoneError(tzid);
    cache.set(tzid, zone);
    return zone;
  };
}

/**
 * The instant of a wall clock reading in a zone. A reading that never happened (the hour a spring change
 * skips) is read with the offset from before the change, so it lands after the gap: 02:30 becomes 03:30. A
 * reading that happened twice (the hour an autumn change repeats) is the first one.
 */
export function wallToInstant(zone: Zone, wall: number): number {
  const a = zone.offsetAt(wall - DAY);
  const b = zone.offsetAt(wall + DAY);
  const valid: number[] = [];
  for (const offset of a === b ? [a] : [a, b]) {
    const instant = wall - offset;
    if (zone.offsetAt(instant) === offset) valid.push(instant);
  }
  return valid.length ? Math.min(...valid) : wall - a;
}

/** The wall clock reading of an instant in a zone. */
export function instantToWall(zone: Zone, instant: number): number {
  return instant + zone.offsetAt(instant);
}

/** True when this wall clock reading never happens in the zone (it falls in a spring-forward gap). */
export function isInGap(zone: Zone, wall: number): boolean {
  return instantToWall(zone, wallToInstant(zone, wall)) !== wall;
}

/** The instant a DateValue means. A whole day is its midnight; a floating time is read in `fallback`. */
export function instantOf(value: DateValue, resolve: ZoneResolver, fallback: Zone): number {
  if (value.kind === 'utc') return parseLocal(value.local)!;
  if (value.kind === 'zoned') return wallToInstant(resolve(value.tzid), parseLocal(value.local)!);
  if (value.kind === 'floating') return wallToInstant(fallback, parseLocal(value.local)!);
  return wallToInstant(fallback, parseLocal(`${value.date}T00:00:00`)!);
}

// ----- Writing a VTIMEZONE -----

interface Change {
  at: number;
  from: number;
  to: number;
}

function changesBetween(zone: Zone, fromInstant: number, toInstant: number): Change[] {
  const out: Change[] = [];
  const step = 7 * DAY;
  let t = fromInstant;
  let offset = zone.offsetAt(t);
  while (t < toInstant) {
    const next = Math.min(t + step, toInstant);
    const o = zone.offsetAt(next);
    if (o !== offset) {
      let lo = t;
      let hi = next;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (zone.offsetAt(mid) === offset) lo = mid;
        else hi = mid;
      }
      out.push({ at: hi, from: offset, to: zone.offsetAt(hi) });
      offset = zone.offsetAt(hi);
      t = hi;
      continue;
    }
    t = next;
  }
  return out;
}

function zoneAbbreviation(id: string, instant: number, offset: number): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: id, timeZoneName: 'short' }).formatToParts(new Date(instant));
    const name = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (name) return name;
  } catch {
    // Fall through to the offset.
  }
  return `UTC${formatUtcOffset(offset)}`;
}

/**
 * A VTIMEZONE component for an IANA zone, written from the platform's rules as explicit changes from
 * 1 January of `fromYear` to the end of `toYear`. Calendar programs read it, and they use their own rules for
 * the TZID anyway, so the span only has to cover the events.
 */
export function buildVtimezone(id: string, fromYear: number, toYear: number): IcsComponent {
  const zone = id === 'UTC' ? UTC_ZONE : intlZone(id);
  if (!zone) throw new UnknownZoneError(id);
  const start = wallOf(fromYear, 1, 1);
  const end = wallOf(toYear + 1, 1, 1);
  const baseline = zone.offsetAt(start);
  const changes = changesBetween(zone, start, end);
  const offsets = [baseline, ...changes.map((c) => c.to)];
  const standard = Math.min(...offsets);
  const prop = (name: string, value: string) => ({ name, params: {}, value });
  const children: IcsComponent[] = [
    {
      name: baseline > standard ? 'DAYLIGHT' : 'STANDARD',
      props: [
        prop('DTSTART', localKey(wallOf(fromYear - 1, 1, 1)).replace(/[-:]/g, '')),
        prop('TZOFFSETFROM', formatUtcOffset(baseline)),
        prop('TZOFFSETTO', formatUtcOffset(baseline)),
        prop('TZNAME', zoneAbbreviation(id, start, baseline)),
      ],
      children: [],
    },
  ];
  for (const change of changes) {
    children.push({
      name: change.to > standard ? 'DAYLIGHT' : 'STANDARD',
      props: [
        prop('DTSTART', localKey(change.at + change.from).replace(/[-:]/g, '')),
        prop('TZOFFSETFROM', formatUtcOffset(change.from)),
        prop('TZOFFSETTO', formatUtcOffset(change.to)),
        prop('TZNAME', zoneAbbreviation(id, change.at, change.to)),
      ],
      children: [],
    });
  }
  return { name: 'VTIMEZONE', props: [prop('TZID', id)], children };
}

