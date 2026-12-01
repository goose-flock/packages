// SPDX-License-Identifier: Apache-2.0

import { DAY, addDays as addDaysText, dayKey, fields, parseDay } from './civil.js';
import type { CalendarEvent } from './expand.js';
import { isoInViewerZone } from './expand.js';
import { instantToWall, isInGap, wallToInstant, type Zone } from './zones.js';
import { parseIsoInstant } from './values.js';

/**
 * The event editor's rules, ported from Ember. A draft holds what the form shows; `eventFromDraft` gives what
 * is saved. An all-day event's form has a LAST day (inclusive), and the saved event has an exclusive end:
 * the day after.
 */
export interface Draft {
  uid: string;
  calendarId: string;
  rid: string;
  summary: string;
  description: string;
  location: string;
  allDay: boolean;
  recurring: boolean;
  editable: boolean;
  originalAllDay?: boolean;
  originalStart?: string;
  originalEnd?: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
}

const TIME = /^(\d{2}):(\d{2})$/;

/** The instant of a day and a 24-hour time, or null for a clock reading that does not exist (the spring change skips it). */
export function localDateTime(day: string, time: string, zone: Zone): number | null {
  const wall = parseDay(day);
  const match = TIME.exec(time || '');
  if (wall === null || !match || +match[1]! > 23 || +match[2]! > 59) return null;
  const reading = wall + +match[1]! * 3600000 + +match[2]! * 60000;
  return isInGap(zone, reading) ? null : wallToInstant(zone, reading);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** A new event on a day, snapped to the half hour, one hour long. */
export function newDraft(day: string, minute: number, calendarId: string, zone: Zone): Draft | null {
  const wall = parseDay(day);
  if (wall === null) return null;
  const snapped = Math.max(0, Math.min(1410, Math.floor(minute / 30) * 30));
  const start = wallToInstant(zone, wall + snapped * 60000);
  const end = start + 3600000;
  const s = fields(instantToWall(zone, start));
  const e = fields(instantToWall(zone, end));
  return {
    uid: '', calendarId, rid: '', summary: '', description: '', location: '', allDay: false, recurring: false, editable: true,
    startDate: dayKey(instantToWall(zone, start)), endDate: dayKey(instantToWall(zone, end)),
    startTime: `${pad(s.h)}:${pad(s.mi)}`, endTime: `${pad(e.h)}:${pad(e.mi)}`,
    originalAllDay: false, originalStart: isoInViewerZone(start, zone), originalEnd: isoInViewerZone(end, zone),
  };
}

export function draftFromEvent(event: CalendarEvent, zone: Zone): Draft {
  const draft: Draft = {
    uid: event.uid || '', calendarId: event.calendarId || '', rid: event.rid || '', summary: event.summary || '',
    description: event.description || '', location: event.location || '', allDay: !!event.allDay,
    recurring: !!event.recurring, editable: event.editable !== false, originalAllDay: !!event.allDay,
    originalStart: event.start, originalEnd: event.end,
    startDate: '', endDate: '', startTime: '09:00', endTime: '10:00',
  };
  if (event.allDay) {
    draft.startDate = event.start;
    draft.endDate = addDaysText(event.end, -1) ?? event.end;
  } else {
    const start = parseIsoInstant(event.start);
    const end = parseIsoInstant(event.end);
    if (start !== null) {
      const f = fields(instantToWall(zone, start));
      draft.startDate = dayKey(instantToWall(zone, start));
      draft.startTime = `${pad(f.h)}:${pad(f.mi)}`;
    }
    if (end !== null) {
      const f = fields(instantToWall(zone, end));
      draft.endDate = dayKey(instantToWall(zone, end));
      draft.endTime = `${pad(f.h)}:${pad(f.mi)}`;
    }
  }
  return draft;
}

/** The instant of one end of the draft. An unchanged end keeps the exact instant it had (the repeated autumn hour). */
export function preservedInstant(draft: Draft, field: 'start' | 'end', zone: Zone): number | null {
  const original = field === 'start' ? draft.originalStart : draft.originalEnd;
  const date = field === 'start' ? draft.startDate : draft.endDate;
  const time = field === 'start' ? draft.startTime : draft.endTime;
  if (!draft.originalAllDay && original) {
    const instant = parseIsoInstant(original);
    if (instant !== null) {
      const wall = instantToWall(zone, instant);
      const f = fields(wall);
      if (dayKey(wall) === date && `${pad(f.h)}:${pad(f.mi)}` === time) return instant;
    }
  }
  return localDateTime(date, time, zone);
}

/** An empty string when the draft can be saved, otherwise what to tell the person. */
export function validateDraft(draft: Draft, zone: Zone): string {
  if (!draft.summary.trim()) return 'Give this event a title.';
  if (draft.summary.length > 500) return 'Keep the title under 500 characters.';
  if (draft.allDay) {
    const start = parseDay(draft.startDate);
    const end = parseDay(draft.endDate);
    if (start === null || end === null) return 'Use dates in YYYY-MM-DD format.';
    if (end < start) return 'The end date must be on or after the start date.';
  } else {
    const start = preservedInstant(draft, 'start', zone);
    const end = preservedInstant(draft, 'end', zone);
    if (start === null || end === null) return 'Use valid local dates and 24-hour times (HH:MM).';
    if (end <= start) return 'The event must end after it starts.';
  }
  return '';
}

/** What is saved for a draft: an all-day event runs to the day AFTER its last day. Call `validateDraft` first. */
export function eventFromDraft(draft: Draft, zone: Zone): { uid: string; calendarId: string; rid: string; summary: string; description: string; location: string; allDay: boolean; start: string; end: string } {
  const common = {
    uid: draft.uid, calendarId: draft.calendarId, rid: draft.rid, summary: draft.summary.trim(),
    description: draft.description, location: draft.location.trim(), allDay: draft.allDay,
  };
  if (draft.allDay) return { ...common, start: draft.startDate, end: addDaysText(draft.endDate, 1) ?? draft.endDate };
  const text = (field: 'start' | 'end') => {
    const instant = preservedInstant(draft, field, zone)!;
    const original = field === 'start' ? draft.originalStart : draft.originalEnd;
    if (!draft.originalAllDay && original && parseIsoInstant(original) === instant) return original;
    return isoInViewerZone(instant, zone);
  };
  return { ...common, start: text('start'), end: text('end') };
}

