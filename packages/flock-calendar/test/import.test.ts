// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { importIcs, isOurs, listEvents, MARKER, parseIcs, serializeIcs, type IcsEvent } from '../src/index.js';
import { ics, vevent } from './helpers.js';

const NOW = Date.parse('2026-12-01T10:00:00Z');
const GTB = ['BEGIN:VTIMEZONE', 'TZID:GTB Standard Time', 'BEGIN:STANDARD', 'DTSTART:16010101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0200', 'END:STANDARD', 'END:VTIMEZONE'];

const OUTLOOK = ics(
  'METHOD:REQUEST',
  ...GTB,
  ...vevent(
    'UID:series@sender.test', 'SEQUENCE:3', 'DTSTART;TZID=GTB Standard Time:20260706T100000', 'DTEND;TZID=GTB Standard Time:20260706T110000',
    'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=GTB Standard Time:20260713T100000', 'SUMMARY:Sender\'s sync', 'DESCRIPTION:Agenda',
    'ORGANIZER;CN=Sender:mailto:sender@sender.test', 'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:me@example.test',
    'BEGIN:VALARM', 'ACTION:EMAIL', 'TRIGGER:-PT1H', 'DESCRIPTION:ping', 'END:VALARM',
  ),
  ...vevent(
    'UID:series@sender.test', 'RECURRENCE-ID;TZID=GTB Standard Time:20260720T100000', 'DTSTART;TZID=GTB Standard Time:20260720T140000', 'DTEND;TZID=GTB Standard Time:20260720T150000',
    'SUMMARY:Sender\'s sync (later)', 'ATTENDEE:mailto:me@example.test',
  ),
);

function run(text: string, options: Partial<Parameters<typeof importIcs>[1]> = {}) {
  return importIcs(text, { now: NOW, ...options });
}

describe('import: what Ember removes and rewrites', () => {
  const result = run(OUTLOOK, { description: 'From the mail "Weekly sync".' });
  const [group] = result.groups;
  const [master, override] = group!.events as [IcsEvent, IcsEvent];

  it('writes one group with the series first', () => {
    expect(result.groups).toHaveLength(1);
    expect(group).toMatchObject({ uid: 'series@sender.test', action: 'create' });
    expect(master.recurrenceId).toBeUndefined();
    expect(override.recurrenceId).toBeDefined();
  });
  it('strips guests, the organizer and the sender\'s reminders', () => {
    for (const e of [master, override]) {
      expect(e.attendees).toEqual([]);
      expect(e.organizer).toBeUndefined();
    }
    expect(override.alarms).toEqual([]);
  });
  it('gives the series one reminder of our own', () => {
    expect(master.alarms).toEqual([{ action: 'DISPLAY', description: 'Sender\'s sync', trigger: { kind: 'relative', duration: '-PT15M', related: 'START' }, extra: [] }]);
  });
  it('reads the Windows zone name as its IANA zone, everywhere, and drops its definition', () => {
    expect(master.start).toEqual({ kind: 'zoned', tzid: 'Europe/Bucharest', local: '2026-07-06T10:00:00' });
    expect(master.end).toMatchObject({ tzid: 'Europe/Bucharest' });
    expect(master.exdates).toEqual([{ kind: 'zoned', tzid: 'Europe/Bucharest', local: '2026-07-13T10:00:00' }]);
    expect(override.recurrenceId!.value).toMatchObject({ tzid: 'Europe/Bucharest' });
    expect(override.start).toMatchObject({ tzid: 'Europe/Bucharest' });
    expect(result.timezones).toEqual([]);
  });
  it('makes it private and marks it, keeps UID, RRULE and SEQUENCE, and sets DTSTAMP', () => {
    for (const e of [master, override]) {
      expect(e.classification).toBe('PRIVATE');
      expect(e.extra.filter((p) => p.name === MARKER)).toEqual([{ name: MARKER, params: {}, value: 'mail' }]);
      expect(e.dtstamp).toEqual({ kind: 'utc', local: '2026-12-01T10:00:00' });
    }
    expect(master.sequence).toBe(3);
    expect(master.rrule).toMatchObject({ freq: 'WEEKLY', count: 4 });
  });
  it('appends the description to the notes', () => {
    expect(master.description).toBe('Agenda\n\nFrom the mail "Weekly sync".');
  });
  it('shows the right times: 10:00 in Bucharest in July is 09:00 in Berlin', () => {
    const shown = listEvents(group!.events, { startDay: '2026-07-01', endDay: '2026-08-01' }, { zone: 'Europe/Berlin' });
    expect(shown.map((e) => e.start)).toEqual(['2026-07-06T09:00:00+02:00', '2026-07-20T13:00:00+02:00', '2026-07-27T09:00:00+02:00']);
  });
  it('writes a file that carries none of what was removed', () => {
    const out = serializeIcs({ events: group!.events, timezones: result.timezones });
    expect(out).not.toMatch(/ATTENDEE|ORGANIZER|METHOD|GTB|ACTION:EMAIL/);
    expect(out).toContain('CLASS:PRIVATE');
    expect(out).toContain('X-MAILGOOSE-SOURCE:mail');
  });
  it('is ours', () => {
    expect(isOurs(master)).toBe(true);
  });
});

describe('import: reminders', () => {
  const single = ics(...vevent('UID:a', 'DTSTART:20261202T090000Z', 'DTEND:20261202T100000Z', 'SUMMARY:One'));
  it('adds no reminder when the setting is -1', () => {
    expect(run(single, { reminderMinutes: -1 }).groups[0]!.events[0]!.alarms).toEqual([]);
  });
  it('uses the setting\'s minutes', () => {
    expect(run(single, { reminderMinutes: 60 }).groups[0]!.events[0]!.alarms[0]!.trigger).toEqual({ kind: 'relative', duration: '-PT1H', related: 'START' });
  });
});

describe('import: zones', () => {
  it('keeps a zone the file defines itself', () => {
    const text = ics(
      'BEGIN:VTIMEZONE', 'TZID:Tower Time', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0100', 'END:STANDARD', 'END:VTIMEZONE',
      ...vevent('UID:a', 'DTSTART;TZID=Tower Time:20261202T090000', 'DTEND;TZID=Tower Time:20261202T100000', 'SUMMARY:x'),
    );
    const result = run(text);
    expect(result.groups[0]!.events[0]!.start).toMatchObject({ tzid: 'Tower Time' });
    expect(result.timezones).toHaveLength(1);
  });
  it('turns a calendar program\'s prefixed name into the IANA name', () => {
    const text = ics(...vevent('UID:a', 'DTSTART;TZID=/mozilla.org/20050126_1/Europe/Berlin:20261202T090000', 'SUMMARY:x'));
    expect(run(text).groups[0]!.events[0]!.start).toMatchObject({ tzid: 'Europe/Berlin' });
  });
  it('refuses a zone nobody knows', () => {
    const text = ics(...vevent('UID:a', 'DTSTART;TZID=Mars/Olympus:20261202T090000', 'SUMMARY:x'));
    expect(() => run(text)).toThrow('Unknown event timezone: Mars/Olympus');
  });
});

describe('import: refusals', () => {
  const one = (uid: string) => vevent(`UID:${uid}`, 'DTSTART:20261202T090000Z', 'SUMMARY:x');
  it('refuses what is not a calendar, is empty, or is too large', () => {
    expect(() => run('hello')).toThrow('Not an iCalendar file');
    expect(() => run('')).toThrow('The calendar file must be text of at most 1 MB');
    expect(() => run('a\0b')).toThrow('at most 1 MB');
    expect(() => run(ics(...one('a'), 'X-PAD:' + 'x'.repeat(1_000_001)))).toThrow('at most 1 MB');
    expect(() => run(5 as unknown as string)).toThrow('at most 1 MB');
  });
  it('refuses a file with no event or an event with no UID', () => {
    expect(() => run(ics())).toThrow('The file has no event');
    expect(() => run(ics(...vevent('DTSTART:20261202T090000Z')))).toThrow('An event has no UID');
  });
  it('refuses more than 5 distinct events but accepts 5', () => {
    const many = (n: number) => ics(...Array.from({ length: n }, (_, i) => one(`u${i}`)).flat());
    expect(run(many(5)).groups).toHaveLength(5);
    expect(() => run(many(6))).toThrow('The file has more than 5 events');
  });
  it('refuses an occurrence without its series (a partial series)', () => {
    const text = ics(...vevent('UID:a', 'RECURRENCE-ID:20261209T090000Z', 'DTSTART:20261210T090000Z', 'SUMMARY:moved'));
    expect(() => run(text)).toThrow('The file has an occurrence without its series');
  });
  it('refuses a description over 8192 characters', () => {
    expect(() => run(ics(...one('a')), { description: 'x'.repeat(8193) })).toThrow('Description must be text with at most 8192 characters');
  });
});

describe('import: the stored calendar', () => {
  const file = ics(...vevent('UID:a', 'DTSTART:20261202T090000Z', 'DTEND:20261202T100000Z', 'SEQUENCE:1', 'SUMMARY:Updated'));
  const mine = (extra: Partial<IcsEvent> = {}): IcsEvent => ({
    uid: 'a', start: { kind: 'utc', local: '2026-12-02T09:00:00' }, rdates: [], exdates: [], alarms: [], attendees: [], extra: [{ name: MARKER, params: {}, value: 'mail' }], extraComponents: [], ...extra,
  });
  it('updates the one plain event Mailgoose made earlier', () => {
    expect(run(file, { stored: [mine()] }).groups[0]!.action).toBe('update');
  });
  it('refuses an event with the same UID that Mailgoose did not make', () => {
    const theirs = mine({ extra: [] });
    expect(() => run(file, { stored: [theirs] })).toThrow('An event with this UID is already on the calendar and Mailgoose did not make it');
  });
  it('treats a guest list, or an organizer that is not me, as not ours', () => {
    expect(() => run(file, { stored: [mine({ attendees: [{ name: 'ATTENDEE', params: {}, value: 'mailto:x@example.test' }] })] })).toThrow('did not make it');
    const organized = mine({ organizer: { name: 'ORGANIZER', params: {}, value: 'mailto:boss@example.test' } });
    expect(() => run(file, { stored: [organized] })).toThrow('did not make it');
    expect(run(file, { stored: [organized], me: new Set(['boss@example.test']) }).groups[0]!.action).toBe('update');
  });
  it('knows Mailgoose\'s own line in the notes when Google dropped the marker', () => {
    expect(isOurs(mine({ extra: [], description: 'Bill\nAdded by Mailgoose from the mail "Invoice"' }))).toBe(true);
    expect(isOurs(mine({ extra: [], description: 'Nothing' }))).toBe(false);
  });
  it('refuses to update a repeating event, and removes nothing first', () => {
    const series = mine({ rrule: { freq: 'WEEKLY', interval: 1 } });
    expect(() => run(file, { stored: [series] })).toThrow('A repeating event Mailgoose added cannot be updated here; remove it and add it again');
    const repeatingFile = ics(...vevent('UID:a', 'DTSTART:20261202T090000Z', 'RRULE:FREQ=DAILY;COUNT=2', 'SUMMARY:x'));
    expect(() => run(repeatingFile, { stored: [mine()] })).toThrow('cannot be updated here');
  });
  it('checks every event before writing any: one refusal leaves all as they were', () => {
    const two = ics(...vevent('UID:a', 'DTSTART:20261202T090000Z', 'SUMMARY:x'), ...vevent('UID:b', 'DTSTART:20261203T090000Z', 'SUMMARY:y'));
    expect(() => run(two, { stored: [{ ...mine(), uid: 'b', extra: [] }] })).toThrow('did not make it');
  });
  it('round-trips an import through the file format', () => {
    const [group] = run(OUTLOOK).groups;
    const again = parseIcs(serializeIcs({ events: group!.events })).events;
    expect(again).toEqual(group!.events);
  });
});
