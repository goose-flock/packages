// SPDX-License-Identifier: Apache-2.0

/** A date or date-time exactly as an iCalendar file says it. All of these are plain JSON. */
export type DateValue =
  /** A whole day: `date` is `YYYY-MM-DD`. */
  | { kind: 'date'; date: string }
  /** A clock reading with no zone: `local` is `YYYY-MM-DDTHH:MM:SS`. It means the viewer's own zone. */
  | { kind: 'floating'; local: string }
  /** UTC: `local` is the UTC clock reading. */
  | { kind: 'utc'; local: string }
  /** A clock reading in a named zone (`tzid`, an IANA name once imported). */
  | { kind: 'zoned'; local: string; tzid: string };

/** One content line. `value` is the raw text of the file (still escaped). Parameter names are upper case. */
export interface IcsProperty {
  name: string;
  params: Record<string, string[]>;
  value: string;
}

export interface IcsComponent {
  name: string;
  props: IcsProperty[];
  children: IcsComponent[];
}

export type Freq = 'SECONDLY' | 'MINUTELY' | 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface WeekdayRule {
  /** 0 = Sunday to 6 = Saturday. */
  day: number;
  /** `2` is the second one, `-1` the last one. Absent means every one. */
  ord?: number;
}

/** A parsed RRULE. Lists are absent when the rule does not use them. */
export interface RRule {
  freq: Freq;
  interval: number;
  count?: number;
  until?: DateValue;
  bysecond?: number[];
  byminute?: number[];
  byhour?: number[];
  byday?: WeekdayRule[];
  bymonthday?: number[];
  byyearday?: number[];
  byweekno?: number[];
  bymonth?: number[];
  bysetpos?: number[];
  /** First day of the week, 0 = Sunday. The default is 1 (Monday). */
  wkst?: number;
  /** Parts this package does not know, kept as `NAME=value` so a round trip loses nothing. */
  other?: string[];
}

export interface RDate {
  value: DateValue;
  /** A PERIOD: the end, or a duration like `PT1H`. */
  periodEnd?: DateValue;
  periodDuration?: string;
}

export type AlarmTrigger =
  | { kind: 'relative'; /** A duration such as `-PT15M`. */ duration: string; related: 'START' | 'END' }
  | { kind: 'absolute'; value: DateValue };

export interface IcsAlarm {
  /** `DISPLAY`, `AUDIO` or `EMAIL`. */
  action: string;
  trigger: AlarmTrigger;
  description?: string;
  summary?: string;
  repeat?: number;
  duration?: string;
  /** Every other property of the VALARM, untouched. */
  extra: IcsProperty[];
}

export interface IcsEvent {
  uid: string;
  summary?: string;
  description?: string;
  location?: string;
  start: DateValue;
  end?: DateValue;
  /** A duration such as `PT1H`, when the event has DURATION instead of DTEND. */
  duration?: string;
  rrule?: RRule;
  rdates: RDate[];
  exdates: DateValue[];
  /** Set on an override of one occurrence of a series. */
  recurrenceId?: { value: DateValue; range?: 'THISANDFUTURE' };
  sequence?: number;
  status?: string;
  /** CLASS. */
  classification?: string;
  transp?: string;
  created?: DateValue;
  lastModified?: DateValue;
  dtstamp?: DateValue;
  alarms: IcsAlarm[];
  /** Guests: the ATTENDEE lines, untouched. */
  attendees: IcsProperty[];
  organizer?: IcsProperty;
  /** Every other property (including X- ones), untouched. */
  extra: IcsProperty[];
  /** Sub-components that are not VALARM, untouched. */
  extraComponents: IcsComponent[];
}

export interface IcsProblem {
  uid?: string;
  message: string;
}

export interface IcsCalendar {
  version: string;
  prodId?: string;
  calscale?: string;
  method?: string;
  events: IcsEvent[];
  /** The file's own VTIMEZONE components, untouched. */
  timezones: IcsComponent[];
  /** Calendar-level properties not listed above, such as X-WR-CALNAME. */
  extra: IcsProperty[];
  /** Components this package left out because they could not be read. */
  problems: IcsProblem[];
}

/** Thrown for a file or a value that cannot be read. The message is fit for a person. */
export class IcsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IcsError';
  }
}
