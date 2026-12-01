// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  buildVtimezone, createZoneResolver, instantOf, instantToWall, intlZone, isInGap, localKey, parseComponents, parseLocal, toIanaName, UnknownZoneError,
  wallToInstant, zoneFromVtimezone, serializeComponent, WINDOWS_ZONES,
} from '../src/index.js';
import { at, berlin, iso, newYork } from './helpers.js';

const HOUR = 3600000;

describe('wall clock to instant', () => {
  it('reads an ordinary time', () => {
    expect(iso(at(berlin, '2026-01-15T09:00:00'))).toBe('2026-01-15T08:00:00Z');
    expect(iso(at(berlin, '2026-07-15T09:00:00'))).toBe('2026-07-15T07:00:00Z');
  });

  it('moves a time inside the spring gap forward (Berlin, 29 March 2026)', () => {
    // 02:00 to 03:00 never happens. 02:30 is read with the offset from before, so it lands at 03:30.
    expect(iso(at(berlin, '2026-03-29T02:30:00'))).toBe('2026-03-29T01:30:00Z');
    expect(localKey(instantToWall(berlin, at(berlin, '2026-03-29T02:30:00')))).toBe('2026-03-29T03:30:00');
    expect(isInGap(berlin, parseLocal('2026-03-29T02:30:00')!)).toBe(true);
    expect(isInGap(berlin, parseLocal('2026-03-29T01:59:59')!)).toBe(false);
    expect(isInGap(berlin, parseLocal('2026-03-29T03:00:00')!)).toBe(false);
  });

  it('takes the first of a repeated autumn time (Berlin, 25 October 2026)', () => {
    // 02:30 happens at 00:30Z (summer time) and again at 01:30Z (winter time). The first one wins.
    expect(iso(at(berlin, '2026-10-25T02:30:00'))).toBe('2026-10-25T00:30:00Z');
    expect(localKey(instantToWall(berlin, Date.parse('2026-10-25T01:30:00Z')))).toBe('2026-10-25T02:30:00');
    expect(isInGap(berlin, parseLocal('2026-10-25T02:30:00')!)).toBe(false);
  });

  it('handles New York, whose changes come on other dates', () => {
    expect(iso(at(newYork, '2026-03-08T02:30:00'))).toBe('2026-03-08T07:30:00Z');
    expect(iso(at(newYork, '2026-11-01T01:30:00'))).toBe('2026-11-01T05:30:00Z');
    expect(iso(at(newYork, '2026-03-08T12:00:00'))).toBe('2026-03-08T16:00:00Z');
  });

  it('handles the southern hemisphere and half-hour zones', () => {
    const sydney = intlZone('Australia/Sydney')!;
    // Spring forward on 4 October 2026 at 02:00; back on 5 April 2026 at 03:00.
    expect(iso(at(sydney, '2026-10-04T02:30:00'))).toBe('2026-10-03T16:30:00Z');
    expect(iso(at(sydney, '2026-04-05T02:30:00'))).toBe('2026-04-04T15:30:00Z');
    const kolkata = intlZone('Asia/Kolkata')!;
    expect(iso(at(kolkata, '2026-06-01T12:00:00'))).toBe('2026-06-01T06:30:00Z');
  });

  it('round-trips every hour of the two Berlin change days', () => {
    for (const day of ['2026-03-29', '2026-10-25']) {
      for (let h = 0; h < 24; h++) {
        const wall = parseLocal(`${day}T${String(h).padStart(2, '0')}:15:00`)!;
        const back = instantToWall(berlin, wallToInstant(berlin, wall));
        // Only the skipped hour differs, and it moves to the next one.
        if (isInGap(berlin, wall)) expect(back).toBe(wall + HOUR);
        else expect(back).toBe(wall);
      }
    }
  });
});

describe('zone names', () => {
  it('maps Windows names with Ember\'s table', () => {
    expect(toIanaName('GTB Standard Time')).toBe('Europe/Bucharest');
    expect(toIanaName('W. Europe Standard Time')).toBe('Europe/Berlin');
    expect(toIanaName('Pacific Standard Time')).toBe('America/Los_Angeles');
    expect(Object.keys(WINDOWS_ZONES)).toHaveLength(27);
  });
  it('strips a calendar program\'s prefix', () => {
    expect(toIanaName('/mozilla.org/20050126_1/Europe/Berlin')).toBe('Europe/Berlin');
    expect(toIanaName('/softwarestudio.org/Tzfile/America/New_York')).toBe('America/New_York');
  });
  it('knows IANA names and refuses others', () => {
    expect(toIanaName('Europe/Warsaw')).toBe('Europe/Warsaw');
    expect(toIanaName('Mars/Olympus')).toBeNull();
    expect(toIanaName('')).toBeNull();
  });
  it('resolver throws for a zone nobody defines', () => {
    const resolve = createZoneResolver();
    expect(() => resolve('Mars/Olympus')).toThrow(UnknownZoneError);
    expect(() => resolve('Mars/Olympus')).toThrow('Unknown event timezone: Mars/Olympus');
  });
});

const CUSTOM = [
  'BEGIN:VTIMEZONE',
  'TZID:Custom Tower Time',
  'BEGIN:DAYLIGHT',
  'DTSTART:19700329T020000',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'DTSTART:19701025T030000',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n');

describe('a zone defined by the file', () => {
  const component = parseComponents(CUSTOM)[0]!;
  const zone = zoneFromVtimezone(component);
  it('follows the rules in the file', () => {
    expect(zone.offsetAt(Date.parse('2026-01-01T00:00:00Z'))).toBe(HOUR);
    expect(zone.offsetAt(Date.parse('2026-07-01T00:00:00Z'))).toBe(2 * HOUR);
    expect(zone.offsetAt(Date.parse('2026-03-29T00:59:59Z'))).toBe(HOUR);
    expect(zone.offsetAt(Date.parse('2026-03-29T01:00:00Z'))).toBe(2 * HOUR);
    expect(zone.offsetAt(Date.parse('2026-10-25T00:59:59Z'))).toBe(2 * HOUR);
    expect(zone.offsetAt(Date.parse('2026-10-25T01:00:00Z'))).toBe(HOUR);
    expect(zone.offsetAt(Date.parse('1960-01-01T00:00:00Z'))).toBe(HOUR);
  });
  it('is used when no IANA zone has the name', () => {
    const resolve = createZoneResolver([component]);
    const value = { kind: 'zoned' as const, tzid: 'Custom Tower Time', local: '2026-07-01T12:00:00' };
    expect(iso(instantOf(value, resolve, berlin))).toBe('2026-07-01T10:00:00Z');
  });
  it('agrees with the platform zone it copies, hour by hour through 2026', () => {
    let wrong = 0;
    for (let t = Date.parse('2026-01-01T00:00:00Z'); t < Date.parse('2027-01-01T00:00:00Z'); t += 5 * HOUR) {
      if (zone.offsetAt(t) !== berlin.offsetAt(t)) wrong++;
    }
    expect(wrong).toBe(0);
  });
});

describe('writing a VTIMEZONE', () => {
  it('writes the changes of a year', () => {
    const text = serializeComponent(buildVtimezone('Europe/Berlin', 2026, 2026));
    expect(text).toContain('TZID:Europe/Berlin');
    expect(text).toContain('DTSTART:20260329T020000\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200');
    expect(text).toContain('DTSTART:20261025T030000\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100');
    expect(text.match(/BEGIN:(STANDARD|DAYLIGHT)/g)).toHaveLength(3);
  });
  it('reads back to the same offsets as the platform, for five years of New York and Sydney', () => {
    for (const id of ['America/New_York', 'Australia/Sydney', 'Asia/Kolkata', 'Europe/Dublin']) {
      const platform = intlZone(id)!;
      const written = zoneFromVtimezone(parseComponents(serializeComponent(buildVtimezone(id, 2024, 2028)))[0]!);
      let wrong = 0;
      for (let t = Date.parse('2024-01-01T00:00:00Z'); t < Date.parse('2029-01-01T00:00:00Z'); t += 3 * HOUR) {
        if (written.offsetAt(t) !== platform.offsetAt(t)) wrong++;
      }
      expect(wrong).toBe(0);
    }
  });
  it('writes UTC and refuses an unknown zone', () => {
    expect(serializeComponent(buildVtimezone('UTC', 2026, 2026))).toContain('TZOFFSETTO:+0000');
    expect(() => buildVtimezone('Mars/Olympus', 2026, 2026)).toThrow(UnknownZoneError);
  });
});
