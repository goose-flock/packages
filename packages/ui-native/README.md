# @goose/ui-native

The Goose Flock React Native kit, plus the Archivo fonts. Everything here runs on Expo web as well as Android: it imports only react, react-native, react-native-svg, react-native-reanimated, react-native-safe-area-context, expo-font, expo-haptics, expo-status-bar and `@goose/tokens` (a test enforces that list).

`Mark` draws the Goose Flock logo, which is brand art and not licensed under Apache-2.0; forks replace it (see `NOTICE`).

## Mount once

```tsx
import { AppProvider, Screen, Slab, useAppFonts } from '@goose/ui-native';

export default function Root() {
  const [loaded] = useAppFonts();
  if (!loaded) return null;
  return (
    <AppProvider app="repr">
      <Screen mode="black" footer={<Slab label="Log set 3" figure={{ value: '100', unit: 'kg', times: '5' }} />}>...</Screen>
    </AppProvider>
  );
}
```

Mount `ThemeProvider` right inside it, at the root of every app, so code above a `<Screen>` (route layouts, error screens, providers) reads the same theme as the Screens:

```tsx
<AppProvider app="nibbl"><ThemeProvider mode="theme"><Slot /></ThemeProvider></AppProvider>   // mode="black" forces dark
```

Without a `ThemeProvider`, `useTheme()` follows the phone's colour scheme (since 0.1.2; it used to be dark).

There is no default app. `Screen`, `ThemeProvider` and `Egg` use their `app` prop, otherwise the `AppProvider` value, and throw in development if neither exists (production falls back to the flock orange rather than crash). `makeTheme(name, app, slab?)` requires `app`.

## Exports

| Entry | Contents |
|---|---|
| `@goose/ui-native` | `AppProvider`, `useApp`, `ThemeProvider`, `useTheme`, `makeTheme`, `useAppFonts`, `fontSources`, `tick`, `heavy`, `haptic`, `setHapticsEnabled`, `easing`, `timing`, `useReducedMotion`, `Screen`, `FooterFoldContext`, `Sheet` (and `SheetProps`), `TabBar` (and `TabBarProps`), `Label`, `useTone`, `Body`, `Figure`, `Slab` (and `UndoBar`), `Egg`, `Cells` (and `checkInOptions`, `FeelValue`), `Chips`, `Switch`, `Stepper`, `Segmented`, `WeekStrip`, `DrainLine`, `Mark`, `HonkDot`, `LiveDot`, `Pill`, `FlockAbout`, `CheckIcon`, `BackIcon`, `ChevronRight`, `ChevronDown`; and everything in `./logic` |
| `@goose/ui-native/logic` | No React Native imports, safe for vitest and Node: `makeTheme`, `Theme`, `eggState`, `EggState`, `stepValue`, `stepDisabled`, `holdFraction`, `formatNumber`, `formatClock`, `drainFraction`, `figureText`, `slabAccessibilityLabel`, the fit rule (`fitFigureSize`, `figureWidth`, `FigureParts`), advance-width metrics |
| `assets/fonts/` | The 9 Archivo static cuts and `OFL.txt` (about 970 KB). `fonts.ts` loads them with a relative `require('../assets/fonts/...')`, so asset loading never goes through `exports` |

## Sheet and TabBar

```tsx
<Sheet visible={open} onClose={close}>...</Sheet>            // scrolls, max height 82%
<Sheet visible={open} onClose={close} scroll={false}>...</Sheet>

<Tabs tabBar={(p) => <TabBar titles={{ index: 'Today', history: 'History' }} {...p} />} screenOptions={{ headerShown: false }}>
```

`TabBar` types its props structurally (state, emitter, navigateToTab, insets), so the kit does not import expo-router. It needs an `AppProvider` above it.

## What stays in the app

Repr keeps `SetRow`, `RestClock`, `BlockHeader`, the rest card module, and the Repr part of `logic.ts`: `formatResult` (BW), `SlabIntent` / `slabLabel` ("Log set 3"), `BlockSpec` / `blockHeaderText`. Each app writes its own sentences; the kit holds only what is generic.

## Peers

`react ^19.3.0`, `react-native ^0.88.0`, `expo-font ~58.0.11`, `expo-haptics ~58.0.7`, `expo-status-bar ~58.0.4`, `react-native-reanimated ~4.7.1`, `react-native-svg 15.16.0`, `react-native-safe-area-context ~5.10.1`, `@goose/tokens ~0.1.2`. (A `@goose` package depends on another only as a peer, so npm never goes to a registry for it.)

## Size

The fonts add about 1 MB to every app repo per release (tarballs are committed in each app's `vendor/`). If this package releases often, split the fonts into `@goose/fonts`.

## New in 0.1.2

```tsx
<Slab label="Finish shop" figure={{ value: '9 of 15' }} variant="ghost" dim />    // quiet figure (ink 3)
<Slab label="Pause" figure={{ value: 'Hold' }} holdMs={600} onPress={pause} />     // the release of a fired hold never presses the next action
```

## New in 0.1.1

```tsx
<Slab label="End run" figure={{ value: 'Finish' }} holdMs={600} />     // fires only after a 600 ms hold
<Slab label="First, cut the chicken" figure={{ value: 'Start' }} steps={[44, 28]} />
<Cells options={opts} columns={3} height={48} />
<Chips options={[{ value: '5', label: '5 km' }]} value={v} onChange={setV} />
<Switch value={on} onChange={setOn} accessibilityLabel="Pace alerts" />   // tone="ink" for a quiet setting
<Stepper value={n} onChange={setN} min={1} max={12} size={56} decrementLabel="Fewer servings" incrementLabel="More servings" />
<DrainLine seconds={left} total={total} />                                 // 2 px, accent
<WeekStrip days={[{ label: 'M', sub: '16', state: 'none' }, { label: 'T', sub: '17', state: 'now', strong: true }]} />
<Egg state="missing" /> <Egg state="done" color="#ff5900" />
<Pill label="Co-op" trailing={<ChevronDown color={ink} />} /> <LiveDot />
<Body size="display">Dairy</Body> <Figure value="1,840" size="clock" weight="regular" />
```
