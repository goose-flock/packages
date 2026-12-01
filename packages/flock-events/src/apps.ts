// SPDX-License-Identifier: Apache-2.0

/** The apps of the flock and their Android application ids, in one place. */

export const FLOCK_APPS = ['repr', 'runr', 'nibbl', 'recpy', 'pantri', 'goosie'] as const;
export type FlockApp = (typeof FLOCK_APPS)[number];

/** Android application ids. `com.repr.app` is on the Play listing and never changes. */
export const FLOCK_PACKAGES: Readonly<Record<FlockApp, string>> = {
  repr: 'com.repr.app',
  runr: 'eu.gooseapps.flock.runr',
  nibbl: 'eu.gooseapps.flock.nibbl',
  recpy: 'eu.gooseapps.flock.recpy',
  pantri: 'eu.gooseapps.flock.pantri',
  goosie: 'eu.gooseapps.flock.goosie',
};

/** The flock app that owns an Android package, or null for any other package. */
export function appOfPackage(packageName: string): FlockApp | null {
  for (const app of FLOCK_APPS) if (FLOCK_PACKAGES[app] === packageName) return app;
  return null;
}

/** True when the text is the name of a flock app. */
export function isFlockApp(value: unknown): value is FlockApp {
  return typeof value === 'string' && (FLOCK_APPS as readonly string[]).includes(value);
}
