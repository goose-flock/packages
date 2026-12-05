# Changelog

## 0.1.9

- `FlockAbout`: new `hasAccount` prop (default true). False shows "Delete your data" instead of "Delete your data or account". `aboutLinks(hasAccount)` is the logic behind it; `ABOUT_LINKS` is unchanged.
- `ThemeProvider`: new optional `look` prop (`'black' | 'paper' | 'phone'`, see `parseLook` in `@goose/tokens`). Given at the root, every `mode="theme"` Screen follows it; `mode="black"` screens stay black. Without it nothing changes.
- Needs `@goose/tokens` 0.1.5 for the new muted-text values and `Look`.

## 0.1.8

- `Mark`: the screen-reader label is now "The Goose Flock" (it said "Goose Apps"). The logo is called the Goose Flock logo in comments, `NOTICE` and the README.

## 0.1.7

- The goose mark in `Mark` is brand art, licensed separately (LicenseRef-Goose-Brand, see NOTICE). Comment and README fixes. No code changes.

## 0.1.6

- Licensed under Apache-2.0: `LICENSE` and `NOTICE` ship in the package, and every source file starts with an SPDX header. No code changes.

## 0.1.5

- `Screen`: the fold's scroll handler crashed on the UI thread ("Tried to synchronously call a Remote Function"): it called `timing()`, a plain function. The timing config is now built on the JS thread. 0.1.4 must not be used.

## 0.1.4

- `Screen` + `Slab`: on a scrolling Screen the footer Slab folds to one line (label and figure, 44 dp row) once the content has moved 24 dp, and opens again back at the top. The slab took too much of the Today screen. On by default; `foldFooter={false}` on `Screen` keeps it full height. Not folded: a `holdMs` slab, a ghost slab with `trailing`, and non-scrolling screens (session). A screen whose content would stop scrolling once the slab folds stays open. Reduced motion: instant.
- `./logic`: `slabFoldNext`, `SLAB_FOLD_AT`, `SLAB_OPEN_AT`, `SLAB_FOLDED_ROW`. `FooterFoldContext` is exported for a screen with its own ScrollView that wants the same fold.

## 0.1.3

- `FlockAbout` `{ app, version }`: the shared About block (name and version, the other five apps as rows with accent egg and job, Privacy / Delete your data or account / Terms / Imprint, "Made by Goose Data"). Pure parts in `./logic`: `otherApps`, `aboutHeading`, `ABOUT_LINKS`.
- Peer `@goose/tokens` is now `~0.1.2` (needs `flockApps`).

## 0.1.2

Behaviour fixes found while walking through the first apps. `@goose/tokens` is unchanged (0.1.1 still fits). No new peers.

- `useTheme()` outside a `ThemeProvider` / `Screen` now follows the system colour scheme (`useColorScheme`, in the `AppProvider`'s accent). It used to return the dark theme, so a screen that read the palette above its own `<Screen>` painted white text on paper on a light phone. An explicit `mode` on `ThemeProvider` / `Screen` works as before. **Every app should mount `<ThemeProvider>` once at its root, inside `<AppProvider>`** (docs added to `AppProvider`, `ThemeProvider` and the README): without it a forced-black app reads the light palette above its Screens.
- `Slab`: new `figureColor` (figure colour; the label keeps the slab's) and `dim` (ink 3 on a ghost slab, 45% opacity on a filled one), for Pantri's quiet walk-mode figure.
- `Slab` `holdMs`: after a hold fires, the release of that same touch is swallowed even when the fire changed the props (a "Pause" hold turning into "Resume" with no `holdMs`). The touch handlers are now attached whether or not `holdMs` is set; the swallow is cleared by the next `onPressIn` (and one tick after the release).
- `Figure`: the gap between a figure and its unit is `0.22 * unit size` (was 0.28): 2.6 px at the 12 px unit, 3.3 at 15, 4 at 18, i.e. the mockups' 3 px. The fit rule uses the same constant (`UNIT_GAP_EM`, exported from `./logic`), so a figure that fit still fits.
- `./logic`: `resolveContextTheme`, `slabFigure`, `createHoldGuard`, `UNIT_GAP_EM`.

## 0.1.1

All additive: nothing changes unless an app uses the new prop or component. Needs `@goose/tokens` 0.1.1.

- `Slab`: `holdMs` (hold-to-confirm: left-to-right fill, heavy haptic when it fires, screen readers fire at once through `activate`) and `steps` (the figure's font sizes; wraps to two lines at the last step).
- `Sheet` draws on `palette.sheet` (was `raise`): a visible change in every app.
- `Cells`: `columns` (1 to 4, default 2) and `height` (48 or 64, default 64).
- New `Chips` (square 48 px cells at content width, wrapping), `Switch` (52 x 32 track in a 44 px target; `tone="ink"` for a quiet setting), `Stepper` (square `-` / `+` cells, 44 or 56), `DrainLine` (a thin line that drains with a countdown; generalised from Repr's `RestClock`), `LiveDot` (8 px accent dot).
- `Egg`: `color` prop and the state `'missing'` (dashed outline). `EggState` gains `'missing'`: a `switch` over it needs a case.
- `WeekStrip`: day state `'none'` (a dash), `sub` (a line under the egg) and `strong` (today's letter in full ink).
- `Segmented`: `height` 44 or 56. `Pill`: `trailing`. `Body`: size `'display'` (44/48 SemiBold). `ChevronDown` icon.
- `Figure` `weight="regular"` and `CondensedWeight` `'regular'`: the new `Archivo_ExtraCondensed-Regular.ttf` (wdth 62, wght 400, instanced from the OFL variable font like the others). Now 9 fonts.
- `./logic`: `stepValue`, `stepDisabled`, `holdFraction`.

## 0.1.0

- First release, extracted from Repr's UI code.
- New `AppProvider`. `app` no longer defaults to `'repr'` anywhere; `makeTheme(name, app, slab?)` requires it.
- `Slab` and `UndoBar` live here (the design system makes the slab every app's primary action).
- Generic logic split out to `@goose/ui-native/logic`; Repr-only logic (`formatResult`, `slabLabel`, `blockHeaderText`) stays in Repr.
- The accent as text comes from `@goose/tokens` `accentTextFor`, so runr's paper value is `#006e8e`.
- Fonts: 8 Archivo cuts under `assets/fonts/`.
- `Sheet` (from Repr's program version: scrolls and caps at 82% unless `scroll={false}`), label-only `TabBar` (titles passed in, app from `AppProvider`, no expo-router import) and `useReducedMotion` are exported.
- `makeTheme` and `Theme` live in `@goose/ui-native/logic` (pure), still re-exported from the root.
- Peer `react-native-reanimated` is `~4.7.1`.
