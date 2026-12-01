// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  agendaForDay, allDayForDay, draftFromEvent, eventFromDraft, localDateTime, newDraft, segmentsForDay, timeLabel, validateDraft, weekDays, weekNumber, weekStart,
  type CalendarEvent, type Draft,
} from '../src/index.js';
import { berlin } from './helpers.js';

let n = 0;
const timed = (start: string, end: string, summary = 'x', uid = `u${++n}`) => ({ uid, summary, allDay: false, start, end });
const allDay = (start: string, end: string, summary = 'x', uid = `u${++n}`) => ({ uid, summary, allDay: true, start, end });

describe('weeks', () => {
  it('lists the seven days of the week, by the chosen first day', () => {
    expect(weekDays('2026-12-02', 1)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(weekDays('2026-12-02', 0)[0]).toBe('2026-11-29');
    expect(weekDays('2026-12-06', 1)[0]).toBe('2026-11-30');
    expect(weekDays('2026-12-06', 0)[0]).toBe('2026-12-06');
    expect(weekDays('nope', 1)).toEqual([]);
    expect(weekStart('2026-12-02', 1)).toBe('2026-11-30');
  });
  it('numbers weeks the ISO way', () => {
    expect(weekNumber('2026-01-01')).toBe(1);
    expect(weekNumber('2026-12-31')).toBe(53);
    expect(weekNumber('2027-01-01')).toBe(53);
    expect(weekNumber('2027-01-04')).toBe(1);
    expect(weekNumber('2024-12-30')).toBe(1);
  });
});

describe('labels and lists', () => {
  it('labels an event', () => {
    expect(timeLabel(allDay('2026-12-02', '2026-12-03'), berlin)).toBe('All day');
    expect(timeLabel(timed('2026-12-02T09:00:00+01:00', '2026-12-02T10:30:00+01:00'), berlin)).toBe('09:00 – 10:30');
  });
  it('says when the clock changes during an event', () => {
    expect(timeLabel(timed('2026-03-29T01:30:00+01:00', '2026-03-29T03:30:00+02:00'), berlin)).toBe('01:30 – 03:30 · clock change');
    expect(timeLabel(timed('2026-10-25T02:30:00+02:00', '2026-10-25T02:15:00+01:00'), berlin)).toBe('02:30 – 02:15 · clock change');
  });
  it('finds the all-day events that cover a day', () => {
    const events = [allDay('2026-12-02', '2026-12-04', 'a'), allDay('2026-12-04', '2026-12-05', 'b'), timed('2026-12-02T09:00:00+01:00', '2026-12-02T10:00:00+01:00')];
    expect(allDayForDay(events, '2026-12-03').map((e) => e.summary)).toEqual(['a']);
    expect(allDayForDay(events, '2026-12-04').map((e) => e.summary)).toEqual(['b']);
  });
  it('orders a day: all-day first, then by start, then by title', () => {
    const events = [
      timed('2026-12-02T10:00:00+01:00', '2026-12-02T11:00:00+01:00', 'c'),
      timed('2026-12-02T09:00:00+01:00', '2026-12-02T10:00:00+01:00', 'b'),
      timed('2026-12-02T09:00:00+01:00', '2026-12-02T09:30:00+01:00', 'a'),
      allDay('2026-12-02', '2026-12-03', 'z'),
      timed('2026-12-03T09:00:00+01:00', '2026-12-03T10:00:00+01:00', 'tomorrow'),
    ];
    expect(agendaForDay(events, '2026-12-02', berlin).map((e) => e.summary)).toEqual(['z', 'a', 'b', 'c']);
  });
});

describe('the week grid', () => {
  it('puts overlapping events in columns and a later one back in column 0', () => {
    const events = [
      timed('2026-12-02T09:00:00+01:00', '2026-12-02T10:00:00+01:00', 'a', 'a'),
      timed('2026-12-02T09:30:00+01:00', '2026-12-02T10:30:00+01:00', 'b', 'b'),
      timed('2026-12-02T11:00:00+01:00', '2026-12-02T12:00:00+01:00', 'c', 'c'),
    ];
    const s = segmentsForDay(events, '2026-12-02', berlin);
    expect(s.map((x) => [x.event.uid, x.startMinute, x.endMinute, x.column, x.columns])).toEqual([
      ['a', 540, 600, 0, 2], ['b', 570, 630, 1, 2], ['c', 660, 720, 0, 1],
    ]);
  });
  it('reuses a column that has become free inside the same group', () => {
    const events = [
      timed('2026-12-02T09:00:00+01:00', '2026-12-02T12:00:00+01:00', 'long', 'a'),
      timed('2026-12-02T09:30:00+01:00', '2026-12-02T10:00:00+01:00', 'short', 'b'),
      timed('2026-12-02T10:30:00+01:00', '2026-12-02T11:00:00+01:00', 'later', 'c'),
    ];
    const s = segmentsForDay(events, '2026-12-02', berlin);
    expect(s.map((x) => [x.event.uid, x.column, x.columns])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 1, 2]]);
  });
  it('clips an overnight event on each day and says so', () => {
    const e = [timed('2026-12-02T23:00:00+01:00', '2026-12-03T01:00:00+01:00', 'night', 'n')];
    const first = segmentsForDay(e, '2026-12-02', berlin)[0]!;
    const second = segmentsForDay(e, '2026-12-03', berlin)[0]!;
    expect([first.startMinute, first.endMinute, first.startsBefore, first.endsAfter]).toEqual([1380, 1440, false, true]);
    expect([second.startMinute, second.endMinute, second.startsBefore, second.endsAfter]).toEqual([0, 60, true, false]);
    expect(segmentsForDay(e, '2026-12-04', berlin)).toEqual([]);
  });
  it('skips all-day events, empty events and unreadable times', () => {
    const e = [allDay('2026-12-02', '2026-12-03'), timed('2026-12-02T09:00:00+01:00', '2026-12-02T09:00:00+01:00'), timed('soon', 'later')];
    expect(segmentsForDay(e, '2026-12-02', berlin)).toEqual([]);
  });
  it('lays out the 23 hour day of the spring change by the clock', () => {
    const e = [timed('2026-03-29T01:30:00+01:00', '2026-03-29T03:30:00+02:00', 'across', 'x')];
    const s = segmentsForDay(e, '2026-03-29', berlin)[0]!;
    expect([s.startMinute, s.endMinute]).toEqual([90, 210]);
    // An event that ends at midnight reaches the bottom of the 23 hour day.
    const late = segmentsForDay([timed('2026-03-29T20:00:00+02:00', '2026-03-30T00:00:00+02:00', 'late', 'y')], '2026-03-29', berlin)[0]!;
    expect([late.startMinute, late.endMinute]).toEqual([1200, 1440]);
  });
  it('keeps the repeated autumn hour visible with its real length', () => {
    // 02:30 summer time to 02:15 winter time is 45 real minutes, though the clock goes back.
    const e = [timed('2026-10-25T02:30:00+02:00', '2026-10-25T02:15:00+01:00', 'again', 'x')];
    const s = segmentsForDay(e, '2026-10-25', berlin)[0]!;
    expect([s.startMinute, s.endMinute]).toEqual([150, 195]);
  });
  it('clips an event that spans the whole 25 hour day', () => {
    const e = [timed('2026-10-24T12:00:00+02:00', '2026-10-26T12:00:00+01:00', 'span', 'x')];
    const s = segmentsForDay(e, '2026-10-25', berlin)[0]!;
    expect([s.startMinute, s.endMinute, s.startsBefore, s.endsAfter]).toEqual([0, 1440, true, true]);
  });
});

describe('the event form', () => {
  it('refuses a time the spring change skips', () => {
    expect(localDateTime('2026-03-29', '02:30', berlin)).toBeNull();
    expect(localDateTime('2026-03-29', '03:30', berlin)).toBe(Date.parse('2026-03-29T01:30:00Z'));
    expect(localDateTime('2026-10-25', '02:30', berlin)).toBe(Date.parse('2026-10-25T00:30:00Z'));
  });
  it('refuses times that are not times', () => {
    expect(localDateTime('2026-02-30', '10:00', berlin)).toBeNull();
    expect(localDateTime('2026-12-02', '24:00', berlin)).toBeNull();
    expect(localDateTime('2026-12-02', '10:60', berlin)).toBeNull();
    expect(localDateTime('2026-12-02', '9:00', berlin)).toBeNull();
  });
  it('starts a new event on the half hour, one hour long', () => {
    const d = newDraft('2026-12-02', 9 * 60 + 10, 'main', berlin)!;
    expect([d.startDate, d.startTime, d.endDate, d.endTime, d.summary, d.allDay]).toEqual(['2026-12-02', '09:00', '2026-12-02', '10:00', '', false]);
    const late = newDraft('2026-12-02', 23 * 60 + 50, 'main', berlin)!;
    expect([late.startTime, late.endDate, late.endTime]).toEqual(['23:30', '2026-12-03', '00:30']);
    expect(newDraft('nope', 0, 'main', berlin)).toBeNull();
  });

  const event = (extra: Partial<CalendarEvent>): CalendarEvent => ({
    uid: 'a', calendarId: 'main', rid: '', summary: 'Trip', description: '', location: '', start: '', end: '', allDay: false, recurring: false, editable: true, ours: false, ...extra,
  });

  it('shows an all-day event\'s LAST day and saves the day after it', () => {
    const d = draftFromEvent(event({ allDay: true, start: '2026-10-03', end: '2026-10-05' }), berlin);
    expect([d.startDate, d.endDate]).toEqual(['2026-10-03', '2026-10-04']);
    expect(validateDraft(d, berlin)).toBe('');
    const saved = eventFromDraft(d, berlin);
    expect([saved.start, saved.end]).toEqual(['2026-10-03', '2026-10-05']);
    expect(eventFromDraft({ ...d, endDate: '2026-10-03' }, berlin).end).toBe('2026-10-04');
  });
  it('turns an edited timed event back into ISO text with the right offset', () => {
    const d = draftFromEvent(event({ start: '2026-12-02T09:00:00+01:00', end: '2026-12-02T10:00:00+01:00' }), berlin);
    expect([d.startDate, d.startTime, d.endTime]).toEqual(['2026-12-02', '09:00', '10:00']);
    const moved = eventFromDraft({ ...d, startDate: '2026-07-02', endDate: '2026-07-02' }, berlin);
    expect([moved.start, moved.end]).toEqual(['2026-07-02T09:00:00+02:00', '2026-07-02T10:00:00+02:00']);
  });
  it('keeps the exact instants of an event on the repeated autumn hour when only the title changes', () => {
    const e = event({ start: '2026-10-25T02:30:00+02:00', end: '2026-10-25T02:15:00+01:00' });
    const d: Draft = { ...draftFromEvent(e, berlin), summary: 'Renamed' };
    expect(validateDraft(d, berlin)).toBe('');
    expect(eventFromDraft(d, berlin)).toMatchObject({ summary: 'Renamed', start: e.start, end: e.end });
    // Typed fresh, the same readings are not an event: 02:15 is the first 02:15, before 02:30.
    const fresh: Draft = { ...d, originalStart: undefined, originalEnd: undefined };
    expect(validateDraft(fresh, berlin)).toBe('The event must end after it starts.');
  });
  it('says what is wrong', () => {
    const base = draftFromEvent(event({ start: '2026-12-02T09:00:00+01:00', end: '2026-12-02T10:00:00+01:00' }), berlin);
    expect(validateDraft({ ...base, summary: '  ' }, berlin)).toBe('Give this event a title.');
    expect(validateDraft({ ...base, summary: 'x'.repeat(501) }, berlin)).toBe('Keep the title under 500 characters.');
    expect(validateDraft({ ...base, endTime: '09:00' }, berlin)).toBe('The event must end after it starts.');
    expect(validateDraft({ ...base, startTime: '25:00' }, berlin)).toBe('Use valid local dates and 24-hour times (HH:MM).');
    expect(validateDraft({ ...base, startDate: '2026-03-29', endDate: '2026-03-29', startTime: '02:30', endTime: '03:30', originalStart: undefined, originalEnd: undefined }, berlin)).toBe('Use valid local dates and 24-hour times (HH:MM).');
    const day: Draft = { ...base, allDay: true, startDate: '2026-12-02', endDate: '2026-12-01' };
    expect(validateDraft(day, berlin)).toBe('The end date must be on or after the start date.');
    expect(validateDraft({ ...day, startDate: 'x' }, berlin)).toBe('Use dates in YYYY-MM-DD format.');
  });
});
