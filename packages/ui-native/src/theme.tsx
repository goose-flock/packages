// SPDX-License-Identifier: Apache-2.0

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { resolveLook, resolveTheme, type AppId, type Look, type ScreenMode, type SlabStyle } from '@goose/tokens';
import { makeTheme, resolveContextTheme, type Theme } from './logic/theme.js';
import { resolveApp, useApp } from './app.js';

const ThemeContext = createContext<Theme | null>(null);
/** The app-wide Look, when a root ThemeProvider was given one. Null: screens behave as before. */
const LookContext = createContext<Look | null>(null);

/**
 * The theme of the nearest Screen or ThemeProvider. Outside one it follows the phone's colour scheme (never a silent
 * dark), in the accent of the AppProvider's app. Every app mounts `ThemeProvider` once at its root, under
 * `AppProvider`, so a screen that reads the palette above its own `<Screen>` gets the same theme the Screen paints.
 */
export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  const fromContext = useApp();
  const scheme = useColorScheme();
  return useMemo(
    () => theme ?? resolveContextTheme(null, scheme, resolveApp(undefined, fromContext, 'useTheme')),
    [theme, scheme, fromContext],
  );
}

/**
 * Resolves black-or-follow-the-phone and the app accent for everything below it. Screen mounts one, and every app
 * mounts one at its root too, inside `<AppProvider app="...">` (`mode="theme"` to follow the phone, `"black"` to force dark):
 *
 *     <AppProvider app="nibbl"><ThemeProvider mode="theme"><Slot /></ThemeProvider></AppProvider>
 *
 * Without it `useTheme()` still follows the phone's scheme, but a forced-black app would read the light palette
 * above its Screens.
 */
export function ThemeProvider({
  mode = 'theme',
  app,
  slabStyle,
  look,
  children,
}: {
  mode?: ScreenMode;
  /** Defaults to the app of the nearest AppProvider. */
  app?: AppId;
  slabStyle?: SlabStyle;
  /**
   * The Look setting (`flock.look`, see `parseLook`). Given at the root, every `mode="theme"` Screen below follows it:
   * black, paper, or like the phone. `mode="black"` screens stay black. Omitted: today's behaviour (follow the phone).
   */
  look?: Look;
  children: ReactNode;
}) {
  const scheme = useColorScheme();
  const fromContext = useApp();
  const resolved = resolveApp(app, fromContext, 'ThemeProvider');
  const inherited = useContext(LookContext);
  const activeLook = look ?? inherited;
  const name = activeLook && mode === 'theme' ? resolveLook(activeLook, scheme) : resolveTheme(mode, scheme);
  const value = useMemo(() => makeTheme(name, resolved, slabStyle), [name, resolved, slabStyle]);
  return (
    <LookContext.Provider value={activeLook}>
      <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
    </LookContext.Provider>
  );
}
