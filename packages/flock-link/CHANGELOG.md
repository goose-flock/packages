# Changelog

## 0.2.1

- Fix: `drainInbox` no longer drops good events queued behind a crasher. `peekInbox` adds 1 to every stored entry, so after a few kill loops the entries behind the stuck one had high counts too and were all dropped with it. Now only the oldest entry of a peek can be poison (a crasher is always the oldest unhandled entry); later entries are handled normally. No change to the native side or the API.

## 0.2.0

Breaking (minor bump while 0.x): `takeInbox` is removed.

- `peekInbox()` and `ack(ids)` replace `takeInbox()`. `peekInbox` removes nothing and adds 1 to each entry's `peeks`; `ack` removes the entries with those ids. A process kill between "effect stored" and "ack" no longer loses an event.
- Stored entries get an `id` (a UUID) and `peeks`. A line written by 0.1.x gets `legacy-` plus the first 16 hex characters of the SHA-256 of its text on read, and is written back with that id.
- Every write of the queue goes through one `writeAll`: temp file, `fsync`, rename. A power cut leaves the old file or the new one.
- New subpath `@goose/flock-link/inbox` (plain TypeScript, no React Native import): `drainInbox` (peek, handle, commit, ack, one entry at a time; poison entries end after `MAX_PEEKS`; one drain at a time), and `createFlockInbox`, `checkSender`, `acceptKey`, `shownSender`, `PUBLIC_DEBUG_CERT_SHA256` moved from Repr's `src/flock/inbox.ts` and `trust.ts` so Repr, Nibbl and Pantri share one copy. Behaviour is Repr's, with two fixes: a held event leaves the list only after its handler returned (a throw during Accept no longer loses it), and a package is looked up by own property.
- README: "Draining the inbox" (the rules), the main-process rule, known limits without the `takeInbox` loss.

## 0.1.2

- Licensed under Apache-2.0: `LICENSE` and `NOTICE` ship in the package, and every source file starts with an SPDX header. No code changes.

## 0.1.1

- **Security: the sender verifies its target.** `send` used to trust any app that owned `<package>.flocklink` and was named like the target; if the real receiver was absent, an impostor app of the same name could define the permission itself, be granted it, and receive the event. Before sending, the module now checks that the target defines `<target>.permission.FLOCK_LINK` itself (`getPermissionInfo(...).packageName == target`), has exactly one signing certificate (several signers count as none, like the provider), and is signed by the sender's own key (`checkSignatures`) or has its SHA-256 certificate in the new `sendTo` certificate list. Anything else returns `rejected` and sends nothing.
- New plugin option: a `sendTo` entry may be `{ "package": "com.repr.app", "knownCerts": ["<sha256>"] }` as well as a plain package name (still valid, and then only the same signer is accepted). The certificates go into `<application>` meta-data `eu.gooseapps.flocklink.sendCerts`. The public React Native debug certificate is refused there too, as in `knownCerts`. The plugin's `normalizeOptions` result gains `sendToCerts`, and `applyManifest` now expects its output (it no longer re-normalizes).
- The provider reads the call's extras only after the calling uid's package, the permission and the certificate have checked out (before, the referrer check touched the Bundle first).
- No change needed in apps that list plain package names. Apps that share one signing key need no change. Apps that will be signed by different Play keys list the target's Play certificate in `sendTo`.

## 0.1.0

- First release, events half: `send`, `takeInbox`, `isInstalled`, `onFlockEvent`; the exported ContentProvider `call()` receiver (`eu.gooseapps.flocklink.FlockLinkProvider`) with the per-app permission and the explicit caller check; the Expo config plugin (options `receive`, `acceptFrom`, `knownCerts`, `sendTo`, `queries`).
- The plugin throws at prebuild when `knownCerts` contains the public React Native debug certificate.
- Not in 0.1.0: reading another app's data (the allow card), Runr as a receiver, iOS.
