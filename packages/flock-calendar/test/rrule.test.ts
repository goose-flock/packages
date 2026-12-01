// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { dayKey, formatRRule, iterateStarts, localKey, parseLocal, parseRRule } from '../src/index.js';

function starts(rule: string, dtstart: string, take = 10, skipBefore?: number): string[] {
  const parsed = parseRRule(rule);
  const out: string[] = [];
  for (const wall of iterateStarts(parsed, parseLocal(dtstart)!, skipBefore === undefined ? {} : { skipBefore })) {
    out.push(localKey(wall));
    if (out.length >= take) break;
  }
  return out;
}

describe('parseRRule and formatRRule', () => {
  it('round-trips a rule with many parts in a fixed order', () => {
    const text = 'FREQ=MONTHLY;INTERVAL=2;COUNT=5;BYDAY=-1FR,2MO;BYSETPOS=1;WKST=SU';
    expect(formatRRule(parseRRule(text))).toBe(text);
  });
  it('keeps parts it does not know', () => {
    expect(formatRRule(parseRRule('FREQ=DAILY;X-FOO=bar'))).toBe('FREQ=DAILY;X-FOO=bar');
  });
  it('reads UNTIL as a date or a UTC time', () => {
    expect(parseRRule('FREQ=DAILY;UNTIL=20260301').until).toEqual({ kind: 'date', date: '2026-03-01' });
    expect(parseRRule('FREQ=DAILY;UNTIL=20260301T120000Z').until).toEqual({ kind: 'utc', local: '2026-03-01T12:00:00' });
  });
  it('refuses a rule that cannot be read', () => {
    expect(() => parseRRule('INTERVAL=2')).toThrow('no frequency');
    expect(() => parseRRule('FREQ=SOMETIMES')).toThrow('unknown frequency');
    expect(() => parseRRule('FREQ=DAILY;COUNT=2;UNTIL=20260101')).toThrow('both a count and an end date');
    expect(() => parseRRule('FREQ=WEEKLY;BYDAY=XX')).toThrow('bad weekday');
    expect(() => parseRRule('FREQ=MONTHLY;BYMONTHDAY=0')).toThrow('BYMONTHDAY');
    expect(() => parseRRule('FREQ=DAILY;INTERVAL=0')).toThrow('interval');
  });
});

describe('iterateStarts', () => {
  it('lists a daily rule with an interval and a count', () => {
    expect(starts('FREQ=DAILY;INTERVAL=3;COUNT=4', '2026-03-01T09:00:00')).toEqual([
      '2026-03-01T09:00:00', '2026-03-04T09:00:00', '2026-03-07T09:00:00', '2026-03-10T09:00:00',
    ]);
  });
  it('lists a weekly rule on several days, starting with the week of DTSTART', () => {
    // 2 Dec 2026 is a Wednesday.
    expect(starts('FREQ=WEEKLY;BYDAY=MO,WE,FR', '2026-12-02T08:30:00', 5)).toEqual([
      '2026-12-02T08:30:00', '2026-12-04T08:30:00', '2026-12-07T08:30:00', '2026-12-09T08:30:00', '2026-12-11T08:30:00',
    ]);
  });
  it('uses WKST to decide which week a day belongs to for an interval of 2', () => {
    // Sunday 6 Dec 2026, every other week on SU and MO.
    const mo = starts('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=MO', '2026-12-06T10:00:00', 4);
    const su = starts('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU', '2026-12-06T10:00:00', 4);
    expect(mo).toEqual(['2026-12-06T10:00:00', '2026-12-14T10:00:00', '2026-12-20T10:00:00', '2026-12-28T10:00:00']);
    expect(su).toEqual(['2026-12-06T10:00:00', '2026-12-07T10:00:00', '2026-12-20T10:00:00', '2026-12-21T10:00:00']);
  });
  it('lists the last Friday of every month', () => {
    expect(starts('FREQ=MONTHLY;BYDAY=-1FR', '2026-01-30T17:00:00', 4)).toEqual([
      '2026-01-30T17:00:00', '2026-02-27T17:00:00', '2026-03-27T17:00:00', '2026-04-24T17:00:00',
    ]);
  });
  it('lists the last day of the month, and skips months a day does not exist in', () => {
    expect(starts('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-01-31T12:00:00', 4)).toEqual([
      '2026-01-31T12:00:00', '2026-02-28T12:00:00', '2026-03-31T12:00:00', '2026-04-30T12:00:00',
    ]);
    expect(starts('FREQ=MONTHLY', '2026-01-31T12:00:00', 4)).toEqual([
      '2026-01-31T12:00:00', '2026-03-31T12:00:00', '2026-05-31T12:00:00', '2026-07-31T12:00:00',
    ]);
  });
  it('lists 29 February only in leap years', () => {
    expect(starts('FREQ=YEARLY', '2024-02-29T00:00:00', 3)).toEqual(['2024-02-29T00:00:00', '2028-02-29T00:00:00', '2032-02-29T00:00:00']);
  });
  it('uses BYSETPOS for the last weekday of the month', () => {
    expect(starts('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '2026-01-30T00:00:00', 4)).toEqual([
      '2026-01-30T00:00:00', '2026-02-27T00:00:00', '2026-03-31T00:00:00', '2026-04-30T00:00:00',
    ]);
  });
  it('lists the fourth Thursday of November', () => {
    expect(starts('FREQ=YEARLY;BYMONTH=11;BYDAY=4TH', '2026-11-26T12:00:00', 3)).toEqual(['2026-11-26T12:00:00', '2027-11-25T12:00:00', '2028-11-23T12:00:00']);
  });
  it('counts the 20th Monday of the year when no month is given', () => {
    expect(starts('FREQ=YEARLY;BYDAY=20MO', '2026-05-18T00:00:00', 2)).toEqual(['2026-05-18T00:00:00', '2027-05-17T00:00:00']);
  });
  it('lists BYWEEKNO with ISO weeks', () => {
    expect(starts('FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO', '2026-05-11T07:00:00', 2)).toEqual(['2026-05-11T07:00:00', '2027-05-17T07:00:00']);
  });
  it('lists BYYEARDAY, positive and negative', () => {
    expect(starts('FREQ=YEARLY;BYYEARDAY=1,-1', '2026-01-01T00:00:00', 4)).toEqual([
      '2026-01-01T00:00:00', '2026-12-31T00:00:00', '2027-01-01T00:00:00', '2027-12-31T00:00:00',
    ]);
  });
  it('expands BYHOUR and BYMINUTE inside a day', () => {
    expect(starts('FREQ=DAILY;BYHOUR=9,17;BYMINUTE=0,30', '2026-03-01T09:00:00', 5)).toEqual([
      '2026-03-01T09:00:00', '2026-03-01T09:30:00', '2026-03-01T17:00:00', '2026-03-01T17:30:00', '2026-03-02T09:00:00',
    ]);
  });
  it('steps an hourly rule', () => {
    expect(starts('FREQ=HOURLY;INTERVAL=5;COUNT=3', '2026-03-01T22:00:00')).toEqual(['2026-03-01T22:00:00', '2026-03-02T03:00:00', '2026-03-02T08:00:00']);
  });
  it('stops at UNTIL, which is inclusive', () => {
    const rule = parseRRule('FREQ=DAILY;UNTIL=20260303');
    const out: string[] = [];
    for (const wall of iterateStarts(rule, parseLocal('2026-03-01T10:00:00')!, { pastUntil: (w) => dayKey(w) > '2026-03-03' })) out.push(dayKey(wall));
    expect(out).toEqual(['2026-03-01', '2026-03-02', '2026-03-03']);
  });
  it('always lists DTSTART first, even when the rule would not hit it', () => {
    expect(starts('FREQ=WEEKLY;BYDAY=MO;COUNT=3', '2026-12-02T10:00:00')).toEqual(['2026-12-02T10:00:00', '2026-12-07T10:00:00', '2026-12-14T10:00:00']);
  });
  it('gives up on a rule that can never match', () => {
    expect(starts('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', '2026-02-01T00:00:00', 5)).toEqual(['2026-02-01T00:00:00']);
  });
  it('skips ahead without changing the result', () => {
    const wall = parseLocal('2030-06-01T00:00:00')!;
    const weekly = (skip?: number) => starts('FREQ=WEEKLY;INTERVAL=3;BYDAY=TU', '2026-03-03T10:00:00', 400, skip).filter((s) => s >= '2030-06-01').slice(0, 5);
    expect(weekly(wall)).toEqual(weekly());
    const monthly = (skip?: number) => starts('FREQ=MONTHLY;INTERVAL=5;BYMONTHDAY=15', '2026-03-15T10:00:00', 100, skip).filter((s) => s >= '2030-06-01').slice(0, 4);
    expect(monthly(wall)).toEqual(monthly());
  });
});
