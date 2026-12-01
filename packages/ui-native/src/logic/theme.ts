// SPDX-License-Identifier: Apache-2.0

import {
  accents,
  accentTextFor,
  onAccent,
  palettes,
  resolveTheme,
  slab,
  type AppId,
  type Palette,
  type ScreenMode,
  type SlabStyle,
  type ThemeName,
} from '@goose/tokens';

export interface Theme {
  palette: Palette;
  app: AppId;
  accent: string;
  /** The accent as text: darkened on paper. */
  accentText: string;
  onAccent: string;
  slab: SlabStyle;
}

/** What a theme resolves to for an app. Pure (no React Native), so tests can pin the real thing. */
export function makeTheme(name: ThemeName, app: AppId, slabStyle: SlabStyle = slab): Theme {
  return {
    palette: palettes[name],
    app,
    accent: accents[app],
    accentText: accentTextFor(app, name),
    onAccent: onAccent[app],
    slab: slabStyle,
  };
}

/**
 * The theme `useTheme()` returns: the nearest ThemeProvider's (or Screen's) if there is one, otherwise one that
 * follows the phone's colour scheme (`mode` 'theme', or 'black' to force dark). Never silently dark on a light phone.
 * Pure, so tests can pin it.
 */
export function resolveContextTheme(
  fromProvider: Theme | null,
  scheme: 'light' | 'dark' | null | undefined,
  app: AppId,
  mode: ScreenMode = 'theme',
): Theme {
  return fromProvider ?? makeTheme(resolveTheme(mode, scheme), app);
}

/** Figure colour and opacity of a Slab. `figureColor` wins; `dim` quiets the figure (ink 3 on a ghost slab, 45% on a filled one). */
export function slabFigure(o: {
  ghost: boolean;
  fg: string;
  ink3: string;
  figureColor?: string;
  dim?: boolean;
}): { color: string; opacity: number } {
  const base = o.figureColor ?? (o.dim && o.ghost ? o.ink3 : o.fg);
  return { color: base, opacity: o.dim && !o.ghost ? 0.45 : 1 };
}

/**
 * Tracks one touch on a hold-to-confirm Slab. After a hold fires (`fired()`), the release of that same touch must
 * not become a press, even when the fire changed the props (a "Pause" slab turning into "Resume", where the plain
 * onPress would otherwise take the release). The swallow is cleared by the next `pressIn()`, and, so a later
 * keyboard or screen-reader click is not eaten after a cancelled touch, by `settle()` one tick after the release.
 */
export function createHoldGuard() {
  let touched = false;
  let swallow = false;
  return {
    pressIn() {
      touched = true;
      swallow = false;
    },
    /** The hold elapsed and the action fired. */
    fired() {
      swallow = true;
    },
    /** True while a touch (or the release of one) is being handled: a press then comes from the touch, not a click. */
    isTouch: () => touched,
    /** True when the next onPress is the release of a touch whose hold already fired. */
    swallowsPress: () => swallow,
    /** One tick after the release (onPress follows onPressOut in the same release). */
    settle() {
      touched = false;
      swallow = false;
    },
  };
}
