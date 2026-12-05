# Changelog

## 0.1.5

- Muted text now reaches 4.5:1 on every ground (ground, raise, sheet): `ink3` is 48% on black (was 40%, 3.7:1) and 58% on paper (was 46%, 3.3:1). Light `ink2` is 72% (was 62%) so it stays clearly above `ink3`. Apps that override `ink3` locally can drop the override.
- The Look setting: `Look` ('black' | 'paper' | 'phone'), `LOOK_KEY` ('flock.look'), `DEFAULT_LOOK` ('black'), `looks`, `parseLook(raw)`, `resolveLook(look, scheme)`. Additive.

## 0.1.4

- Comment fixes. No code changes.

## 0.1.3

- Licensed under Apache-2.0: `LICENSE` and `NOTICE` ship in the package, and every source file starts with an SPDX header. No code changes.

## 0.1.2

- `flockApps` (ordered `{ id, name, job, url }` for the six apps, in the Flock's display order) and `appName(id)`. Types `FlockApp`, `AppName`. Additive.

## 0.1.1

- `Palette.sheet`: the bottom-sheet surface (dark `#151515`, light `#e1e1dd`), also in `tokens.json`. Anyone who builds a `Palette` by hand adds the field.
- `fontFamily.numRegular` (`Archivo_ExtraCondensed-Regular`), the Regular cut of the condensed numerals; the file ships in `@goose/ui-native` 0.1.1.

## 0.1.0

- First release, extracted from Repr's UI tokens.
- `accents.runr` is `#65cdf3` ("Air"; was the proposed ice blue `#75caf2`).
- New: `accentOnPaper`, `accentTextFor(app, theme)`, `dist/tokens.json`.
