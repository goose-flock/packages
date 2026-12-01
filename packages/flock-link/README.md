# @goose/flock-link

App-to-app events between the Goose Flock Android apps, without opening the receiving app. A run finished in Runr reaches Repr while Repr is closed. This is the **events half**: one-way, small JSON events, no replies. Three parts:

1. **Config plugin** (`@goose/flock-link` in `app.json`): writes the manifest entries for a receiving app (per-app permission, exported provider) and/or a sending app (`uses-permission`, `<queries>`).
2. **Native module** `FlockLink` (Kotlin, autolinked): `send` (a `ContentResolver.call` on the receiver's provider), `peekInbox` and `ack` (read the provider's file queue, and remove entries once the app has stored their effect), `isInstalled`, and the `onFlockEvent` event.
3. **`FlockLinkProvider`** (Kotlin, in the receiving app's manifest by the plugin): `call("event", null, { event })`, the only method. It stores what it accepts in `noBackupFilesDir/flock-link/inbox.jsonl` and decides **nothing** about trust: the app's JS drains the queue and runs the sender check (`@goose/flock-link/inbox`, below).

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
3. The receiving app's JS must never trust the debug certificate either, and must ask the user once ("accept once") for a build it does not know. Each receiver's `KNOWN_CERTS` is Play-only; `checkSender` from `@goose/flock-link/inbox` enforces it even if someone lists the debug certificate.

## What the provider checks, in order

Any failure answers `{ result: "refused" }`; nothing is stored. The call's extras are not read until step 4.

1. `Binder.getCallingUid()` has exactly one package, and `acceptFrom` lists it.
2. `checkCallingPermission(<applicationId>.permission.FLOCK_LINK)` is granted.
3. The SHA-256 of that package's single signing certificate (null when there are several signers; JS refuses a null).
4. The extras name no referrer (`EXTRA_REFERRER`, `EXTRA_REFERRER_NAME`).
5. The event is a non-empty string of at most 64 KB and the queue holds fewer than 100 entries.

Then `{ id, event, sender, cert, at, peeks }` is appended (`id` a fresh UUID, `peeks` 0; temp file, synced, renamed) and `{ result: "stored" }` returned. Query, insert, update, delete and getType refuse.

## Who the sender sends to

A sender that merely trusted "the app that owns `<package>.flocklink`" could be fooled by an impostor with the target's package name: with the real app absent, the impostor defines the permission itself, so the sender is granted it. `send` therefore checks, before the call (any failure returns `rejected` and sends nothing):

1. The authority `<package>.flocklink` resolves to a provider of that package.
2. `<package>.permission.FLOCK_LINK` is defined by that package (`getPermissionInfo(...).packageName`).
3. The package has exactly one signing certificate (several signers count as none, as in the provider).
4. That certificate is the sender's own (`checkSignatures(sender, package) == SIGNATURE_MATCH`) or is in the `sendTo` `knownCerts` listed for that package.

## API

```ts
import { flockLink, type InboxEntry, type SendResult } from '@goose/flock-link';
import { drainInbox, createFlockInbox, checkSender } from '@goose/flock-link/inbox';
```

| Export | What |
|---|---|
| `flockLink: FlockLinkNative \| null` | The native module; null on web, in tests and in a build without it. |
| `flockLink.send(packageName, eventJson): Promise<SendResult>` | `delivered` (stored), `not_installed` (no such package, not visible, or no provider on it), `rejected` (not permitted, refused, too large, or the authority belongs to another package). Never throws. |
| `flockLink.peekInbox(): InboxEntry[]` | Everything stored, oldest first. Removes nothing. Adds 1 to the `peeks` of the first (oldest) entry only, not to every entry (so `peeks` counts how often an entry was the head of a peek). |
| `flockLink.ack(ids: string[]): number` | Removes the entries with these ids; unknown ids are ignored. Returns how many were removed. |
| `flockLink.isInstalled(packageName): boolean` | Installed and visible. |
| `flockLink.addListener('onFlockEvent', fn)` | Fires when something was stored while JS runs. |
| `InboxEntry` | `{ id, event, sender, cert, at, peeks }`. `id` is a UUID the provider gave the entry (`legacy-<16 hex>` for an entry stored by 0.1.x, so it can be acked too). |

`takeInbox` of 0.1.x is gone: it emptied the queue before the app had stored anything, so a process kill lost events.

### `@goose/flock-link/inbox` (plain TypeScript, no React Native import)

| Export | What |
|---|---|
| `drainInbox(source, handle, { maxPeeks?, onDrop? })` | Drains the inbox by the crash rules below. `handle(entry)` resolves `'done'` or `'retry'`. Returns `{ done, retry, dropped }`. Never throws. `MAX_PEEKS` is 5. |
| `createFlockInbox({ kv, known, handle, keys?, maxHeld? })` | The trust half: sender check, the held events and "accept once". Returns `{ receive, accept, decline, held }`. |
| `checkSender(sender, accepted, known)`, `acceptKey(pkg, cert)`, `shownSender(held)` | The pieces of it, for apps and tests. |
| `PUBLIC_DEBUG_CERT_SHA256` | The public React Native debug certificate. Never trusted. A test checks it equals the plugin's. |

An app's drain:

```ts
await drainInbox(flockLink, async (entry) => {
  const r = await inbox.receive(entry); // throws on a database error -> retry
  return 'done';
}, { onDrop: (e) => recordDropped(e) });
```

`createFlockInbox` keeps the held events (a sender not yet accepted) in the app's own key-value store, as a list under `flock.pending` (at most `maxHeld`, 20, the newest kept) and the accepted senders under `flock.accepted`. A sender is `{ packageName, certSha256 }` as the provider read it; the app lists the packages it accepts, each with its Play certificates (empty until Play exists), in `known`. A package in `known` whose certificate is not listed is "accept once": the first event is held, the app asks the person, and `accept()` remembers that exact package and certificate and hands the held events to `handle`. The debug certificate always asks.

## Draining the inbox

An entry stays in the file until the app acks its id, so a process kill never loses it. These rules make that safe; `drainInbox` enforces 1, 3, 4, 5, 7 and 8.

1. **Peek, handle, commit, ack, in that order, one entry at a time.** Ack an entry only after its effect is committed: the database transaction has returned, or the held event is written to the app's key-value store. The ack follows each entry at once, so a kill in the middle re-does at most the entry in hand.
2. **Every handler is idempotent.** A kill after the commit and before the ack delivers the entry again. Dedupe on the envelope `id`, or on a domain key (the same source and external id, the same source reference).
3. **Final outcomes are acked; only transient failures stay.** Applied, duplicate, ignored, invalid, refused (unknown sender, no certificate), "newer", and "held for accept" are all final: ack. A thrown handler (a database error) is a retry: the entry stays for the next drain.
4. **Poison entries end.** The oldest entry, when it has `peeks > MAX_PEEKS` (5), is acked without being handled and passed to `onDrop` (the app records it in its inbox log). `onDrop` runs first, and a failing `onDrop` still ends the entry. This also ends an entry that crashes the process every time, because `peeks` is counted in Kotlin before JS sees it. Only index 0 of a peek can be dropped, and only the head's count goes up on a peek, so poison counts time at the head, not time in the queue: an entry that waited behind a stuck head is never mistaken for poison when it reaches the head.
5. **One drain at a time per process.** `drainInbox` serialises calls; a second call waits for the first and then peeks again.
6. **Drain triggers:** on mount of the app's inbox component, on `onFlockEvent`, and when the app comes to the front (`AppState` active).
7. **Never ack an id this drain did not peek.**
8. **Head of line.** `drainInbox` handles entries in order and stops at the first entry whose outcome is `'retry'` (returned or thrown). Later entries wait for the next drain, so each is handled at most once per successful pass and the order is kept. The stopped entries (the one that failed and all behind it) are counted in `report.retry`.

The provider and the module share one in-process lock, so the provider must stay in the app's **main process**. The plugin never writes `android:process`; do not add it.

Every write of the queue goes to a temp file, is synced to disk, and is then renamed over the queue, so a power cut leaves the old file or the new one.

## Known limits

- Whether Android grants the sender the permission when the receiver is installed **after** the sender is unverified. If `send` returns `rejected` after such an install, reinstalling or updating the sender fixes it.
- A kill between "effect committed" and "ack" delivers the entry again. That is by design: handlers must be idempotent (rule 2).
- The queue holds 100 entries. Past that the provider refuses and the sender sees `rejected`.
- No reply channel, no iOS, no data reads across apps.
