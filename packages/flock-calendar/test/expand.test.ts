// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { listEvents, parseIcs, UnknownZoneError, type CalendarEvent } from '../src/index.js';
import { ics, vevent } from './helpers.js';

function list(text: string, startDay: string, endDay: string, zone = 'Europe/Berlin', extra: Record<string, unknown> = {}): CalendarEvent[] {
  const cal = parseIcs(text);
  return listEvents(cal.events, { startDay, endDay }, { zone, calendarId: 'main', ...extra }, cal.timezones);
}
const starts = (events: CalendarEvent[]) => events.map((e) => e.start);

describe('single events', () => {
  it('shows a zoned event in the viewer\'s offset', () => {
    const [e] = list(ics(...vevent('UID:a', 'DTSTART;TZID=Europe/Berlin:20261202T090000', 'DTEND;TZID=Europe/Berlin:20261202T100000', 'SUMMARY:Planning', 'LOCATION:Room', 'DESCRIPTION:Notes')), '2026-12-01', '2026-12-08');
    expect(e).toEqual({
      uid: 'a', calendarId: 'main', rid: '', summary: 'Planning', description: 'Notes', location: 'Room', start: '2026-12-02T09:00:00+01:00',
      end: '2026-12-02T10:00:00+01:00', allDay: false, recurring: false, editable: true, ours: false,
    });
  });
  it('moves a UTC event into the viewer\'s zone, with summer time', () => {
    const [e] = list(ics(...vevent('UID:a', 'DTSTART:20260702T080000Z', 'DTEND:20260702T090000Z', 'SUMMARY:x')), '2026-07-01', '2026-07-05');
    expect([e!.start, e!.end]).toEqual(['2026-07-02T10:00:00+02:00', '2026-07-02T11:00:00+02:00']);
  });
  it('reads a floating time in the viewer\'s zone', () => {
    const text = ics(...vevent('UID:a', 'DTSTART:20260702T090000', 'DTEND:20260702T100000', 'SUMMARY:x'));
    expect(starts(list(text, '2026-07-01', '2026-07-05', 'Europe/Berlin'))).toEqual(['2026-07-02T09:00:00+02:00']);
    expect(starts(list(text, '2026-07-01', '2026-07-05', 'America/New_York'))).toEqual(['2026-07-02T09:00:00-04:00']);
  });
  it('shows the same instants from another zone', () => {
    const text = ics(...vevent('UID:a', 'DTSTART;TZID=Europe/Berlin:20260325T090000', 'DTEND;TZID=Europe/Berlin:20260325T100000', 'SUMMARY:x'));
    expect(starts(list(text, '2026-03-24', '2026-03-27', 'America/New_York'))).toEqual(['2026-03-25T04:00:00-04:00']);
  });
  it('gives an untitled event a title', () => {
    expect(list(ics(...vevent('UID:a', 'DTSTART:20261202T090000Z')), '2026-12-01', '2026-12-08')[0]!.summary).toBe('Untitled event');
  });
  it('ends an event without an end at its start, and an all-day one a day later', () => {
    const [timed] = list(ics(...vevent('UID:a', 'DTSTART;TZID=Europe/Berlin:20261202T090000', 'SUMMARY:x')), '2026-12-02', '2026-12-03');
    expect(timed!.end).toBe(timed!.start);
    const [day] = list(ics(...vevent('UID:b', 'DTSTART;VALUE=DATE:20261202', 'SUMMARY:x')), '2026-12-02', '2026-12-03');
    expect([day!.start, day!.end, day!.allDay]).toEqual(['2026-12-02', '2026-12-03', true]);
  });
  it('reads DURATION', () => {
    const [e] = list(ics(...vevent('UID:a', 'DTSTART;TZID=Europe/Berlin:20261202T090000', 'DURATION:PT1H30M', 'SUMMARY:x')), '2026-12-02', '2026-12-03');
    expect(e!.end).toBe('2026-12-02T10:30:00+01:00');
  });
});

describe('ranges', () => {
  const text = ics(
    ...vevent('UID:night', 'DTSTART;TZID=Europe/Berlin:20261202T230000', 'DTEND;TZID=Europe/Berlin:20261203T010000', 'SUMMARY:Night'),
    ...vevent('UID:trip', 'DTSTART;VALUE=DATE:20261203', 'DTEND;VALUE=DATE:20261206', 'SUMMARY:Trip'),
    ...vevent('UID:dinner', 'DTSTART;TZID=Europe/Berlin:20261204T190000', 'DTEND;TZID=Europe/Berlin:20261204T210000', 'SUMMARY:Dinner'),
  );
  it('includes an overnight event on both days', () => {
    expect(list(text, '2026-12-02', '2026-12-03').map((e) => e.uid)).toEqual(['night']);
    expect(list(text, '2026-12-03', '2026-12-04').map((e) => e.uid)).toEqual(['night', 'trip']);
  });
  it('treats the end of an all-day event as exclusive', () => {
    expect(list(text, '2026-12-05', '2026-12-06').map((e) => e.uid)).toEqual(['trip']);
    expect(list(text, '2026-12-06', '2026-12-07').map((e) => e.uid)).toEqual([]);
    expect(list(text, '2026-12-01', '2026-12-03').map((e) => e.uid)).toEqual(['night']);
  });
  it('sorts by start text, so an all-day event comes before a timed one of the same day', () => {
    expect(list(text, '2026-12-04', '2026-12-05').map((e) => e.uid)).toEqual(['trip', 'dinner']);
  });
  it('filters by the viewer\'s days, not by UTC days', () => {
    // 23:30 UTC on 27 Sept is already 28 Sept in Bucharest.
    const t = ics(...vevent('UID:a', 'DTSTART:20260927T233000Z', 'DTEND:20260928T003000Z', 'SUMMARY:x'));
    expect(list(t, '2026-09-27', '2026-09-28', 'Europe/Bucharest')).toEqual([]);
    expect(list(t, '2026-09-28', '2026-09-29', 'Europe/Bucharest')).toHaveLength(1);
  });
  it('refuses a bad range', () => {
    expect(() => list(text, '2026-12-05', '2026-12-05')).toThrow('1 to 370 days');
    expect(() => list(text, '2026-01-01', '2027-02-01')).toThrow('1 to 370 days');
    expect(() => list(text, 'soon', '2026-12-05')).toThrow('Range start');
  });
  it('refuses an event in a zone nobody knows', () => {
    const t = ics(...vevent('UID:a', 'DTSTART;TZID=Mars/Olympus:20261202T090000', 'SUMMARY:x'));
    expect(() => list(t, '2026-12-01', '2026-12-08')).toThrow(UnknownZoneError);
  });
  it('leaves out cancelled events unless asked', () => {
    const t = ics(...vevent('UID:a', 'DTSTART:20261202T090000Z', 'STATUS:CANCELLED', 'SUMMARY:x'));
    expect(list(t, '2026-12-01', '2026-12-08')).toEqual([]);
    expect(list(t, '2026-12-01', '2026-12-08', 'Europe/Berlin', { includeCancelled: true })).toHaveLength(1);
  });
});

describe('repeating events', () => {
  it('keeps the clock time across the spring change (Berlin, 29 March 2026)', () => {
    const t = ics(...vevent('UID:w', 'DTSTART;TZID=Europe/Berlin:20260325T090000', 'DTEND;TZID=Europe/Berlin:20260325T100000', 'RRULE:FREQ=WEEKLY;COUNT=3', 'SUMMARY:Weekly'));
    const events = list(t, '2026-03-23', '2026-04-13');
    expect(starts(events)).toEqual(['2026-03-25T09:00:00+01:00', '2026-04-01T09:00:00+02:00', '2026-04-08T09:00:00+02:00']);
    expect(events.every((e) => e.recurring && !e.editable)).toBe(true);
    expect(events.map((e) => e.rid)).toEqual(starts(events));
    // The same series seen from New York is 09:00 in Berlin each time: 04:00 and then 03:00.
    expect(starts(list(t, '2026-03-23', '2026-04-13', 'America/New_York'))).toEqual(['2026-03-25T04:00:00-04:00', '2026-04-01T03:00:00-04:00', '2026-04-08T03:00:00-04:00']);
  });
  it('moves a daily 02:30 event out of the spring gap and takes the first autumn 02:30', () => {
    const t = ics(...vevent('UID:d', 'DTSTART;TZID=Europe/Berlin:20260327T023000', 'DTEND;TZID=Europe/Berlin:20260327T030000', 'RRULE:FREQ=DAILY;COUNT=4', 'SUMMARY:Night'));
    expect(starts(list(t, '2026-03-26', '2026-04-02'))).toEqual(['2026-03-27T02:30:00+01:00', '2026-03-28T02:30:00+01:00', '2026-03-29T03:30:00+02:00', '2026-03-30T02:30:00+02:00']);
    const a = ics(...vevent('UID:d', 'DTSTART;TZID=Europe/Berlin:20261024T023000', 'DTEND;TZID=Europe/Berlin:20261024T030000', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:Night'));
    expect(starts(list(a, '2026-10-23', '2026-10-28'))).toEqual(['2026-10-24T02:30:00+02:00', '2026-10-25T02:30:00+02:00', '2026-10-26T02:30:00+01:00']);
  });
  it('gives an event on the autumn change day its real length', () => {
    const t = ics(...vevent('UID:d', 'DTSTART;TZID=Europe/Berlin:20261025T010000', 'DTEND;TZID=Europe/Berlin:20261025T040000', 'SUMMARY:Long night'));
    const [e] = list(t, '2026-10-25', '2026-10-26');
    expect([e!.start, e!.end]).toEqual(['2026-10-25T01:00:00+02:00', '2026-10-25T04:00:00+01:00']);
    expect((Date.parse(e!.end) - Date.parse(e!.start)) / 3600000).toBe(4);
  });
  it('applies EXDATE, RDATE and an override that moves one occurrence', () => {
    const t = ics(
      ...vevent(
        'UID:s', 'DTSTART;TZID=Europe/Berlin:20261201T100000', 'DTEND;TZID=Europe/Berlin:20261201T110000', 'RRULE:FREQ=DAILY;COUNT=5', 'SUMMARY:Series',
        'EXDATE;TZID=Europe/Berlin:20261202T100000', 'RDATE;TZID=Europe/Berlin:20261210T150000',
      ),
      ...vevent('UID:s', 'RECURRENCE-ID;TZID=Europe/Berlin:20261203T100000', 'DTSTART;TZID=Europe/Berlin:20261203T140000', 'DTEND;TZID=Europe/Berlin:20261203T150000', 'SUMMARY:Series (moved)'),
    );
    const events = list(t, '2026-12-01', '2026-12-15');
    expect(events.map((e) => `${e.start}|${e.summary}`)).toEqual([
      '2026-12-01T10:00:00+01:00|Series',
      '2026-12-03T14:00:00+01:00|Series (moved)',
      '2026-12-04T10:00:00+01:00|Series',
      '2026-12-05T10:00:00+01:00|Series',
      '2026-12-10T15:00:00+01:00|Series',
    ]);
    // The RDATE has the series' length, and the moved one is marked with the time it replaced.
    expect(events[4]!.end).toBe('2026-12-10T16:00:00+01:00');
    expect(events[1]!.rid).toBe('2026-12-03T10:00:00+01:00');
  });
  it('drops an occurrence whose override is cancelled', () => {
    const t = ics(
      ...vevent('UID:s', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:S'),
      ...vevent('UID:s', 'RECURRENCE-ID:20261202T100000Z', 'DTSTART:20261202T100000Z', 'DTEND:20261202T110000Z', 'STATUS:CANCELLED', 'SUMMARY:S'),
    );
    expect(list(t, '2026-12-01', '2026-12-10')).toHaveLength(2);
  });
  it('shows an override that moved into the range from an occurrence outside it', () => {
    const t = ics(
      ...vevent('UID:s', 'DTSTART:20261101T100000Z', 'DTEND:20261101T110000Z', 'RRULE:FREQ=WEEKLY;COUNT=3', 'SUMMARY:S'),
      ...vevent('UID:s', 'RECURRENCE-ID:20261108T100000Z', 'DTSTART:20261203T100000Z', 'DTEND:20261203T110000Z', 'SUMMARY:S moved'),
    );
    expect(list(t, '2026-12-01', '2026-12-10').map((e) => e.summary)).toEqual(['S moved']);
  });
  it('stops at UNTIL, which counts', () => {
    const t = ics(...vevent('UID:s', 'DTSTART;TZID=Europe/Berlin:20261201T100000', 'DTEND;TZID=Europe/Berlin:20261201T110000', 'RRULE:FREQ=DAILY;UNTIL=20261203T090000Z', 'SUMMARY:S'));
    expect(list(t, '2026-12-01', '2026-12-10')).toHaveLength(3);
    const t2 = ics(...vevent('UID:s', 'DTSTART;TZID=Europe/Berlin:20261201T100000', 'DTEND;TZID=Europe/Berlin:20261201T110000', 'RRULE:FREQ=DAILY;UNTIL=20261203T085959Z', 'SUMMARY:S'));
    expect(list(t2, '2026-12-01', '2026-12-10')).toHaveLength(2);
  });
  it('shows a multi-day occurrence that started before the range', () => {
    const t = ics(...vevent('UID:s', 'DTSTART;VALUE=DATE:20261204', 'DTEND;VALUE=DATE:20261207', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Weekend'));
    expect(starts(list(t, '2026-12-06', '2026-12-07'))).toEqual(['2026-12-04']);
    expect(starts(list(t, '2026-12-13', '2026-12-14'))).toEqual(['2026-12-11']);
  });
  it('finds a series far in the future quickly and correctly', () => {
    const t = ics(...vevent('UID:s', 'DTSTART;TZID=Europe/Berlin:20200106T090000', 'DTEND;TZID=Europe/Berlin:20200106T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'SUMMARY:S'));
    expect(starts(list(t, '2034-07-03', '2034-07-10'))).toEqual(['2034-07-03T09:00:00+02:00']);
  });
  it('lists a yearly all-day event every year', () => {
    const t = ics(...vevent('UID:b', 'DTSTART;VALUE=DATE:19900615', 'RRULE:FREQ=YEARLY', 'SUMMARY:Birthday'));
    expect(starts(list(t, '2027-06-01', '2027-07-01'))).toEqual(['2027-06-15']);
  });
  it('marks a series with only an EXDATE as repeating', () => {
    const t = ics(...vevent('UID:a', 'DTSTART:20261202T090000Z', 'EXDATE:20261209T090000Z', 'SUMMARY:x'));
    expect(list(t, '2026-12-01', '2026-12-08')[0]!.recurring).toBe(true);
  });
});

describe('guests', () => {
  const t = ics(...vevent('UID:g', 'DTSTART:20261202T090000Z', 'SUMMARY:Meeting', 'ORGANIZER:mailto:boss@example.test', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:me@example.test', 'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:you@example.test'));
  it('counts guests and shows my answer', () => {
    const [e] = list(t, '2026-12-01', '2026-12-08', 'Europe/Berlin', { me: new Set(['me@example.test']) });
    expect([e!.attendees, e!.partstat, e!.ours]).toEqual([2, 'ACCEPTED', false]);
  });
});
