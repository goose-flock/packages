# Changelog

## 0.1.4

- Licensed under Apache-2.0: `LICENSE` and `NOTICE` ship in the package, and every source file starts with an SPDX header. No code changes.

## 0.1.3

- `AppIconPicker` takes an optional `note`, shown **above** the tiles (default: the generic launcher note, which used to sit below). Apps pass "<App> closes once while the icon switches."

## 0.1.2

- AppIconPicker: the tile image no longer spills out of its tile (it was sized by `flex: 1` and took the image's own width); it now fills the tile and is clipped to its corners. Found on an Android emulator in the first app to adopt it.

## 0.1.1

- The prebuild now fails, naming the fix, when the notification-icon meta-data does not point at `ic_stat_flock` in the final manifest. Cause found while adopting it in the first app: expo-notifications removes that meta-data when it has no `icon`, and the plugin listed later in `app.json` runs first, so **`@goose/app-icons` must be listed before `expo-notifications`**. Documented in the README.
- Nothing else changed. 0.1.0 (cut earlier the same day, never used by an app) lacks the check; use 0.1.1.

## 0.1.0

- First release: the Expo config plugin (`@goose/app-icons`, `app.plugin.js`), the `GooseAppIcons` Android module (`getIcon`, `setIcon`), the web/no-module stub and `AppIconPicker`.
- First used in Repr; the other Flock apps adopt it the same way (see README).
