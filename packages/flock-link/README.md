# @goose/flock-link

App-to-app events between the Goose Flock Android apps, without opening the receiving app. A run finished in Runr reaches Repr while Repr is closed. This is the **events half**: one-way, small JSON events, no replies. Three parts:

1. **Config plugin** (`@goose/flock-link` in `app.json`): writes the manifest entries for a receiving app (per-app permission, exported provider) and/or a sending app (`uses-permission`, `<queries>`).
2. **Native module** `FlockLink` (Kotlin, autolinked): `send` (a `ContentResolver.call` on the receiver's provider), `takeInbox` (drain the provider's file queue), `isInstalled`, and the `onFlockEvent` event.
3. **`FlockLinkProvider`** (Kotlin, in the receiving app's manifest by the plugin): `call("event", null, { event })`, the only method. It stores what it accepts in `noBackupFilesDir/flock-link/inbox.jsonl` and decides **nothing** about trust: the app's JS drains the queue and runs its own check (Repr does this in its own trust module).

Why `call()` and not a broadcast or an intent: only Binder gives the receiver the caller's uid, so the sender is what the system says, never what the sender claims. A shared permission name would break installs once the apps have different Play keys, so each receiving app defines its own: `<applicationId>.permission.FLOCK_LINK`.

## Install

Vendor the tarball like the other packages (docs/PACKAGES.md). Peers: `expo`, `react-native`. The package root is CommonJS (Expo `require()`s `app.plugin.js`); `dist/` is ES modules.

## Config

Receiving app (Repr):

```json
["@goose/flock-link", { "receive": true, "acceptFrom": ["eu.gooseapps.flock.runr"], "knownCerts": [], "queries": ["eu.gooseapps.flock.runr"] }]
```

Sending app (Runr):

```json
["@goose/flock-link", { "sendTo": ["com.repr.app"] }]
```

Sending app, once the target is signed by a different key (its Play app-signing certificate):

```json
["@goose/flock-link", { "sendTo": [{ "package": "com.repr.app", "knownCerts": ["<sha256 of Repr's Play certificate>"] }] }]
```

| Option | Meaning |
|---|---|
| `receive` | Define the permission and the provider. Needs `android.package` and a non-empty `acceptFrom`. |
| `acceptFrom` | The packages the provider stores events from (the provider's meta-data). Anyone else is refused and never stored. |
| `knownCerts` | The flock's **Play app-signing** certificates, SHA-256 hex (`AA:BB:...` also accepted). Empty: the permission is plain `signature` (an empty list may not parse). Not empty: `signature\|knownSigner` with `android:knownCerts="@array/flock_link_known_certs"` (`res/values/flock_link_known_certs.xml`, written by the plugin). `knownSigner` needs Android 12; below it the flag is ignored and `signature` applies. |
| `sendTo` | The packages this app sends to: `<uses-permission>` for each target's permission, and `<queries>`. An entry is a package name, or `{ package, knownCerts }`. `send` only delivers to a target that passes the check in "Who the sender sends to" below. `knownCerts` here are the **target's** certificates (SHA-256 hex, `AA:BB:...` also accepted), written to `<application>` meta-data `eu.gooseapps.flocklink.sendCerts` (`pkg=cert,cert;pkg2=cert`); the public debug certificate throws at prebuild here too. Plain strings work as long as the target has the sender's own key. |
| `queries` | More packages to see (`<queries>`). Every package in `sendTo`, `acceptFrom` and `queries` is made visible. |

Manifest written for `receive` in an app with id `com.repr.app`: `<permission name="com.repr.app.permission.FLOCK_LINK">`, `<provider name="eu.gooseapps.flocklink.FlockLinkProvider" authorities="com.repr.app.flocklink" exported="true" permission="com.repr.app.permission.FLOCK_LINK">` with `<meta-data eu.gooseapps.flocklink.acceptFrom>`. Re-running prebuild is idempotent. `MainActivity` is not touched.

## The debug key (read this before adding a certificate)

Development builds are signed with the public React Native debug key. With plain `signature`, any app signed with that key holds the permission, including a stranger's. Three rules keep that from mattering:

1. **The plugin throws at prebuild if `knownCerts` (or a `sendTo` entry's `knownCerts`) contains the public debug certificate** (`fac61745...3b9c`, `PUBLIC_DEBUG_CERT_SHA256`, the SHA-256 of `android/app/debug.keystore`). `knownCerts` lists only Play certificates, so a release build can never trust the debug key.
2. The provider stores only events from packages in `acceptFrom`.
3. The receiving app's JS must never trust the debug certificate either, and must ask the user once ("accept once") for a build it does not know. Repr's `KNOWN_CERTS` is Play-only and a test says so.

## What the provider checks, in order

Any failure answers `{ result: "refused" }`; nothing is stored. The call's extras are not read until step 4.

1. `Binder.getCallingUid()` has exactly one package, and `acceptFrom` lists it.
2. `checkCallingPermission(<applicationId>.permission.FLOCK_LINK)` is granted.
3. The SHA-256 of that package's single signing certificate (null when there are several signers; JS refuses a null).
4. The extras name no referrer (`EXTRA_REFERRER`, `EXTRA_REFERRER_NAME`).
5. The event is a non-empty string of at most 64 KB and the queue holds fewer than 100 entries.

Then `{ event, sender, cert, at }` is appended (temp file, renamed) and `{ result: "stored" }` returned. Query, insert, update, delete and getType refuse.

## Who the sender sends to

A sender that merely trusted "the app that owns `<package>.flocklink`" could be fooled by an impostor with the target's package name: with the real app absent, the impostor defines the permission itself, so the sender is granted it. `send` therefore checks, before the call (any failure returns `rejected` and sends nothing):

1. The authority `<package>.flocklink` resolves to a provider of that package.
2. `<package>.permission.FLOCK_LINK` is defined by that package (`getPermissionInfo(...).packageName`).
3. The package has exactly one signing certificate (several signers count as none, as in the provider).
4. That certificate is the sender's own (`checkSignatures(sender, package) == SIGNATURE_MATCH`) or is in the `sendTo` `knownCerts` listed for that package.

## API

```ts
import { flockLink, type InboxEntry, type SendResult } from '@goose/flock-link';
```

| Export | What |
|---|---|
| `flockLink: FlockLinkNative \| null` | The native module; null on web, in tests and in a build without it. |
| `send(packageName, eventJson): Promise<SendResult>` | `delivered` (stored), `not_installed` (no such package, not visible, or no provider on it), `rejected` (not permitted, refused, too large, or the authority belongs to another package). Never throws. |
| `takeInbox(): InboxEntry[]` | Everything stored since the last call, oldest first; empties the queue. |
| `isInstalled(packageName): boolean` | Installed and visible. |
| `addListener('onFlockEvent', fn)` | Fires when something was stored while JS runs. |

Receiving apps call `takeInbox()` on mount, on `onFlockEvent` and when the app comes to the front. A sender that gets `rejected` should leave the event pending and try again later.

## Known limits

- Whether Android grants the sender the permission when the receiver is installed **after** the sender is unverified. If `send` returns `rejected` after such an install, reinstalling or updating the sender fixes it.
- The queue is drained with `takeInbox()` before the app has stored the entries; a process kill between the two loses them. The sender has marked them delivered by then.
- No reply channel, no iOS, no data reads across apps.
