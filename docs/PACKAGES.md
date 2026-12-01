# The @goose packages

Shared code of the Goose Flock apps, first extracted from the Repr app. There is no registry yet: consumers vendor tarballs.

## What is in each package

| Package | Version | One line | Depends on (as peer) |
|---|---|---|---|
| [`@goose/tokens`](../packages/tokens/README.md) | 0.1.4 | Colour, type, space, motion, slab. Pure TS, plus `dist/tokens.json` for the site | nothing |
| [`@goose/ui-native`](../packages/ui-native/README.md) | 0.1.8 | The React Native kit (Screen, Label, Body, Figure, Slab, Egg, Cells, Chips, Switch, Stepper, WeekStrip, DrainLine, Mark, HonkDot, LiveDot, Pill, Segmented, Sheet, TabBar, FlockAbout, icons), the Archivo fonts, `./logic` | react, react-native, expo-font, expo-haptics, expo-status-bar, react-native-reanimated, react-native-svg, react-native-safe-area-context, `@goose/tokens` |
| [`@goose/data-core`](../packages/data-core/README.md) | 0.1.1 | `Db` contract, migrations, repo helpers; `./expo`, `./node`, `./testing` | expo-sqlite (optional); `./testing` imports the app's vitest |
| [`@goose/flock-events`](../packages/flock-events/README.md) | 0.1.2 | Flat envelope, the 5 event types, validators, deep-link fragments | nothing |
| [`@goose/flock-calendar`](../packages/flock-calendar/README.md) | 0.1.0 | The calendar engine: iCalendar in and out, RRULE, time zones, Ember's import and week-grid rules. Pure TS | nothing |
| [`@goose/app-icons`](../packages/app-icons/README.md) | 0.1.5 | Launcher icon sets (Clay, Cutout, Monogram): Expo config plugin (mipmaps, activity-aliases, notification icon), Kotlin switcher module, `AppIconPicker` | expo, react, react-native, `@goose/tokens`, `@goose/ui-native` |
| [`@goose/flock-link`](../packages/flock-link/README.md) | 0.1.2 | App-to-app events between Flock Android apps (events half): Kotlin sender that verifies the target's signer, exported ContentProvider `call()` receiver, Expo config plugin (`receive`, `acceptFrom`, `knownCerts`, `sendTo`, `queries`). Android only | expo, react-native |

Rule: one `@goose` package depends on another **only as a peer**. A regular dependency would make npm look in a registry.

## Web neutrality

Shared code stays cheap to run on web: tokens are pure TS, the kit imports only modules that work on Expo web (a test keeps it that way), and data access sits behind the `DbBase` driver interface. A web driver would be a `./web` entry of `@goose/data-core` that passes `describeDriver`.

## Versioning

- Semver. In **0.x a minor bump is a breaking change** and a patch bump is compatible. Every app pins an exact tarball, so nothing moves until the app chooses.
- Each package has a `CHANGELOG.md`. A breaking change says what to edit.
- `ui-native` has a peer range `@goose/tokens ~0.1.2`: a tokens minor bump means a new ui-native release.
- Contract changes in `@goose/flock-events` follow the event rule: additive = same `v`, anything else = `v: 2`, and the sender may send both for one release.
- Releases are recorded in `RELEASES.tsv` (name, version, sha512 of the tarball, commit, date) and tagged `<package>@<version>` (for example `tokens@0.1.0`). Tags are local until a maintainer pushes them. The commit hashes in `RELEASES.tsv` refer to history from before this repository was published and do not exist here; the sha512 column is what apps verify. Build the tarballs yourself with `npm run release`; the sha512 column covers our own builds.

## Releasing (this repo)

```
npm run release -- all          # (bump a package version first; a recorded version is refused) build, test, pack, smoke-install, record, tag
npm run release -- ui-native    # one package (tokens, data-core, flock-events, ui-native, app-icons, flock-link)
```

Output: `dist-tarballs/goose-<package>-<version>.tgz` (gitignored). The script refuses a dirty tree (untracked files included), refuses to cut a version that `RELEASES.tsv` or a `<name>@<version>` tag already holds (apps pin the sha512 in their lockfiles: bump the version instead; there is no `tag -f`), never pushes and never publishes. The smoke step installs the tarballs into a scratch project with `--offline`, checks that `node_modules/@goose/*` are real directories (not symlinks), imports `@goose/tokens`, `data-core`, `data-core/node`, `flock-events` and `ui-native/logic` in plain Node, checks that ui-native ships its 9 fonts, that app-icons ships its logic entry, config plugin, Kotlin module and `expo-module.config.json`, and that flock-link ships its config plugin (which must refuse the public debug certificate), Kotlin sources, `expo-module.config.json` and `dist/index.js`.

The release script runs the build and the tests itself (`npm test`), and the tarballs and `RELEASES.tsv` are written in the local checkout.

Every relative import in the sources ends in `.js`, so plain Node and vitest can load `dist/`.

## How an app vendors a package

1. Copy the tarballs into the app repo: `<app>/vendor/goose/goose-tokens-0.1.0.tgz` and so on. Commit them (about 1 MB in total, mostly the fonts).
2. List **every** `@goose` package the app imports, tokens included (peers are not installed for you from tarballs):

   ```
   npm install ./vendor/goose/goose-tokens-0.1.0.tgz ./vendor/goose/goose-ui-native-0.1.0.tgz \
               ./vendor/goose/goose-data-core-0.1.0.tgz ./vendor/goose/goose-flock-events-0.1.0.tgz
   ```

   Also install the peers at the exact versions the kit is built against, in the same command or an earlier one, or npm stops with ERESOLVE (reanimated 4 wants a matching worklets):

   ```
   npm install react-native-reanimated@4.7.1 react-native-worklets@0.13.0
   ```

   The ui-native range is `react-native-reanimated ~4.7.1`; a newer reanimated needs a new kit release. `release.sh` smoke-installs with `--legacy-peer-deps`, which does not show this, so rely on this command, not on the smoke test.

   This writes `"@goose/tokens": "file:vendor/goose/goose-tokens-0.1.0.tgz"` into `package.json` and `resolved` plus `integrity` into the lockfile. npm extracts a `file:` **tarball** as a real directory in `node_modules` (only `file:<directory>` makes a symlink), so Metro sees ordinary packages.
3. Mount the kit once: `<AppProvider app="...">` at the root.
4. Commit `vendor/`, so `npm ci` on any machine or CI runner finds the `@goose/*` tarballs there. Everything else (react-native, expo, ...) still comes from the npm registry, so `npm ci` does need network.
5. Verify with `npm run typecheck`, `npm test` and `npx expo export --platform android` (the export proves Metro resolves the tarball installs).

## How an app upgrades

1. Copy the new tarball into `vendor/goose/`.
2. `npm install ./vendor/goose/goose-<name>-<new>.tgz`, then `git rm` the old tarball.
3. Read the package's `CHANGELOG.md`; in 0.x a minor bump needs edits.
4. Typecheck and test.
5. Commit with the message `deps: @goose/<name> <new> (lockfile updated)`. The lockfile change is always named in the message.

## Later: a registry

Publishing to npm will use a scope we control; package names may change then. Apps vendor the tarballs meanwhile. Consumers change `file:vendor/...` to `^0.x` (or an `npm:` alias); import paths stay the same. This repo's `package.json` files are already shaped for it (`exports`, `files`, `sideEffects: false`, peers); only `private` and `publishConfig` need changing then.

## Layout of this repo

```
package.json         private workspace root; devDependencies pinned to the versions the apps install (typecheck only)
tsconfig.base.json   strict, ESNext, moduleResolution Bundler, declarations, jsx react-jsx
tsconfig.json        solution file for `tsc -b` (the 6 package projects)
tsconfig.check.json  `npm run typecheck`: sources and tests, noEmit
vitest.config.ts     tests run on the sources (no build needed); one run covers every package
scripts/release.sh   build -> test -> pack -> smoke -> RELEASES.tsv -> local tags
RELEASES.tsv         name, version, sha512, commit, date
LICENSE, NOTICE    Apache-2.0 licence and notice
packages/{tokens,data-core,flock-events,ui-native,app-icons,flock-link}/{package.json,src,test,README.md,CHANGELOG.md,LICENSE,NOTICE,tsconfig.json}
dist-tarballs/       gitignored output of the release script
```
