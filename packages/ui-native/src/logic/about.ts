// SPDX-License-Identifier: Apache-2.0

import { flockApps, appName, type AppId, type FlockApp } from '@goose/tokens';

/** The About block's links: the same legal pages in every app. */
export const ABOUT_LINKS = [
  { key: 'privacy', label: 'Privacy', url: 'https://gooseapps.eu/privacy' },
  { key: 'delete', label: 'Delete your data or account', url: 'https://gooseapps.eu/nest/settings/data' },
  { key: 'terms', label: 'Terms', url: 'https://gooseapps.eu/terms' },
  { key: 'imprint', label: 'Imprint', url: 'https://gooseapps.eu/imprint' },
] as const;

/** The delete row says "Delete your data" when the app has no account to delete. */
export function aboutLinks(hasAccount = true) {
  return ABOUT_LINKS.map((l) => (l.key === 'delete' && !hasAccount ? { ...l, label: 'Delete your data' } : l));
}

export const ABOUT_FLOCK_TITLE = 'Part of the Goose Flock';
export const ABOUT_MADE_BY = 'Made by Goose Data';

/** Every flock app except the current one, in flock order. */
export function otherApps(app: AppId): FlockApp[] {
  return flockApps.filter((a) => a.id !== app);
}

/** "Runr 2.0.0" */
export function aboutHeading(app: AppId, version: string): string {
  return `${appName(app)} ${version}`;
}
