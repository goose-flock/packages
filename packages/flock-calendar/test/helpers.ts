// SPDX-License-Identifier: Apache-2.0

import { parseLocal, wallToInstant, intlZone, type Zone } from '../src/index.js';

export const berlin = intlZone('Europe/Berlin') as Zone;
export const newYork = intlZone('America/New_York') as Zone;

/** The instant of a wall clock text in a zone. */
export const at = (zone: Zone, local: string): number => wallToInstant(zone, parseLocal(local)!);
export const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 19) + 'Z';

/** A small VCALENDAR with CRLF line ends. */
export const ics = (...lines: string[]): string => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...lines, 'END:VCALENDAR', ''].join('\r\n');
export const vevent = (...lines: string[]): string[] => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];
