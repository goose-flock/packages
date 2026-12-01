// SPDX-License-Identifier: Apache-2.0

import { allProps, escapeText, firstProp, parseComponents, serializeComponent, splitList, unescapeText, utf8Length } from './ics-lines.js';
import { formatRRule, parseRRule } from './rrule.js';
import { dateValueProp, parseDateValue, parseDuration } from './values.js';
import { buildVtimezone } from './zones.js';
import { IcsError, type AlarmTrigger, type DateValue, type IcsAlarm, type IcsCalendar, type IcsComponent, type IcsEvent, type IcsProperty, type RDate } from './types.js';
import { parseLocal } from './civil.js';

/** The most a file may hold: Ember's limit for an import. */
export const MAX_ICS_BYTES = 1_000_000;

const EVENT_PROPS = new Set([
  'UID', 'SUMMARY', 'DESCRIPTION', 'LOCATION', 'DTSTART', 'DTEND', 'DURATION', 'RRULE', 'RDATE', 'EXDATE',
  'RECURRENCE-ID', 'SEQUENCE', 'STATUS', 'CLASS', 'TRANSP', 'CREATED', 'LAST-MODIFIED', 'DTSTAMP', 'ATTENDEE', 'ORGANIZER',
]);
const CALENDAR_PROPS = new Set(['VERSION', 'PRODID', 'CALSCALE', 'METHOD']);

function text(component: IcsComponent, name: string): string | undefined {
  const p = firstProp(component, name);
  return p ? unescapeText(p.value) : undefined;
}

function dateList(properties: IcsProperty[]): DateValue[] {
  const out: DateValue[] = [];
  for (const p of properties) for (const item of splitList(p.value)) out.push(parseDateValue({ ...p, value: item }));
  return out;
}

function rdateList(properties: IcsProperty[]): RDate[] {
  const out: RDate[] = [];
  for (const p of properties) {
    const period = p.params.VALUE?.[0]?.toUpperCase() === 'PERIOD';
    for (const item of splitList(p.value)) {
      if (!period) {
        out.push({ value: parseDateValue({ ...p, value: item }) });
        continue;
      }
      const [start, end] = item.split('/');
      if (!start || !end) throw new IcsError('A repeat date has a bad period');
      const base = { ...p, params: { ...p.params, VALUE: ['DATE-TIME'] } };
      const entry: RDate = { value: parseDateValue({ ...base, value: start }) };
      if (/^[+-]?P/i.test(end)) {
        parseDuration(end);
        entry.periodDuration = end.toUpperCase();
      } else entry.periodEnd = parseDateValue({ ...base, value: end });
      out.push(entry);
    }
  }
  return out;
}

function readAlarm(component: IcsComponent): IcsAlarm {
  const trigger = firstProp(component, 'TRIGGER');
  if (!trigger) throw new IcsError('A reminder has no trigger');
  let parsed: AlarmTrigger;
  if (trigger.params.VALUE?.[0]?.toUpperCase() === 'DATE-TIME') {
    parsed = { kind: 'absolute', value: parseDateValue({ ...trigger, params: { ...trigger.params, VALUE: ['DATE-TIME'] } }) };
  } else {
    parseDuration(trigger.value);
    parsed = { kind: 'relative', duration: trigger.value.trim().toUpperCase(), related: trigger.params.RELATED?.[0]?.toUpperCase() === 'END' ? 'END' : 'START' };
  }
  const known = new Set(['ACTION', 'TRIGGER', 'DESCRIPTION', 'SUMMARY', 'REPEAT', 'DURATION']);
  const repeat = firstProp(component, 'REPEAT');
  const alarm: IcsAlarm = {
    action: (firstProp(component, 'ACTION')?.value ?? 'DISPLAY').trim().toUpperCase(),
    trigger: parsed,
    extra: component.props.filter((p) => !known.has(p.name)),
  };
  const description = text(component, 'DESCRIPTION');
  if (description !== undefined) alarm.description = description;
  const summary = text(component, 'SUMMARY');
  if (summary !== undefined) alarm.summary = summary;
  if (repeat) alarm.repeat = Number(repeat.value) || 0;
  const duration = firstProp(component, 'DURATION');
  if (duration) alarm.duration = duration.value.trim().toUpperCase();
  return alarm;
}

/** Reads a VEVENT. Throws `IcsError` with a message fit for a person when it cannot be read. */
export function eventFromComponent(component: IcsComponent): IcsEvent {
  const uid = firstProp(component, 'UID')?.value.trim();
  if (!uid) throw new IcsError('An event has no UID');
  const startProp = firstProp(component, 'DTSTART');
  if (!startProp) throw new IcsError('An event has an invalid calendar time (no start)');
  const event: IcsEvent = {
    uid: unescapeText(uid),
    start: parseDateValue(startProp),
    rdates: rdateList(allProps(component, 'RDATE')),
    exdates: dateList(allProps(component, 'EXDATE')),
    alarms: [],
    attendees: allProps(component, 'ATTENDEE'),
    extra: component.props.filter((p) => !EVENT_PROPS.has(p.name)),
    extraComponents: component.children.filter((c) => c.name !== 'VALARM'),
  };
  const summary = text(component, 'SUMMARY');
  if (summary !== undefined) event.summary = summary;
  const description = text(component, 'DESCRIPTION');
  if (description !== undefined) event.description = description;
  const location = text(component, 'LOCATION');
  if (location !== undefined) event.location = location;
  const end = firstProp(component, 'DTEND');
  const duration = firstProp(component, 'DURATION');
  if (end) event.end = parseDateValue(end);
  else if (duration) {
    parseDuration(duration.value);
    event.duration = duration.value.trim().toUpperCase();
  }
  const rrule = firstProp(component, 'RRULE');
  if (rrule) event.rrule = parseRRule(rrule.value);
  const recurrenceId = firstProp(component, 'RECURRENCE-ID');
  if (recurrenceId) {
    event.recurrenceId = { value: parseDateValue(recurrenceId) };
    if (recurrenceId.params.RANGE?.[0]?.toUpperCase() === 'THISANDFUTURE') event.recurrenceId.range = 'THISANDFUTURE';
  }
  const sequence = firstProp(component, 'SEQUENCE');
  if (sequence && /^\d+$/.test(sequence.value.trim())) event.sequence = Number(sequence.value);
  const status = firstProp(component, 'STATUS');
  if (status) event.status = status.value.trim().toUpperCase();
  const cls = firstProp(component, 'CLASS');
  if (cls) event.classification = cls.value.trim().toUpperCase();
  const transp = firstProp(component, 'TRANSP');
  if (transp) event.transp = transp.value.trim().toUpperCase();
  for (const [key, name] of [['created', 'CREATED'], ['lastModified', 'LAST-MODIFIED'], ['dtstamp', 'DTSTAMP']] as const) {
    const p = firstProp(component, name);
    if (p) {
      try {
        event[key] = parseDateValue(p);
      } catch {
        // A bad stamp does not make the event unreadable.
      }
    }
  }
  const organizer = firstProp(component, 'ORGANIZER');
  if (organizer) event.organizer = organizer;
  for (const child of component.children) if (child.name === 'VALARM') event.alarms.push(readAlarm(child));
  return event;
}

function textProp(name: string, value: string): IcsProperty {
  return { name, params: {}, value: escapeText(value) };
}

function alarmToComponent(alarm: IcsAlarm): IcsComponent {
  const props: IcsProperty[] = [{ name: 'ACTION', params: {}, value: alarm.action }];
  if (alarm.trigger.kind === 'relative') {
    props.push({ name: 'TRIGGER', params: alarm.trigger.related === 'END' ? { RELATED: ['END'] } : {}, value: alarm.trigger.duration });
  } else {
    const v = dateValueProp('TRIGGER', alarm.trigger.value);
    props.push({ name: 'TRIGGER', params: { VALUE: ['DATE-TIME'] }, value: v.value });
  }
  if (alarm.description !== undefined) props.push(textProp('DESCRIPTION', alarm.description));
  else if (alarm.action === 'DISPLAY') props.push(textProp('DESCRIPTION', alarm.summary ?? 'Reminder'));
  if (alarm.summary !== undefined) props.push(textProp('SUMMARY', alarm.summary));
  if (alarm.repeat !== undefined) props.push({ name: 'REPEAT', params: {}, value: String(alarm.repeat) });
  if (alarm.duration !== undefined) props.push({ name: 'DURATION', params: {}, value: alarm.duration });
  props.push(...alarm.extra);
  return { name: 'VALARM', props, children: [] };
}

function formatRDate(entry: RDate): IcsProperty {
  const start = dateValueProp('RDATE', entry.value);
  if (entry.periodEnd || entry.periodDuration) {
    const end = entry.periodEnd ? dateValueProp('RDATE', entry.periodEnd).value : entry.periodDuration!;
    return { name: 'RDATE', params: { ...start.params, VALUE: ['PERIOD'] }, value: `${start.value}/${end}` };
  }
  return start;
}

/** Writes a VEVENT. */
export function eventToComponent(event: IcsEvent): IcsComponent {
  const props: IcsProperty[] = [{ name: 'UID', params: {}, value: escapeText(event.uid) }];
  if (event.dtstamp) props.push(dateValueProp('DTSTAMP', event.dtstamp));
  props.push(dateValueProp('DTSTART', event.start));
  if (event.end) props.push(dateValueProp('DTEND', event.end));
  else if (event.duration) props.push({ name: 'DURATION', params: {}, value: event.duration });
  if (event.recurrenceId) {
    const v = dateValueProp('RECURRENCE-ID', event.recurrenceId.value);
    props.push(event.recurrenceId.range ? { ...v, params: { ...v.params, RANGE: [event.recurrenceId.range] } } : v);
  }
  if (event.rrule) props.push({ name: 'RRULE', params: {}, value: formatRRule(event.rrule) });
  for (const r of event.rdates) props.push(formatRDate(r));
  // One EXDATE line per zone and kind keeps each line's parameters honest.
  const groups = new Map<string, { first: IcsProperty; values: string[] }>();
  for (const x of event.exdates) {
    const p = dateValueProp('EXDATE', x);
    const key = JSON.stringify(p.params);
    const group = groups.get(key);
    if (group) group.values.push(p.value);
    else groups.set(key, { first: p, values: [p.value] });
  }
  for (const { first, values } of groups.values()) props.push({ ...first, value: values.join(',') });
  if (event.summary) props.push(textProp('SUMMARY', event.summary));
  if (event.description) props.push(textProp('DESCRIPTION', event.description));
  if (event.location) props.push(textProp('LOCATION', event.location));
  if (event.status) props.push({ name: 'STATUS', params: {}, value: event.status });
  if (event.classification) props.push({ name: 'CLASS', params: {}, value: event.classification });
  if (event.transp) props.push({ name: 'TRANSP', params: {}, value: event.transp });
  if (event.sequence !== undefined) props.push({ name: 'SEQUENCE', params: {}, value: String(event.sequence) });
  if (event.created) props.push(dateValueProp('CREATED', event.created));
  if (event.lastModified) props.push(dateValueProp('LAST-MODIFIED', event.lastModified));
  if (event.organizer) props.push(event.organizer);
  props.push(...event.attendees);
  props.push(...event.extra);
  return { name: 'VEVENT', props, children: [...event.alarms.map(alarmToComponent), ...event.extraComponents] };
}

export interface ParseOptions {
  /** Throw on the first event that cannot be read instead of listing it in `problems`. */
  strict?: boolean;
}

/** Reads a whole iCalendar file. Throws `IcsError('Not an iCalendar file')` when it holds no VCALENDAR. */
export function parseIcs(source: string, options: ParseOptions = {}): IcsCalendar {
  if (typeof source !== 'string' || !source.trim()) throw new IcsError('Not an iCalendar file');
  const roots = parseComponents(source);
  const root = roots.find((c) => c.name === 'VCALENDAR');
  if (!root) throw new IcsError('Not an iCalendar file');
  const calendar: IcsCalendar = {
    version: firstProp(root, 'VERSION')?.value.trim() || '2.0',
    events: [],
    timezones: root.children.filter((c) => c.name === 'VTIMEZONE'),
    extra: root.props.filter((p) => !CALENDAR_PROPS.has(p.name)),
    problems: [],
  };
  const prodId = firstProp(root, 'PRODID');
  if (prodId) calendar.prodId = unescapeText(prodId.value);
  const calscale = firstProp(root, 'CALSCALE');
  if (calscale) calendar.calscale = calscale.value.trim();
  const method = firstProp(root, 'METHOD');
  if (method) calendar.method = method.value.trim().toUpperCase();
  for (const child of root.children) {
    if (child.name !== 'VEVENT') continue;
    try {
      calendar.events.push(eventFromComponent(child));
    } catch (error) {
      if (options.strict || !(error instanceof IcsError)) throw error;
      const uid = firstProp(child, 'UID')?.value.trim();
      calendar.problems.push(uid ? { uid, message: error.message } : { message: error.message });
    }
  }
  return calendar;
}

export interface SerializeOptions {
  /** The PRODID line. */
  prodId?: string;
  /** Add a VTIMEZONE for every zone the events use. The default is true. */
  timezones?: boolean;
  /** Extra years of zone changes after the last event, for events that repeat with no end. The default is 20. */
  zoneHorizonYears?: number;
}

export const DEFAULT_PRODID = '-//Goose Data//Goose Flock Calendar//EN';

function yearOf(value: DateValue): number {
  return Number((value.kind === 'date' ? value.date : value.local).slice(0, 4));
}

function untilYear(event: IcsEvent): number | null {
  const rule = event.rrule;
  if (!rule) return null;
  if (rule.until) return yearOf(rule.until);
  return null;
}

/** Writes an iCalendar file: CRLF line ends, lines folded at 75 octets, a VTIMEZONE for each zone used. */
export function serializeIcs(calendar: Partial<IcsCalendar> & { events: IcsEvent[] }, options: SerializeOptions = {}): string {
  const root: IcsComponent = { name: 'VCALENDAR', props: [], children: [] };
  const add = (name: string, value: string) => root.props.push({ name, params: {}, value });
  add('VERSION', calendar.version ?? '2.0');
  add('PRODID', escapeText(options.prodId ?? calendar.prodId ?? DEFAULT_PRODID));
  add('CALSCALE', calendar.calscale ?? 'GREGORIAN');
  if (calendar.method) add('METHOD', calendar.method);
  root.props.push(...(calendar.extra ?? []));

  if (options.timezones !== false) {
    const spans = new Map<string, { from: number; to: number; open: boolean }>();
    const note = (tzid: string, value: DateValue, open: boolean) => {
      const y = yearOf(value);
      const hit = spans.get(tzid);
      if (hit) {
        hit.from = Math.min(hit.from, y);
        hit.to = Math.max(hit.to, y);
        hit.open ||= open;
      } else spans.set(tzid, { from: y, to: y, open });
    };
    for (const event of calendar.events) {
      const open = !!event.rrule && event.rrule.count === undefined && event.rrule.until === undefined;
      const lastYear = untilYear(event);
      const values: DateValue[] = [event.start, ...(event.end ? [event.end] : []), ...event.exdates, ...event.rdates.map((r) => r.value)];
      if (event.recurrenceId) values.push(event.recurrenceId.value);
      for (const v of values) if (v.kind === 'zoned') note(v.tzid, v, open);
      if (event.start.kind === 'zoned' && lastYear !== null) spans.get(event.start.tzid)!.to = Math.max(spans.get(event.start.tzid)!.to, lastYear);
      if (event.start.kind === 'zoned' && event.rrule?.count !== undefined) {
        const rule = event.rrule;
        const approx = rule.freq === 'YEARLY' ? rule.count! * rule.interval : rule.freq === 'MONTHLY' ? Math.ceil((rule.count! * rule.interval) / 12) : 1 + Math.ceil((rule.count! * rule.interval * (rule.freq === 'WEEKLY' ? 7 : 1)) / 365);
        const hit = spans.get(event.start.tzid)!;
        hit.to = Math.max(hit.to, yearOf(event.start) + approx);
      }
    }
    const own = new Map<string, IcsComponent>();
    for (const tz of calendar.timezones ?? []) {
      const id = firstProp(tz, 'TZID')?.value.trim();
      if (id) own.set(id, tz);
    }
    const horizon = options.zoneHorizonYears ?? 20;
    for (const [tzid, span] of spans) {
      const kept = own.get(tzid);
      if (kept) root.children.push(kept);
      else root.children.push(buildVtimezone(tzid, span.from, span.open ? span.to + horizon : span.to));
    }
  }
  for (const event of calendar.events) root.children.push(eventToComponent(event));
  return serializeComponent(root);
}

