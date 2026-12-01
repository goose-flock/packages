// SPDX-License-Identifier: Apache-2.0

import { createContext, useContext, type ReactNode } from 'react';
import type { AppId } from '@goose/tokens';

const AppContext = createContext<AppId | null>(null);

/**
 * Names the app once, at its root: `<AppProvider app="repr">`. Screen, ThemeProvider and Egg use it
 * unless they are given an `app` prop. There is no default app: a kit shared by five apps must not
 * quietly paint one app's accent in another. Mount `ThemeProvider` right inside it, at the root of every app, so
 * code above a `<Screen>` (providers, error boundaries, route layouts) reads the same theme as the Screens.
 */
export function AppProvider({ app, children }: { app: AppId; children: ReactNode }) {
  return <AppContext.Provider value={app}>{children}</AppContext.Provider>;
}

/** The app from the nearest AppProvider, or null. */
export function useApp(): AppId | null {
  return useContext(AppContext);
}

declare const __DEV__: boolean | undefined;

/** `explicit` if given, else the context app; throws in development when neither exists, falls back to the flock orange (Goosie) in production rather than crash. */
export function resolveApp(explicit: AppId | undefined, fromContext: AppId | null, who: string): AppId {
  const app = explicit ?? fromContext;
  if (app) return app;
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    throw new Error(`${who}: no app. Wrap the app root in <AppProvider app="..."> or pass the app prop.`);
  }
  return 'goosie';
}
