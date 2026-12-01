// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { fold, parseIcs, parseLine, serializeIcs, unfold, escapeText, unescapeText, parseDateValue, parseDuration, formatDurationSeconds, utf8Length, type IcsEvent } from '../src/index.js';
import { ics, vevent } from './helpers.js';

describe('lines', () => {
  it('unfolds CRLF and LF folds and drops a byte order mark', () => {
    expect(unfold('﻿SUMMARY:Hel\r\n lo\n  there\r\nUID:x')).toEqual(['SUMMARY:Hello there', 'UID:x']);
  });
  it('parses parameters, quoted values and colons in values', () => {
    const p = parseLine('ATTENDEE;CN="Doe; Jane";PARTSTAT=ACCEPTED:mailto:jane@example.test')!;
    expect(p.name).toBe('ATTENDEE');
    expect(p.params).toEqual({ CN: ['Doe; Jane'], PARTSTAT: ['ACCEPTED'] });
    expect(p.value).toBe('mailto:jane@example.test');
    expect(parseLine('no colon here')).toBeNull();
  });
  it('escapes and unescapes text', () => {
    const text = 'a, b; c\\d\nline two';
    expect(escapeText(text)).toBe('a\\, b\\; c\\\\d\\nline two');
    expect(unescapeText(escapeText(text))).toBe(text);
    expect(unescapeText('x\\Ny')).toBe('x\ny');
  });
  it('folds at 75 octets and never inside a character', () => {
    const line = 'SUMMARY:' + 'ä'.repeat(100) + '😀'.repeat(10);
    const folded = fold(line);
    for (const part of folded) expect(utf8Length(part)).toBeLessThanOrEqual(75);
    expect(unfold(folded.join('\r\n'))).toEqual([line]);
    expect(fold('SHORT:line')).toEqual(['SHORT:line']);
  });
});

describe('values', () => {
  it('reads dates, floating, UTC and zoned times', () => {
    const v = (value: string, params: Record<string, string[]> = {}) => parseDateValue({ name: 'DTSTART', params, value });
    expect(v('20261201', { VALUE: ['DATE'] })).toEqual({ kind: 'date', date: '2026-12-01' });
    expect(v('20261201T093000')).toEqual({ kind: 'floating', local: '2026-12-01T09:30:00' });
    expect(v('20261201T093000Z')).toEqual({ kind: 'utc', local: '2026-12-01T09:30:00' });
    expect(v('20261201T093000', { TZID: ['Europe/Berlin'] })).toEqual({ kind: 'zoned', local: '2026-12-01T09:30:00', tzid: 'Europe/Berlin' });
    expect(v('20261201T0930')).toEqual({ kind: 'floating', local: '2026-12-01T09:30:00' });
  });
  it('refuses times that do not exist', () => {
    const v = (value: string) => () => parseDateValue({ name: 'DTSTART', params: {}, value });
    expect(v('20260230')).toThrow('invalid calendar time');
    expect(v('20261301T000000')).toThrow('invalid calendar time');
    expect(v('20261201T250000')).toThrow('invalid calendar time');
    expect(v('soon')).toThrow('invalid calendar time');
  });
  it('reads and writes durations', () => {
    expect(parseDuration('-PT15M')).toMatchObject({ negative: true, minutes: 15 });
    expect(parseDuration('P1W')).toMatchObject({ weeks: 1 });
    expect(parseDuration('P1DT2H30M')).toMatchObject({ days: 1, hours: 2, minutes: 30 });
    expect(() => parseDuration('15 minutes')).toThrow('Not a duration');
    expect(() => parseDuration('PT')).toThrow('Not a duration');
    expect(formatDurationSeconds(-900)).toBe('-PT15M');
    expect(formatDurationSeconds(0)).toBe('PT0S');
    expect(formatDurationSeconds(90000)).toBe('P1DT1H');
    expect(formatDurationSeconds(-604800)).toBe('-P1W');
  });
});

const SAMPLE = ics(
  'X-WR-CALNAME:Test calendar',
  ...vevent(
    'UID:one@example.test',
    'DTSTAMP:20261101T080000Z',
    'DTSTART;TZID=Europe/Berlin:20261202T090000',
    'DTEND;TZID=Europe/Berlin:20261202T100000',
    'SUMMARY:Planning\\, part one',
    'DESCRIPTION:Line one\\nLine two; with semicolon',
    'LOCATION:Room 4',
    'SEQUENCE:2',
    'X-CUSTOM;FOO=bar:kept as it is',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT15M',
    'DESCRIPTION:Planning',
    'END:VALARM',
  ),
  ...vevent('UID:two@example.test', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227', 'SUMMARY:Holiday'),
);

describe('parseIcs', () => {
  const cal = parseIcs(SAMPLE);
  it('reads the calendar and its events', () => {
    expect(cal.version).toBe('2.0');
    expect(cal.prodId).toBe('-//Test//EN');
    expect(cal.extra.map((p) => p.name)).toEqual(['X-WR-CALNAME']);
    expect(cal.events).toHaveLength(2);
    const one = cal.events[0]!;
    expect(one.summary).toBe('Planning, part one');
    expect(one.description).toBe('Line one\nLine two; with semicolon');
    expect(one.start).toEqual({ kind: 'zoned', local: '2026-12-02T09:00:00', tzid: 'Europe/Berlin' });
    expect(one.sequence).toBe(2);
    expect(one.alarms).toHaveLength(1);
    expect(one.alarms[0]!.trigger).toEqual({ kind: 'relative', duration: '-PT15M', related: 'START' });
    expect(one.extra.map((p) => p.name)).toEqual(['X-CUSTOM']);
  });
  it('reads an all-day event with an exclusive end', () => {
    expect(cal.events[1]!.start).toEqual({ kind: 'date', date: '2026-12-24' });
    expect(cal.events[1]!.end).toEqual({ kind: 'date', date: '2026-12-27' });
  });
  it('lists an unreadable event as a problem and keeps the rest', () => {
    const bad = ics(...vevent('UID:bad', 'DTSTART:20261301T000000', 'SUMMARY:x'), ...vevent('UID:ok', 'DTSTART:20261201T100000Z'));
    const read = parseIcs(bad);
    expect(read.events.map((e) => e.uid)).toEqual(['ok']);
    expect(read.problems).toHaveLength(1);
    expect(read.problems[0]!.uid).toBe('bad');
    expect(read.problems[0]!.message).toContain('invalid calendar time');
    expect(() => parseIcs(bad, { strict: true })).toThrow('invalid calendar time');
  });
  it('refuses what is not a calendar', () => {
    expect(() => parseIcs('hello')).toThrow('Not an iCalendar file');
    expect(() => parseIcs('')).toThrow('Not an iCalendar file');
    expect(() => parseIcs('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nEND:VCALENDAR')).toThrow('damaged');
    expect(() => parseIcs('BEGIN:VCALENDAR\r\nVERSION:2.0')).toThrow('damaged');
  });
  it('reads LF-only files', () => {
    expect(parseIcs(SAMPLE.replace(/\r\n/g, '\n')).events).toHaveLength(2);
  });
});

describe('serializeIcs', () => {
  it('writes CRLF, folds long lines, escapes text and adds the VTIMEZONE', () => {
    const cal = parseIcs(SAMPLE);
    cal.events[0]!.description = 'x'.repeat(200) + ', ä';
    const out = serializeIcs(cal);
    expect(out.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\n')).toBe(true);
    expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(out).not.toMatch(/[^\r]\n/);
    for (const line of out.split('\r\n')) expect(utf8Length(line)).toBeLessThanOrEqual(75);
    expect(out).toContain('BEGIN:VTIMEZONE\r\nTZID:Europe/Berlin');
    expect(out).toContain('DTSTART;TZID=Europe/Berlin:20261202T090000');
    expect(out).toContain('DTSTART;VALUE=DATE:20261224');
    expect(out).toContain('SUMMARY:Planning\\, part one');
  });
  it('can leave the VTIMEZONE out', () => {
    expect(serializeIcs(parseIcs(SAMPLE), { timezones: false })).not.toContain('VTIMEZONE');
  });
  it('round-trips: parse, write, parse gives the same events', () => {
    const first = parseIcs(SAMPLE);
    const second = parseIcs(serializeIcs(first));
    expect(second.events).toEqual(first.events);
    const third = parseIcs(serializeIcs(second));
    expect(third.events).toEqual(first.events);
  });
  it('keeps what it does not understand', () => {
    const out = serializeIcs(parseIcs(SAMPLE));
    expect(out).toContain('X-CUSTOM;FOO=bar:kept as it is');
    expect(out).toContain('X-WR-CALNAME:Test calendar');
  });
});

describe('events with every kind of property', () => {
  const full: IcsEvent = {
    uid: 'full@example.test',
    summary: 'Standup',
    start: { kind: 'zoned', tzid: 'America/New_York', local: '2026-11-02T09:00:00' },
    end: { kind: 'zoned', tzid: 'America/New_York', local: '2026-11-02T09:15:00' },
    rrule: { freq: 'WEEKLY', interval: 1, byday: [{ day: 1 }, { day: 3 }], until: { kind: 'utc', local: '2027-03-01T00:00:00' }, wkst: 1 },
    rdates: [{ value: { kind: 'zoned', tzid: 'America/New_York', local: '2026-11-07T10:00:00' } }, { value: { kind: 'utc', local: '2026-11-08T10:00:00' }, periodDuration: 'PT30M' }],
    exdates: [{ kind: 'zoned', tzid: 'America/New_York', local: '2026-11-04T09:00:00' }, { kind: 'zoned', tzid: 'America/New_York', local: '2026-11-09T09:00:00' }],
    recurrenceId: undefined as never,
    status: 'CONFIRMED',
    classification: 'PRIVATE',
    transp: 'OPAQUE',
    created: { kind: 'utc', local: '2026-10-01T08:00:00' },
    lastModified: { kind: 'utc', local: '2026-10-02T08:00:00' },
    dtstamp: { kind: 'utc', local: '2026-10-02T08:00:00' },
    alarms: [
      { action: 'DISPLAY', description: 'Soon', trigger: { kind: 'relative', duration: '-PT5M', related: 'START' }, extra: [] },
      { action: 'AUDIO', trigger: { kind: 'absolute', value: { kind: 'utc', local: '2026-11-02T08:00:00' } }, repeat: 2, duration: 'PT1M', extra: [{ name: 'X-LOUD', params: {}, value: '1' }] },
    ],
    attendees: [{ name: 'ATTENDEE', params: { CN: ['Jane, Doe'], PARTSTAT: ['ACCEPTED'] }, value: 'mailto:jane@example.test' }],
    organizer: { name: 'ORGANIZER', params: { CN: ['Owner'] }, value: 'mailto:owner@example.test' },
    extra: [{ name: 'X-TEST', params: {}, value: 'v' }],
    extraComponents: [],
  };
  delete (full as { recurrenceId?: unknown }).recurrenceId;

  it('survives a write and a read unchanged', () => {
    const read = parseIcs(serializeIcs({ events: [full] })).events[0]!;
    expect(read).toEqual(full);
  });
  it('writes an override with its RANGE', () => {
    const override: IcsEvent = { ...full, uid: 'full@example.test', rrule: undefined as never, rdates: [], exdates: [], recurrenceId: { value: { kind: 'zoned', tzid: 'America/New_York', local: '2026-11-11T09:00:00' }, range: 'THISANDFUTURE' } };
    delete (override as { rrule?: unknown }).rrule;
    const read = parseIcs(serializeIcs({ events: [override] })).events[0]!;
    expect(read.recurrenceId).toEqual(override.recurrenceId);
  });
});
