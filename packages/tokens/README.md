# @goose/tokens

The Goose Flock design tokens. Pure TypeScript, no dependencies, no React Native: Node, vitest, React Native and a web build all load it.

```ts
import { accents, accentTextFor, palettes, slab, slabColors, fontFamily, typeScale, duration } from '@goose/tokens';
```

## Contents

| Area | Exports |
|---|---|
| Colour | `accents` (one per `AppId`), `onAccent`, `accentOnPaper`, `accentText(accent, theme)`, `accentTextFor(app, theme)`, `flockOrange`, `flockOrangeOnPaper`, `red`, `redOnPaper`, `paper`, `darkPalette`, `lightPalette`, `palettes`, `resolveTheme(mode, scheme)` |
| Slab | `slab` (the one switch: `'ink'` or `'accent'`), `slabColors(style, palette, app)`, `slabMetrics`, `undoMs` |
| Type | `fontFamily`, `typeScale`, `figureStyles`, `labelStyle`, `fitSteps`, `tabularNums`, `unitSize`, `timesSize` |
| Space and shape | `space`, `gutter`, `radius`, `target` |
| Motion, haptics | `duration`, `curve`, `hapticFor` |

Types: `AppId`, `ThemeName`, `ScreenMode`, `Palette`, `SlabStyle`, `SlabColors`, `FontKey`, `FigureSize`, `FigureStyle`.

## runr "Air"

`accents.runr` is `#65cdf3` (on black). On paper runr uses `#006e8e`, which is not the 58% darkening formula, so it lives in `accentOnPaper`. Always ask `accentTextFor(app, theme)`: it uses an app's own paper value when there is one and the formula otherwise (Repr's value is unchanged).

## tokens.json

`dist/tokens.json` is generated at build (`npm run build:json`) from the compiled tokens, for the site and the web kit: `import tokens from '@goose/tokens/tokens.json'`. Functions are left out; everything else is plain data.

## Notes

- Hex values, not oklch: React Native's colour parsing is not guaranteed to take oklch on every SDK.
- Native-only helpers (fonts, haptics, Reanimated easing) are in `@goose/ui-native`, which keeps this package free of native modules.
