import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The two example events from the original Recpy contract, verbatim. */
export const fixture = <T = Record<string, any>>(name: string): T => // eslint-disable-line @typescript-eslint/no-explicit-any
  JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', `${name}.json`), 'utf8'));

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
