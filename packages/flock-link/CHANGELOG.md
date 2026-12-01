# Changelog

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
