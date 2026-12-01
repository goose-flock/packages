# @goose/app-icons

Launcher icon sets the person can switch in the app (Clay, Cutout, Monogram), for the Goose Flock Android apps. Three parts:

1. **Config plugin** (`@goose/app-icons` in `app.json`): at prebuild writes the adaptive-icon mipmaps of every set, one `<activity-alias>` per set (the default's enabled, the others `android:enabled="false"`) with the LAUNCHER filter, and the notification small icon `ic_stat_flock`.
2. **Native module** `GooseAppIcons` (Kotlin, autolinked): `getIcon()` and `setIcon(id)` enable one alias and disable the others with `DONT_KILL_APP`.
3. **`AppIconPicker`** (React Native, on `@goose/ui-native`): three tiles with each set's preview, the current one ringed, one tap switches, one note that the home-screen icon can take a moment and some launchers move the shortcut.

## Install

Vendor the tarball like the other packages (docs/PACKAGES.md). Peers: `@goose/tokens`, `@goose/ui-native`, `expo`, `react`, `react-native`. The package root is CommonJS (Expo `require()`s `app.plugin.js`); `dist/` is ES modules (it carries its own `package.json` with `"type": "module"`).

## Config

```json
"plugins": [
  ["@goose/app-icons", {
    "sets": [
      { "id": "clay", "label": "Clay",
        "foreground": "./assets/icons/clay/foreground.png", "background": "./assets/icons/clay/background.png",
        "full": "./assets/icons/clay/full.png", "monochrome": "./assets/icons/cutout/monochrome.png" },
      { "id": "cutout", "label": "Cutout", "default": true,
        "foreground": "./assets/icons/cutout/foreground.png", "background": "./assets/icons/cutout/background.png",
        "full": "./assets/icons/cutout/full.png", "monochrome": "./assets/icons/cutout/monochrome.png" },
      { "id": "monogram", "label": "Monogram", "foreground": "...", "background": "...", "full": "...", "monochrome": "..." }
    ]
  }]
]
```

- `id`: `[a-z][a-z0-9]*`, unique. `default`: exactly one set (the first if none says so). All images are 1024 x 1024 PNG (the 108 dp adaptive canvas).
- `foreground` (transparent) and `background`: the adaptive layers. `monochrome`: the Android 13 themed-icon layer; per the icon rules it is the **cutout** silhouette for every set, clay included. `full`: optional full-bleed square for the legacy (API < 26) icon; without it the legacy icon is background plus foreground.
- `notificationIcon`: optional; default is the monochrome of the set called `cutout`, else of the default set. It is cropped to its content, scaled to a 20 dp glyph on a 24 dp canvas (mdpi 24 px to xxxhdpi 96 px) and forced white.
- Remove `android.icon` and `android.adaptiveIcon` from `app.json`, and the top-level `icon` (Expo would generate an unused `ic_launcher` from it; keep `web.favicon` for the web).

Files written (all under `android/app/src/main/res`, all prefixed so a later prebuild can remove them): `mipmap-<dpi>/goose_icon_<id>{,_foreground,_background,_monochrome}.png`, `mipmap-anydpi-v26/goose_icon_<id>.xml`, `drawable-<dpi>/ic_stat_flock.png`.

Manifest changes: MainActivity loses its LAUNCHER intent filter and keeps every other filter (deep links, hand-offs); aliases `.MainActivityIcon_<id>` target `.MainActivity` and carry `<meta-data android:name="eu.gooseapps.app_icon" android:value="<id>"/>`; `<application android:icon>` is the default set's; `expo.modules.notifications.default_notification_icon` and the FCM equivalent point at `@drawable/ic_stat_flock`. Re-running prebuild is idempotent (our aliases and files are replaced, other aliases are kept).

**Plugin order matters once: list `@goose/app-icons` BEFORE `expo-notifications`** (expo-notifications removes the notification-icon meta-data when it has no `icon`, and the plugin listed later runs first). A wrong order fails the prebuild with a message saying so. Other plugins that edit MainActivity (`.MainActivity` is still there) can go anywhere.

## API

```ts
import { AppIconPicker, getIcon, setIcon, isIconSwitchingSupported } from '@goose/app-icons';
import { createIconApi, pickerTiles, selectionFor, PICKER_NOTE } from '@goose/app-icons/logic'; // pure, no RN
```

| Export | What |
|---|---|
| `getIcon(): string` | Id of the enabled set. Web, tests and a build without the module: `'cutout'`. |
| `setIcon(id): Promise<void>` | Enables that alias, disables the others (the app keeps running). Rejects with `ERR_UNKNOWN_ICON` for an id the build does not have. Stub: no-op. |
| `isIconSwitchingSupported` | `false` on the stub. |
| `AppIconPicker` | Props `sets: {id, label, preview: ImageSourcePropType}[]`, `onChange?(id)`, `onError?(e)`, `style?`. Reads `getIcon()` on mount, calls `setIcon` on tap. |
| `./logic` | `createIconApi(native \| null)`, `pickerTiles`, `selectionFor`, `PICKER_NOTE`, `tileAccessibilityLabel`, `DEFAULT_ICON`. |

Android restarts nothing, but some launchers redraw the shortcut late or move it; that is why the picker says so.

## Notifications

Every notification the app posts should use `ic_stat_flock`: expo-notifications picks it up through the meta-data; native code looks it up with `resources.getIdentifier("ic_stat_flock", "drawable", packageName)`.
