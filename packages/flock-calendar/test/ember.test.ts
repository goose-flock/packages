// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  birthdayEvents, calendarModel, checkDelete, DEFAULT_SETTINGS, MARKER, parseBirthdays, parseIcs, prepareSave, reminderAlarm, snapshotsToDelete, snapshotStamp,
  validateSettings, visibleCalendars, withAnswer, type CalendarSource, type IcsEvent,
} from '../src/index.js';
import { ics, vevent } from './helpers.js';

describe('settings', () => {
  it('starts with Ember\'s defaults', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ weekStart: 1, hourHeight: 64, startHour: 8, reminderMinutes: 15, visibleCalendars: null, accent: '#D98B5F' });
  });
  it('applies changes and upper-cases the accent', () => {
    const next = validateSettings({ accent: '#aabbcc', weekStart: 0, reminderMinutes: -1, visibleCalendars: ['a.b-c_1'], fontFamily: '  Inter ' });
    expect(next).toMatchObject({ accent: '#AABBCC', weekStart: 0, reminderMinutes: -1, visibleCalendars: ['a.b-c_1'], fontFamily: 'Inter', hourHeight: 64 });
    expect(DEFAULT_SETTINGS.accent).toBe('#D98B5F');
  });
  it('refuses a bad value with Ember\'s words', () => {
    expect(() => validateSettings({ weekStart: 7 })).toThrow('weekStart must be an integer from 0 to 6');
    expect(() => validateSettings({ reminderMinutes: 10081 })).toThrow('reminderMinutes must be an integer from -1 to 10080');
    expect(() => validateSettings({ reminderMinutes: 1.5 })).toThrow('integer');
    expect(() => validateSettings({ reminderMinutes: true })).toThrow('integer');
    expect(() => validateSettings({ accent: 'red' })).toThrow('Accent must be a color such as #D98B5F');
    expect(() => validateSettings({ nope: 1 })).toThrow('Unknown setting: nope');
    expect(() => validateSettings({ visibleCalendars: ['a b'] })).toThrow('visibleCalendars must be null or a list of calendar identifiers');
    expect(() => validateSettings({ fontFamily: 'a\nb' })).toThrow('control characters');
    expect(() => validateSettings([])).toThrow('Settings must be an object');
  });
});

describe('reminders', () => {
  it('is a display alarm before the start', () => {
    expect(reminderAlarm('Standup', 15)).toEqual({ action: 'DISPLAY', description: 'Standup', trigger: { kind: 'relative', duration: '-PT15M', related: 'START' }, extra: [] });
    expect(reminderAlarm('x', 0).trigger).toEqual({ kind: 'relative', duration: 'PT0S', related: 'START' });
    expect(reminderAlarm('x', 1440).trigger).toMatchObject({ duration: '-P1D' });
  });
});

describe('visible calendars', () => {
  const sources: CalendarSource[] = [
    { id: 'main', name: 'me@example.test', account: 'acct', color: '#112233' },
    { id: 'cal-b', name: 'Work', account: 'acct', color: '#aa0000' },
    { id: 'cal-a', name: 'family', account: 'acct' },
    { id: 'holi2', name: 'Holidays in Romania', account: 'acct' },
    { id: 'holi1', name: 'Holidays in Romania', account: 'acct' },
    { id: 'holi3', name: 'Holidays in Germany', account: 'acct' },
    { id: 'bday', name: 'Birthdays', account: 'acct' },
    { id: 'foreign', name: 'Foreign', account: 'other' },
  ];
  it('picks the account\'s own calendars and one copy of the local holidays, sorted by name', () => {
    expect(visibleCalendars(sources, 'main', null).map((s) => s.id)).toEqual(['main', 'cal-a', 'holi1', 'cal-b']);
  });
  it('uses another region for the holidays', () => {
    expect(visibleCalendars(sources, 'main', null, 'Germany').map((s) => s.id)).toEqual(['main', 'cal-a', 'holi3', 'cal-b']);
  });
  it('shows exactly the chosen siblings, in the account\'s order, and never another account\'s', () => {
    expect(visibleCalendars(sources, 'main', ['bday', 'cal-b', 'foreign']).map((s) => s.id)).toEqual(['main', 'cal-b', 'bday']);
    expect(visibleCalendars(sources, 'main', []).map((s) => s.id)).toEqual(['main']);
  });
  it('shows a calendar kept only on this device alone', () => {
    const local: CalendarSource[] = [{ id: 'mine', name: 'Personal', account: null }, { id: 'x', name: 'Other', account: null }];
    expect(visibleCalendars(local, 'mine', null).map((s) => s.id)).toEqual(['mine']);
  });
  it('colours the main calendar with the accent and the others with their own', () => {
    expect(calendarModel(sources[0]!, 'main', { accent: '#D98B5F' })).toEqual({ id: 'main', name: 'me@example.test', color: '#D98B5F', main: true, local: false });
    expect(calendarModel(sources[1]!, 'main', { accent: '#D98B5F' }).color).toBe('#AA0000');
    expect(calendarModel(sources[2]!, 'main', { accent: '#D98B5F' }).color).toBe('#D98B5F');
  });
  it('refuses a missing main calendar', () => {
    expect(() => visibleCalendars(sources, 'nope', null)).toThrow('main calendar');
  });
});

describe('birthdays', () => {
  const file = ics(
    ...vevent('UID:b-test', 'DTSTART;VALUE=DATE:19851210', 'RRULE:FREQ=YEARLY', 'SUMMARY:Test Person'),
    ...vevent('UID:b-leap', 'DTSTART;VALUE=DATE:19960229', 'RRULE:FREQ=YEARLY', 'SUMMARY:Leap Person'),
    ...vevent('UID:b-once', 'DTSTART;VALUE=DATE:20261015', 'SUMMARY:Once'),
    ...vevent('UID:not-yearly', 'DTSTART;VALUE=DATE:20260101', 'RRULE:FREQ=MONTHLY', 'SUMMARY:No'),
    ...vevent('UID:timed', 'DTSTART:20260101T100000Z', 'RRULE:FREQ=YEARLY', 'SUMMARY:No'),
  );
  const entries = parseBirthdays(parseIcs(file).events);
  it('reads only yearly all-day events and one-off days', () => {
    expect(entries.map((e) => e.uid)).toEqual(['b-test', 'b-leap', 'b-once']);
  });
  it('lists each year, read-only, with an exclusive end', () => {
    const [e] = birthdayEvents(entries, '2027-12-01', '2028-01-01');
    expect(e).toMatchObject({ uid: 'b-test', calendarId: 'goose-contacts-birthdays', start: '2027-12-10', end: '2027-12-11', allDay: true, recurring: true, editable: false, rid: '2027-12-10' });
  });
  it('has no 29 February in a common year', () => {
    expect(birthdayEvents(entries, '2027-01-01', '2028-01-01').map((e) => e.uid)).toEqual(['b-test']);
    expect(birthdayEvents(entries, '2028-02-01', '2028-03-01').map((e) => e.start)).toEqual(['2028-02-29']);
  });
  it('shows a one-off day only once', () => {
    expect(birthdayEvents(entries, '2026-10-01', '2026-11-01').map((e) => [e.uid, e.recurring])).toEqual([['b-once', false]]);
    expect(birthdayEvents(entries, '2027-10-01', '2027-11-01')).toEqual([]);
  });
});

describe('saving an event', () => {
  const base = { zone: 'Europe/Bucharest', now: Date.parse('2026-09-28T07:00:00Z'), settings: { reminderMinutes: 15 }, newUid: () => 'new-uid@test' };
  const input = { summary: ' Studio; 2 ', description: 'Notes, here', location: 'București', start: '2026-09-29T12:15:00+03:00', end: '2026-09-29T13:15:00+03:00' };

  it('creates a timed event in the viewer\'s zone, with a reminder', () => {
    const { event, action } = prepareSave(input, base);
    expect(action).toBe('create');
    expect(event).toMatchObject({
      uid: 'new-uid@test', summary: 'Studio; 2', description: 'Notes, here', location: 'București',
      start: { kind: 'zoned', tzid: 'Europe/Bucharest', local: '2026-09-29T12:15:00' }, end: { kind: 'zoned', tzid: 'Europe/Bucharest', local: '2026-09-29T13:15:00' },
      created: { kind: 'utc', local: '2026-09-28T07:00:00' }, dtstamp: { kind: 'utc', local: '2026-09-28T07:00:00' },
    });
    expect(event.alarms).toEqual([reminderAlarm('Studio; 2', 15)]);
    expect(event.sequence).toBeUndefined();
  });
  it('turns an offset from another zone into the viewer\'s clock', () => {
    const { event } = prepareSave({ ...input, start: '2026-09-29T09:15:00Z', end: '2026-09-29T10:15:00Z' }, base);
    expect(event.start).toMatchObject({ local: '2026-09-29T12:15:00' });
  });
  it('writes the clock time of a time after the spring change', () => {
    const { event } = prepareSave({ ...input, start: '2026-03-29T03:30:00+02:00', end: '2026-03-29T04:30:00+02:00' }, { ...base, zone: 'Europe/Berlin' });
    expect(event.start).toMatchObject({ local: '2026-03-29T03:30:00' });
  });
  it('adds no reminder when the setting is -1', () => {
    expect(prepareSave(input, { ...base, settings: { reminderMinutes: -1 } }).event.alarms).toEqual([]);
  });
  it('saves an all-day event with an exclusive end', () => {
    const { event } = prepareSave({ summary: 'Trip', allDay: true, start: '2026-10-03', end: '2026-10-05' }, base);
    expect([event.start, event.end]).toEqual([{ kind: 'date', date: '2026-10-03' }, { kind: 'date', date: '2026-10-05' }]);
  });
  it('marks a private quick add as ours', () => {
    const { event } = prepareSave({ ...input, private: true }, base);
    expect(event.classification).toBe('PRIVATE');
    expect(event.extra).toEqual([{ name: MARKER, params: {}, value: 'mail' }]);
  });
  it('refuses bad input with Ember\'s words', () => {
    expect(() => prepareSave({ ...input, summary: '   ' }, base)).toThrow('Give the event a title');
    expect(() => prepareSave({ ...input, summary: 'x'.repeat(513) }, base)).toThrow('Title must be text with at most 512 characters');
    expect(() => prepareSave({ ...input, description: 'a\0b' }, base)).toThrow('Notes must be text');
    expect(() => prepareSave({ ...input, start: '2026-09-29T12:15:00' }, base)).toThrow('Start must include its UTC offset, such as +03:00');
    expect(() => prepareSave({ ...input, start: '2026-09-29' }, base)).toThrow('Start must include a date and time');
    expect(() => prepareSave({ ...input, end: '2026-09-29T12:15:00+03:00' }, base)).toThrow('The event must end after it starts');
    expect(() => prepareSave({ ...input, end: '2026-13-29T12:15:00+03:00' }, base)).toThrow('End is not a valid date and time');
    expect(() => prepareSave({ ...input, allDay: 'yes' }, base)).toThrow('All-day must be true or false');
    expect(() => prepareSave({ summary: 'x', allDay: true, start: '2026-10-03', end: '2026-10-03' }, base)).toThrow('must end after');
    expect(() => prepareSave({ summary: 'x', allDay: true, start: '2026-02-30', end: '2026-03-03' }, base)).toThrow('Start is not a valid date');
    expect(() => prepareSave({ ...input, rid: '2026-09-29' }, base)).toThrow('Recurring events are read-only in this version');
  });

  describe('editing', () => {
    const stored: IcsEvent = {
      uid: 'old@test', summary: 'Before', start: { kind: 'utc', local: '2026-09-28T08:00:00' }, duration: 'PT1H', sequence: 4, rdates: [], exdates: [],
      alarms: [reminderAlarm('Before', 30)], attendees: [], extra: [{ name: 'X-KEEP', params: {}, value: 'me' }], extraComponents: [],
    };
    it('keeps what the form does not show and raises SEQUENCE', () => {
      const { event, action } = prepareSave({ ...input, uid: 'old@test' }, { ...base, stored: [stored] });
      expect(action).toBe('update');
      expect(event.uid).toBe('old@test');
      expect(event.alarms).toEqual(stored.alarms);
      expect(event.extra).toEqual(stored.extra);
      expect(event.sequence).toBe(5);
      expect(event.duration).toBeUndefined();
      expect(event.summary).toBe('Studio; 2');
      expect(stored.summary).toBe('Before');
    });
    it('removes notes and place when they are emptied', () => {
      const { event } = prepareSave({ ...input, uid: 'old@test', description: '', location: '' }, { ...base, stored: [{ ...stored, description: 'x', location: 'y' }] });
      expect(event.description).toBeUndefined();
      expect(event.location).toBeUndefined();
    });
    it('refuses a series, or an event that is gone', () => {
      expect(() => prepareSave({ ...input, uid: 'old@test' }, { ...base, stored: [{ ...stored, rrule: { freq: 'DAILY', interval: 1 } }] })).toThrow('Recurring events are read-only in this version');
      expect(() => prepareSave({ ...input, uid: 'old@test' }, { ...base, stored: [stored, stored] })).toThrow('read-only');
      expect(() => prepareSave({ ...input, uid: 'old@test' }, { ...base, stored: [] })).toThrow('The event no longer exists');
    });
  });

  describe('a fixed UID', () => {
    const ours: IcsEvent = { uid: 'fixed', start: { kind: 'utc', local: '2026-09-28T08:00:00' }, rdates: [], exdates: [], alarms: [], attendees: [], extra: [{ name: MARKER, params: {}, value: 'mail' }], extraComponents: [] };
    it('creates with that UID', () => {
      expect(prepareSave({ ...input, fixedUid: 'fixed' }, base).event.uid).toBe('fixed');
    });
    it('finds what an earlier save made, and writes nothing', () => {
      expect(prepareSave({ ...input, fixedUid: 'fixed' }, { ...base, stored: [ours] })).toEqual({ event: ours, action: 'unchanged' });
    });
    it('refuses a UID that is taken by something that is not ours', () => {
      expect(() => prepareSave({ ...input, fixedUid: 'fixed' }, { ...base, stored: [{ ...ours, extra: [] }] })).toThrow('An event with this UID is already on the calendar and Mailgoose did not make it');
    });
    it('is only for new events', () => {
      expect(() => prepareSave({ ...input, uid: 'x', fixedUid: 'fixed' }, base)).toThrow('A fixed UID is only for a new event');
    });
  });
});

describe('deleting', () => {
  const plain: IcsEvent = { uid: 'a', start: { kind: 'utc', local: '2026-09-28T08:00:00' }, rdates: [], exdates: [], alarms: [], attendees: [], extra: [], extraComponents: [] };
  const ours: IcsEvent = { ...plain, extra: [{ name: MARKER, params: {}, value: 'mail' }] };
  it('allows one plain event and refuses a series', () => {
    expect(() => checkDelete([plain])).not.toThrow();
    expect(() => checkDelete([])).toThrow('The event no longer exists');
    expect(() => checkDelete([{ ...plain, rrule: { freq: 'DAILY', interval: 1 } }])).toThrow('Recurring events are read-only in this version');
    expect(() => checkDelete([plain, plain])).toThrow('read-only');
  });
  it('deletes a whole series only when every part is ours', () => {
    expect(() => checkDelete([ours, { ...ours, recurrenceId: { value: plain.start } }], { series: true })).not.toThrow();
    expect(() => checkDelete([ours, plain], { series: true })).toThrow('Mailgoose only deletes events it created');
    expect(() => checkDelete([], { series: true })).toThrow('The event no longer exists');
  });
});

describe('answering an invitation', () => {
  const guest = (address: string, partstat: string) => ({ name: 'ATTENDEE', params: { PARTSTAT: [partstat] }, value: `mailto:${address}` });
  const event: IcsEvent = { uid: 'a', start: { kind: 'utc', local: '2026-09-28T08:00:00' }, rdates: [], exdates: [], alarms: [], attendees: [guest('me@example.test', 'NEEDS-ACTION'), guest('you@example.test', 'NEEDS-ACTION')], extra: [], extraComponents: [] };
  it('sets only my own answer', () => {
    const next = withAnswer(event, new Set(['me@example.test']), 'ACCEPTED');
    expect(next.attendees.map((g) => g.params.PARTSTAT![0])).toEqual(['ACCEPTED', 'NEEDS-ACTION']);
    expect(event.attendees[0]!.params.PARTSTAT![0]).toBe('NEEDS-ACTION');
  });
  it('refuses when I am not a guest', () => {
    expect(() => withAnswer(event, new Set(['x@example.test']), 'DECLINED')).toThrow('You are not a guest');
  });
});

describe('snapshots', () => {
  const T = Date.parse('2026-12-01T12:00:00.000Z');
  const name = (ms: number, n: number) => `main-${snapshotStamp(ms)}-edit-${String(n).padStart(8, '0')}.ics`;
  it('stamps like Ember', () => {
    expect(snapshotStamp(Date.parse('2026-12-01T10:15:00.123Z'))).toBe('20261201T101500.123000Z');
  });
  it('keeps the newest 30', () => {
    const old = Array.from({ length: 33 }, (_, i) => name(T - (i + 1) * 3600000, i));
    expect(snapshotsToDelete(old, 'main', T)).toHaveLength(3);
    // The three oldest go.
    expect(snapshotsToDelete(old, 'main', T)).toEqual(old.slice(-3).reverse());
  });
  it('also keeps the newest one from before a burst of writes', () => {
    const old = [3, 2, 1].map((h, i) => name(T - h * 86400000, i));
    const burst = Array.from({ length: 40 }, (_, i) => name(T - 10000 * (40 - i), 100 + i));
    const deleted = snapshotsToDelete([...old, ...burst], 'main', T);
    // 43 files, 30 newest kept, plus the newest old one: 12 are deleted.
    expect(deleted).toHaveLength(12);
    expect(deleted).not.toContain(old[2]);
    expect(deleted).toContain(old[0]);
    expect(deleted).toContain(old[1]);
  });
  it('leaves another calendar\'s snapshots alone', () => {
    const others = Array.from({ length: 40 }, (_, i) => `other-${snapshotStamp(T - i * 1000)}-edit-${i}.ics`);
    expect(snapshotsToDelete(others, 'main', T)).toEqual([]);
  });
});
