# @goose/flock-calendar

The calendar engine of the Goose Flock suite. Pure TypeScript, no dependencies, no I/O, no clock: every function takes the time and the zone as arguments, so it gives the same answer in a browser, in Node and on the phone hub.

It holds three things.

1. **iCalendar in and out.** VEVENT, VALARM, VTIMEZONE, all-day events, RRULE with EXDATE and RDATE, overrides (RECURRENCE-ID), a lossless round trip for everything it does not model (X- properties, guests, other components).
2. **Time zones through the platform's `Intl`,** with a reader for a file's own VTIMEZONE as the fallback and a writer that puts a VTIMEZONE into every export.
3. **Ember's rules,** ported from the owner's desktop calendar (`backend.py` and `Calendar.js`): what an import from mail strips, the reminder, which calendars show, the all-day "last day" rule, the week-grid layout.

Why not ical.js: the roadmap named it. This package parses and writes the format itself (about 2,700 lines with comments), because Ember's rules need hold on every property, the phone hub cannot rely on a DOM or Node, and a round trip must keep what we do not understand. If a day comes when a feed breaks it, ical.js can replace `codec.ts` behind the same `IcsEvent` type.

## The model

Everything is plain JSON, so it can sit in IndexedDB or in a vault record as it is.

```ts
type DateValue =
  | { kind: 'date'; date: 'YYYY-MM-DD' }                       // a whole day
  | { kind: 'floating'; local: 'YYYY-MM-DDTHH:MM:SS' }         // the viewer's own zone
  | { kind: 'utc'; local: '...' }
  | { kind: 'zoned'; local: '...'; tzid: 'Europe/Berlin' };
```

`IcsEvent` has `uid`, `summary`, `description`, `location`, `start`, `end` or `duration`, `rrule`, `rdates`, `exdates`, `recurrenceId`, `alarms`, `attendees`, `organizer`, `extra` and more. A series is one master event plus override events with the same UID.

## Exports

| Part | API |
|---|---|
| File | `parseIcs(text, { strict? })` (events that cannot be read go to `problems`, unless `strict`), `serializeIcs({ events, ... }, { prodId?, timezones?, zoneHorizonYears? })`: CRLF, folded at 75 octets, a VTIMEZONE for each zone used |
| Lines | `parseComponents`, `serializeComponent`, `parseLine`, `unfold`, `fold`, `escapeText`, `unescapeText` |
| Repeats | `parseRRule`, `formatRRule`, `iterateStarts(rule, dtstartWall, { pastUntil, skipBefore })` |
| Zones | `intlZone`, `createZoneResolver(definitions)`, `zoneFromVtimezone`, `buildVtimezone`, `wallToInstant`, `instantToWall`, `isInGap`, `toIanaName`, `WINDOWS_ZONES` |
| Listing | `listEvents(events, { startDay, endDay }, { zone, calendarId, writable, me }, timezones)`: Ember's `list` (see below) |
| Saving | `prepareSave(input, context)`, `checkDelete(family, options)`, `withAnswer(event, me, partstat)` |
| Import from mail | `importIcs(text, { now, reminderMinutes, description, stored, me })` |
| Settings | `DEFAULT_SETTINGS`, `validateSettings`, `reminderAlarm`, `visibleCalendars`, `calendarModel`, `parseBirthdays`, `birthdayEvents`, `snapshotsToDelete` |
| Week grid | `weekDays`, `weekNumber`, `segmentsForDay`, `agendaForDay`, `allDayForDay`, `timeLabel`, and the event form: `newDraft`, `draftFromEvent`, `validateDraft`, `eventFromDraft`, `localDateTime` |

## Time rules

- A clock reading that never happens (the hour a spring change skips) is read with the offset from before the change: 02:30 on 29 March 2026 in Berlin is 03:30. A reading that happens twice (the autumn hour) is the first one. This is what the standard says; the event form refuses a time in the gap.
- A repeating event keeps its clock time across a change: 09:00 stays 09:00 in the event's zone, so its instant moves by an hour. Sub-daily rules (HOURLY and finer) step on the wall clock.
- A repeating event is stored in its own zone and shown in the viewer's. `listEvents` takes a range of the viewer's days.
- `listEvents` follows Ember's list: `start` and `end` are ISO text with the viewer's offset, all-day events are plain days with an exclusive end, a series has `recurring: true`, `editable: false` and a `rid` (the start of that occurrence), the order is by start text, end text, then title, and the range spans 1 to 370 days. Cancelled events are left out.
- Ember stored saved events in UTC. This package stores them in the viewer's zone (`zoned`), so a later "every week" keeps its clock time across a change.

## Ember's import rules (`importIcs`)

METHOD, ATTENDEE, ORGANIZER and every VALARM of the sender are removed, so nothing can send an email. An Outlook zone name (`GTB Standard Time`) is stored as its IANA zone on DTSTART, DTEND, RECURRENCE-ID, EXDATE and RDATE, and its VTIMEZONE is dropped; a zone neither the platform knows nor the file defines is refused. The event becomes `CLASS:PRIVATE` with `X-MAILGOOSE-SOURCE:mail`; UID, RRULE and SEQUENCE stay; one default reminder is added. Refused before anything is written: a UID already stored that Mailgoose did not make, an occurrence without its series, a stored repeating event, more than 5 UIDs, a file over 1 MB. The messages are Ember's own. `importIcs` writes nothing: it returns the groups to write and whether each is a `create` or an `update`.

## Known limits

- "This and following" (RANGE=THISANDFUTURE) is read and written but not applied when listing. P2a builds the series editor.
- RRULE parts it does not know are kept, not applied. BYWEEKNO stays inside the calendar year of the period; SECONDLY is supported but unbounded rules are capped at 100,000 starts.
- VTIMEZONE rules are read up to the year 2100.
- Text properties lose their parameters (LANGUAGE, ALTREP). Everything else it does not model is kept.
- Needs `Intl.DateTimeFormat` with `timeZone` (Node, browsers, Hermes on Android).

## Licence

Apache-2.0, with SPDX headers. See `LICENSE` and `NOTICE`.
