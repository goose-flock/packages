// SPDX-License-Identifier: Apache-2.0

import { IcsError, type IcsEvent, type IcsProperty } from './types.js';

/** Mailgoose marks what it creates with this property, and only ever edits or deletes what carries it. */
export const MARKER = 'X-MAILGOOSE-SOURCE';
/** Google may drop X- properties, so the line Mailgoose puts in the notes says the same. */
export const DESCRIPTION_MARK = 'Added by Mailgoose from the mail';

export function hasRecurrence(event: IcsEvent): boolean {
  return !!event.rrule || event.rdates.length > 0 || event.exdates.length > 0 || !!event.recurrenceId || event.extra.some((p) => p.name === 'EXRULE');
}

export function isOverride(event: IcsEvent): boolean {
  return !!event.recurrenceId;
}

export function attendeeAddress(attendee: IcsProperty): string {
  return attendee.value.trim().toLowerCase().replace(/^mailto:/, '');
}

/** The PARTSTAT of an ATTENDEE, upper case. */
export function partstatOf(attendee: IcsProperty): string | undefined {
  return attendee.params.PARTSTAT?.[0]?.trim().toUpperCase() || undefined;
}

/**
 * Whether Mailgoose created this event: no guests, its organizer (Google adds the owner) is one of my
 * addresses, and it carries Mailgoose's marker or its line in the notes.
 */
export function isOurs(event: IcsEvent, me: ReadonlySet<string> = new Set()): boolean {
  if (event.attendees.length > 0) return false;
  if (event.organizer && !me.has(attendeeAddress(event.organizer))) return false;
  if (event.extra.some((p) => p.name.toUpperCase() === MARKER)) return true;
  return (event.description ?? '').split(/\r?\n/).some((line) => line.trim().startsWith(DESCRIPTION_MARK));
}

/** How many guests the event has, my own answer, and whether Mailgoose made it. */
export function guestFields(event: IcsEvent, me: ReadonlySet<string> = new Set()): { attendees?: number; partstat?: string; ours: boolean } {
  const out: { attendees?: number; partstat?: string; ours: boolean } = { ours: isOurs(event, me) };
  let mine: string | undefined;
  for (const guest of event.attendees) if (me.has(attendeeAddress(guest))) mine = partstatOf(guest);
  if (event.attendees.length) out.attendees = event.attendees.length;
  if (mine) out.partstat = mine;
  return out;
}

/** CLASS:PRIVATE and Mailgoose's marker, once each. Returns a new event. */
export function markPrivateAndOurs(event: IcsEvent): IcsEvent {
  return {
    ...event,
    classification: 'PRIVATE',
    extra: [...event.extra.filter((p) => p.name.toUpperCase() !== MARKER), { name: MARKER, params: {}, value: 'mail' }],
  };
}

export const ANSWERS = ['ACCEPTED', 'TENTATIVE', 'DECLINED'] as const;

/** Sets my own answer on the guest line of mine. Throws when I am not a guest. */
export function withAnswer(event: IcsEvent, me: ReadonlySet<string>, partstat: (typeof ANSWERS)[number]): IcsEvent {
  if (!ANSWERS.includes(partstat)) throw new IcsError('The answer must be ACCEPTED, TENTATIVE or DECLINED');
  let found = false;
  const attendees = event.attendees.map((guest) => {
    if (!me.has(attendeeAddress(guest))) return guest;
    found = true;
    return { ...guest, params: { ...guest.params, PARTSTAT: [partstat] } };
  });
  if (!found) throw new IcsError('You are not a guest of this event');
  return { ...event, attendees };
}
