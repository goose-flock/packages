// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  intlZone, listEvents, parseIcs, prepareSave, serializeIcs, utf8Length, zoneFromVtimezone, type IcsCalendar, type IcsEvent, type SaveInput,
} from '../src/index.js';
import { ics, vevent } from './helpers.js';

// A made-up calendar that touches every part of the format. No real person or place.
const FIXTURE = ics(
  'X-WR-CALNAME:Fixture calendar',
  ...vevent(
    'UID:weekly@fixture.test', 'DTSTART;TZID=Europe/Berlin:20260318T093000', 'DTEND;TZID=Europe/Berlin:20260318T103000', 'RRULE:FREQ=WEEKLY;UNTIL=20261231T000000Z',
    'EXDATE;TZID=Europe/Berlin:20260401T093000,20261028T093000', 'SUMMARY:Weekly review\\, with notes', 'LOCATION:Room 3\\; floor 2', 'SEQUENCE:1',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', 'DESCRIPTION:Weekly review', 'END:VALARM',
  ),
  ...vevent('UID:weekly@fixture.test', 'RECURRENCE-ID;TZID=Europe/Berlin:20260325T093000', 'DTSTART;TZID=Europe/Berlin:20260325T150000', 'DTEND;TZID=Europe/Berlin:20260325T160000', 'SUMMARY:Weekly review (afternoon)'),
  ...vevent('UID:nightly@fixture.test', 'DTSTART;TZID=Europe/Berlin:20261023T023000', 'DTEND;TZID=Europe/Berlin:20261023T030000', 'RRULE:FREQ=DAILY;COUNT=4', 'SUMMARY:Night shift'),
  ...vevent('UID:ny@fixture.test', 'DTSTART;TZID=America/New_York:20261101T013000', 'DTEND;TZID=America/New_York:20261101T023000', 'SUMMARY:Overnight in New York'),
  ...vevent('UID:holiday@fixture.test', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261228', 'SUMMARY:Holiday ☃'),
  ...vevent('UID:birthday@fixture.test', 'DTSTART;VALUE=DATE:19960229', 'RRULE:FREQ=YEARLY', 'SUMMARY:Leap day'),
  ...vevent('UID:utc@fixture.test', 'DTSTART:20260702T080000Z', 'DTEND:20260702T090000Z', 'SUMMARY:A call in UTC', 'DESCRIPTION:' + 'Long notes with ünïcode, '.repeat(12)),
  ...vevent('UID:floating@fixture.test', 'DTSTART:20260702T120000', 'DTEND:20260702T130000', 'SUMMARY:Floating lunch'),
  ...vevent('UID:kolkata@fixture.test', 'DTSTART;TZID=Asia/Kolkata:20260601T180000', 'DTEND;TZID=Asia/Kolkata:20260601T190000', 'SUMMARY:Half hour offset'),
  ...vevent('UID:open@fixture.test', 'DTSTART;TZID=America/New_York:20261104T080000', 'DTEND;TZID=America/New_York:20261104T083000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Open ended'),
);

function shown(events: IcsEvent[], zone: string, timezones: IcsCalendar['timezones'] = []) {
  return listEvents(events, { startDay: '2026-01-01', endDay: '2027-01-01' }, { zone, calendarId: 'main' }, timezones);
}

describe('export round trip', () => {
  const original = parseIcs(FIXTURE);
  const exported = serializeIcs(original, { prodId: '-//Goose Data//Test//EN' });
  const again = parseIcs(exported);

  it('reads the fixture', () => {
    expect(original.problems).toEqual([]);
    expect(original.events).toHaveLength(10);
  });
  it('gives back the same events as data', () => {
    expect(again.events).toEqual(original.events);
    expect(parseIcs(serializeIcs(again)).events).toEqual(original.events);
  });
  it('shows the same events at the same times, in two zones', () => {
    for (const zone of ['Europe/Berlin', 'America/New_York', 'Asia/Kolkata']) {
      const before = shown(original.events, zone);
      expect(before.length).toBeGreaterThan(40);
      expect(shown(again.events, zone, again.timezones)).toEqual(before);
    }
  });
  it('is a well-formed file: CRLF, folded at 75 octets, one VTIMEZONE per zone used', () => {
    expect(exported).not.toMatch(/[^\r]\n/);
    for (const line of exported.split('\r\n')) expect(utf8Length(line)).toBeLessThanOrEqual(75);
    const zones = [...exported.matchAll(/BEGIN:VTIMEZONE\r\nTZID:([^\r]+)/g)].map((m) => m[1]);
    expect(zones.sort()).toEqual(['America/New_York', 'Asia/Kolkata', 'Europe/Berlin']);
    expect(exported).toContain('PRODID:-//Goose Data//Test//EN');
    expect(exported).toContain('X-WR-CALNAME:Fixture calendar');
  });
  it('writes zone definitions that agree with the platform at every event time', () => {
    // A program that trusts the file's VTIMEZONE rather than its own zone database must land on the same instants.
    for (const tz of again.timezones) {
      const id = tz.props.find((p) => p.name === 'TZID')!.value;
      const written = zoneFromVtimezone(tz);
      const platform = intlZone(id)!;
      const spans = id === 'America/New_York' ? ['2026-01-01', '2047-01-01'] : ['2026-01-01', '2027-01-01'];
      let wrong = 0;
      for (let t = Date.parse(`${spans[0]}T00:00:00Z`); t < Date.parse(`${spans[1]}T00:00:00Z`); t += 6 * 3600000) {
        if (written.offsetAt(t) !== platform.offsetAt(t)) wrong++;
      }
      expect(wrong).toBe(0);
    }
  });
  it('covers an open-ended series with zone changes for years ahead', () => {
    expect(exported).toContain('DTSTART:20461104T020000');
  });
  it('lets the file\'s own zone definitions stand in for a zone the platform lacks', () => {
    const text = ics(
      'BEGIN:VTIMEZONE', 'TZID:Tower Time', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'END:STANDARD', 'END:VTIMEZONE',
      ...vevent('UID:t', 'DTSTART;TZID=Tower Time:20260702T120000', 'DTEND;TZID=Tower Time:20260702T130000', 'SUMMARY:Tower'),
    );
    const cal = parseIcs(text);
    const out = parseIcs(serializeIcs(cal));
    expect(out.timezones).toHaveLength(1);
    expect(shown(out.events, 'Europe/Berlin', out.timezones)[0]!.start).toBe('2026-07-02T11:00:00+02:00');
    expect(shown(out.events, 'Europe/Berlin', out.timezones)).toEqual(shown(cal.events, 'Europe/Berlin', cal.timezones));
  });
});

describe('export of what the app saves', () => {
  const ctx = { zone: 'Europe/Berlin', now: Date.parse('2026-12-01T10:00:00Z'), settings: { reminderMinutes: 15 }, newUid: (() => { let i = 0; return () => `app-${++i}@goose.test`; })() };
  const inputs: SaveInput[] = [
    { summary: 'Dentist', start: '2026-12-03T09:00:00+01:00', end: '2026-12-03T09:45:00+01:00', location: 'Main St, 4', description: 'Bring forms;\nsecond line' },
    { summary: 'Conference', allDay: true, start: '2026-12-07', end: '2026-12-10' },
    { summary: 'Clocks change', start: '2027-03-28T01:30:00+01:00', end: '2027-03-28T03:30:00+02:00' },
  ];
  const events = inputs.map((i) => prepareSave(i, ctx).event);
  it('exports and imports to the same list, with the reminders', () => {
    const text = serializeIcs({ events });
    const back = parseIcs(text);
    expect(back.events).toEqual(events);
    expect(back.events.every((e) => e.alarms.length === 1)).toBe(true);
    const before = listEvents(events, { startDay: '2026-12-01', endDay: '2027-04-01' }, { zone: 'Europe/Berlin' });
    expect(listEvents(back.events, { startDay: '2026-12-01', endDay: '2027-04-01' }, { zone: 'Europe/Berlin' }, back.timezones)).toEqual(before);
    expect(before.map((e) => e.start)).toEqual(['2026-12-03T09:00:00+01:00', '2026-12-07', '2027-03-28T01:30:00+01:00']);
    expect(before[2]!.end).toBe('2027-03-28T03:30:00+02:00');
  });
  it('writes the reminder and the escaped notes', () => {
    const text = serializeIcs({ events });
    expect(text).toContain('BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Dentist\r\nEND:VALARM');
    expect(text).toContain('DESCRIPTION:Bring forms\\;\\nsecond line');
    expect(text).toContain('LOCATION:Main St\\, 4');
  });
});
