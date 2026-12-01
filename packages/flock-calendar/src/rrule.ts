// SPDX-License-Identifier: Apache-2.0

import { DAY, HOUR, MINUTE, SECOND, daysInMonth, fields, isLeapYear, mod, startOfDay, wallOf, weekOfYear, weekStartOf, weeksInYear } from './civil.js';
import { parseDateValue, dateValueProp } from './values.js';
import { IcsError, type DateValue, type Freq, type RRule, type WeekdayRule } from './types.js';

const FREQS: Freq[] = ['SECONDLY', 'MINUTELY', 'HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function intList(text: string, min: number, max: number, name: string, allowNegative = false, allowZero = false): number[] {
  return text.split(',').map((part) => {
    const n = Number(part);
    const ok = /^[+-]?\d+$/.test(part.trim()) && (allowZero || n !== 0) && (allowNegative ? Math.abs(n) <= max : n >= min && n <= max);
    if (!ok) throw new IcsError(`The repeat rule has a bad ${name}: ${part}`);
    return n;
  });
}

/** Reads the value of an RRULE. `dtstartTzid` is only used to read an UNTIL that carries no zone. Throws `IcsError`. */
export function parseRRule(text: string): RRule {
  const rule: Partial<RRule> & { other?: string[] } = { interval: 1 };
  for (const part of text.split(';')) {
    if (!part.trim()) continue;
    const eq = part.indexOf('=');
    if (eq < 0) throw new IcsError(`The repeat rule is not readable: ${part}`);
    const key = part.slice(0, eq).trim().toUpperCase();
    const value = part.slice(eq + 1).trim();
    switch (key) {
      case 'FREQ': {
        const freq = value.toUpperCase() as Freq;
        if (!FREQS.includes(freq)) throw new IcsError(`The repeat rule has an unknown frequency: ${value}`);
        rule.freq = freq;
        break;
      }
      case 'INTERVAL': {
        const n = Number(value);
        if (!/^\d+$/.test(value) || n < 1) throw new IcsError('The repeat rule has a bad interval');
        rule.interval = n;
        break;
      }
      case 'COUNT': {
        const n = Number(value);
        if (!/^\d+$/.test(value) || n < 1) throw new IcsError('The repeat rule has a bad count');
        rule.count = n;
        break;
      }
      case 'UNTIL':
        rule.until = parseDateValue({ name: 'UNTIL', params: {}, value });
        break;
      case 'BYSECOND': rule.bysecond = intList(value, 0, 60, 'BYSECOND', false, true); break;
      case 'BYMINUTE': rule.byminute = intList(value, 0, 59, 'BYMINUTE', false, true); break;
      case 'BYHOUR': rule.byhour = intList(value, 0, 23, 'BYHOUR', false, true); break;
      case 'BYMONTHDAY': rule.bymonthday = intList(value, 1, 31, 'BYMONTHDAY', true); break;
      case 'BYYEARDAY': rule.byyearday = intList(value, 1, 366, 'BYYEARDAY', true); break;
      case 'BYWEEKNO': rule.byweekno = intList(value, 1, 53, 'BYWEEKNO', true); break;
      case 'BYMONTH': rule.bymonth = intList(value, 1, 12, 'BYMONTH'); break;
      case 'BYSETPOS': rule.bysetpos = intList(value, 1, 366, 'BYSETPOS', true); break;
      case 'BYDAY':
        rule.byday = value.split(',').map((item): WeekdayRule => {
          const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(item.trim());
          if (!match) throw new IcsError(`The repeat rule has a bad weekday: ${item}`);
          const ord = match[1] === undefined ? undefined : Number(match[1]);
          if (ord !== undefined && (ord === 0 || Math.abs(ord) > 53)) throw new IcsError(`The repeat rule has a bad weekday: ${item}`);
          return ord === undefined ? { day: DAY_CODES.indexOf(match[2]!.toUpperCase()) } : { day: DAY_CODES.indexOf(match[2]!.toUpperCase()), ord };
        });
        break;
      case 'WKST': {
        const i = DAY_CODES.indexOf(value.toUpperCase());
        if (i < 0) throw new IcsError(`The repeat rule has a bad week start: ${value}`);
        rule.wkst = i;
        break;
      }
      default:
        (rule.other ??= []).push(`${key}=${value}`);
    }
  }
  if (!rule.freq) throw new IcsError('The repeat rule has no frequency');
  if (rule.count !== undefined && rule.until !== undefined) throw new IcsError('The repeat rule has both a count and an end date');
  return rule as RRule;
}

function formatUntil(value: DateValue): string {
  return dateValueProp('UNTIL', value).value;
}

/** The value of an RRULE for a parsed rule. The parts come in a fixed order. */
export function formatRRule(rule: RRule): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval !== 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.count !== undefined) parts.push(`COUNT=${rule.count}`);
  if (rule.until !== undefined) parts.push(`UNTIL=${formatUntil(rule.until)}`);
  if (rule.bymonth) parts.push(`BYMONTH=${rule.bymonth.join(',')}`);
  if (rule.byweekno) parts.push(`BYWEEKNO=${rule.byweekno.join(',')}`);
  if (rule.byyearday) parts.push(`BYYEARDAY=${rule.byyearday.join(',')}`);
  if (rule.bymonthday) parts.push(`BYMONTHDAY=${rule.bymonthday.join(',')}`);
  if (rule.byday) parts.push(`BYDAY=${rule.byday.map((d) => (d.ord === undefined ? '' : d.ord) + DAY_CODES[d.day]!).join(',')}`);
  if (rule.byhour) parts.push(`BYHOUR=${rule.byhour.join(',')}`);
  if (rule.byminute) parts.push(`BYMINUTE=${rule.byminute.join(',')}`);
  if (rule.bysecond) parts.push(`BYSECOND=${rule.bysecond.join(',')}`);
  if (rule.bysetpos) parts.push(`BYSETPOS=${rule.bysetpos.join(',')}`);
  if (rule.wkst !== undefined) parts.push(`WKST=${DAY_CODES[rule.wkst]}`);
  if (rule.other) parts.push(...rule.other);
  return parts.join(';');
}

export interface IterateOptions {
  /** True when this start is past the rule's end (UNTIL). The walls come in ascending order, so the walk stops there. */
  pastUntil?: (wall: number) => boolean;
  /**
   * Starts before this wall are skipped without being listed. Ignored while the rule has a COUNT, because a
   * count has to be walked from the first start.
   */
  skipBefore?: number;
  /** Safety stop: the most starts the walk will list. */
  maxStarts?: number;
}

const MAX_STARTS = 100000;

function sorted(values: number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

function monthDays(y: number, m: number): number[] {
  const out: number[] = [];
  const count = daysInMonth(y, m);
  for (let d = 1; d <= count; d++) out.push(wallOf(y, m, d));
  return out;
}

function dayOfYear(wall: number): number {
  const f = fields(wall);
  return Math.round((startOfDay(wall) - wallOf(f.y, 1, 1)) / DAY) + 1;
}

/**
 * Every start of the rule, as walls, in ascending order. The first start is always `dtstart` itself, even when
 * the rule would not hit it. Walk it with `for ... of` and stop when you have passed what you need.
 */
export function* iterateStarts(rule: RRule, dtstart: number, options: IterateOptions = {}): Generator<number> {
  const maxStarts = options.maxStarts ?? MAX_STARTS;
  const wkst = rule.wkst ?? 1;
  const dt = fields(dtstart);
  const interval = rule.interval;
  const freq = rule.freq;
  const subDaily = freq === 'HOURLY' || freq === 'MINUTELY' || freq === 'SECONDLY';

  // Defaults that tie the rule to DTSTART, as the standard says.
  let bymonth = rule.bymonth;
  let bymonthday = rule.bymonthday;
  let byday = rule.byday;
  const byyearday = rule.byyearday;
  const byweekno = rule.byweekno;
  if (freq === 'YEARLY') {
    if (!byweekno && !byyearday && !bymonthday && !byday) {
      bymonthday = [dt.d];
      bymonth ??= [dt.m];
    } else if (byweekno && !byday && !bymonthday && !byyearday) {
      byday = [{ day: dt.wd }];
    } else if (bymonth && !bymonthday && !byday && !byyearday && !byweekno) {
      bymonthday = [dt.d];
    }
  } else if (freq === 'MONTHLY') {
    if (!bymonthday && !byday && !byyearday) bymonthday = [dt.d];
  } else if (freq === 'WEEKLY') {
    if (!byday && !bymonthday && !byyearday) byday = [{ day: dt.wd }];
  }

  const hours = rule.byhour ? sorted(rule.byhour) : [dt.h];
  const minutes = rule.byminute ? sorted(rule.byminute) : [dt.mi];
  const seconds = rule.bysecond ? sorted(rule.bysecond.map((s) => Math.min(s, 59))) : [dt.s];

  const ordinalScopeIsYear = freq === 'YEARLY' && !bymonth;

  function dayMatches(wall: number): boolean {
    const f = fields(wall);
    if (bymonth && !bymonth.includes(f.m)) return false;
    if (byyearday) {
      const doy = dayOfYear(wall);
      const total = isLeapYear(f.y) ? 366 : 365;
      if (!byyearday.some((n) => (n > 0 ? n === doy : total + n + 1 === doy))) return false;
    }
    if (byweekno) {
      const wn = weekOfYear(wall, wkst);
      const total = weeksInYear(wn.year, wkst);
      if (!byweekno.some((n) => (n > 0 ? n === wn.week : total + n + 1 === wn.week))) return false;
    }
    if (bymonthday) {
      const last = daysInMonth(f.y, f.m);
      if (!bymonthday.some((n) => (n > 0 ? n === f.d : last + n + 1 === f.d))) return false;
    }
    if (byday) {
      const ok = byday.some((rule) => {
        if (rule.day !== f.wd) return false;
        if (rule.ord === undefined || !(freq === 'MONTHLY' || freq === 'YEARLY')) return true;
        let position: number;
        let fromEnd: number;
        if (ordinalScopeIsYear) {
          const doy = dayOfYear(wall);
          const total = isLeapYear(f.y) ? 366 : 365;
          position = Math.floor((doy - 1) / 7) + 1;
          fromEnd = Math.floor((total - doy) / 7) + 1;
        } else {
          position = Math.floor((f.d - 1) / 7) + 1;
          fromEnd = Math.floor((daysInMonth(f.y, f.m) - f.d) / 7) + 1;
        }
        return rule.ord > 0 ? rule.ord === position : -rule.ord === fromEnd;
      });
      if (!ok) return false;
    }
    return true;
  }

  function timesOf(day: number): number[] {
    const out: number[] = [];
    for (const h of hours) for (const mi of minutes) for (const s of seconds) out.push(day + h * HOUR + mi * MINUTE + s * SECOND);
    return out;
  }

  function setPos(list: number[]): number[] {
    if (!rule.bysetpos) return list;
    const picked = new Set<number>();
    for (const pos of rule.bysetpos) {
      const item = pos > 0 ? list[pos - 1] : list[list.length + pos];
      if (item !== undefined) picked.add(item);
    }
    return sorted([...picked]);
  }

  /** The starts of period number `k`, ascending. */
  function candidates(k: number): number[] {
    if (subDaily) {
      const unit = freq === 'HOURLY' ? HOUR : freq === 'MINUTELY' ? MINUTE : SECOND;
      const base = dtstart + k * interval * unit;
      if (!dayMatches(startOfDay(base))) return [];
      const f = fields(base);
      let list: number[];
      const day = startOfDay(base);
      if (freq === 'HOURLY') {
        if (rule.byhour && !rule.byhour.includes(f.h)) return [];
        list = [];
        for (const mi of rule.byminute ? minutes : [f.mi]) for (const s of rule.bysecond ? seconds : [f.s]) list.push(day + f.h * HOUR + mi * MINUTE + s * SECOND);
      } else if (freq === 'MINUTELY') {
        if (rule.byhour && !rule.byhour.includes(f.h)) return [];
        if (rule.byminute && !rule.byminute.includes(f.mi)) return [];
        list = [];
        for (const s of rule.bysecond ? seconds : [f.s]) list.push(day + f.h * HOUR + f.mi * MINUTE + s * SECOND);
      } else {
        if (rule.byhour && !rule.byhour.includes(f.h)) return [];
        if (rule.byminute && !rule.byminute.includes(f.mi)) return [];
        if (rule.bysecond && !rule.bysecond.includes(f.s)) return [];
        list = [base];
      }
      return setPos(sorted(list));
    }
    let days: number[];
    if (freq === 'DAILY') {
      days = [startOfDay(dtstart) + k * interval * DAY];
    } else if (freq === 'WEEKLY') {
      const start = weekStartOf(dtstart, wkst) + k * interval * 7 * DAY;
      days = [0, 1, 2, 3, 4, 5, 6].map((i) => start + i * DAY);
    } else if (freq === 'MONTHLY') {
      const index = dt.y * 12 + (dt.m - 1) + k * interval;
      days = monthDays(Math.floor(index / 12), mod(index, 12) + 1);
    } else {
      const y = dt.y + k * interval;
      days = [];
      for (let m = 1; m <= 12; m++) if (!bymonth || bymonth.includes(m)) days.push(...monthDays(y, m));
    }
    const list: number[] = [];
    for (const day of days) if (dayMatches(day)) list.push(...timesOf(day));
    return setPos(sorted(list));
  }

  // Where to start walking.
  let k = 0;
  if (rule.count === undefined && options.skipBefore !== undefined && options.skipBefore > dtstart) {
    const target = options.skipBefore;
    if (subDaily) {
      const unit = freq === 'HOURLY' ? HOUR : freq === 'MINUTELY' ? MINUTE : SECOND;
      k = Math.max(0, Math.floor((target - dtstart) / (interval * unit)) - 1);
    } else if (freq === 'DAILY') {
      k = Math.max(0, Math.floor((target - startOfDay(dtstart)) / (interval * DAY)) - 1);
    } else if (freq === 'WEEKLY') {
      k = Math.max(0, Math.floor((target - weekStartOf(dtstart, wkst)) / (interval * 7 * DAY)) - 1);
    } else if (freq === 'MONTHLY') {
      const t = fields(target);
      k = Math.max(0, Math.floor((t.y * 12 + t.m - (dt.y * 12 + dt.m)) / interval) - 1);
    } else {
      k = Math.max(0, Math.floor((fields(target).y - dt.y) / interval) - 1);
    }
  }

  let emitted = 0;
  const matchesStart = candidates(0).includes(dtstart);
  if (!matchesStart) {
    if (options.pastUntil?.(dtstart)) return;
    yield dtstart;
    emitted++;
  }
  const emptyLimit = freq === 'YEARLY' ? 60 : freq === 'MONTHLY' ? 600 : freq === 'WEEKLY' ? 600 : freq === 'DAILY' ? 4000 : 100000;
  let empty = 0;
  for (; ; k++) {
    const list = candidates(k);
    let any = false;
    for (const wall of list) {
      if (wall < dtstart) continue;
      if (!matchesStart && wall === dtstart) continue;
      any = true;
      if (options.pastUntil?.(wall)) return;
      yield wall;
      emitted++;
      if (rule.count !== undefined && emitted >= rule.count) return;
      if (emitted >= maxStarts) return;
    }
    if (any) empty = 0;
    else if (++empty > emptyLimit) return;
  }
}
