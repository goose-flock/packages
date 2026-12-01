# Changelog

## 0.2.1

No API change. 0.2.0 was cut before the test round ran; this version is the first one cut after it. Same contracts as 0.2.0.

## 0.2.0

Breaking (minor bump while 0.x): `recpy.shopping_list` is removed.

- The action manifest: `MANIFEST`, `manifestEntry(name)`, the types `NotifyEntry`, `ApplyEntry`, `ManifestEntry`, `ActionKind`, `ActionTier`, `UndoKind`, `Surface`, `DataCategory`, and `Checked<T>` (a validator result for anything that is not a whole event). Five entries: four notify (`repr.session.finished`, `runr.run.completed`, `repr.run.planned`, `recpy.meal_cooked`) and one apply (`pantri.add_items`).
- The apply event `flock.action.apply`: `ActionApplyEvent`, `validateActionApply(input, expect?)` (reasons `invalid`, `unknown-action`, `newer`, `too-large`), `buildActionApply` (the event `id` is a content id, so an unchanged re-send is a duplicate). `validateFlockEvent` routes it. `flock.action.result` and `flock.action.undo` are reserved names only.
- `pantri.add_items` input: `PantriAddItemsInput`, `PantriItem`, `PantriRecipeRef`, `PANTRI_AISLES`, `PANTRI_MAX_ITEMS` (200), `validatePantriAddItems`. Pantri's list shape plus optional `title` and `sourceRef`.
- One size limit for events: `MAX_EVENT_BYTES` (64 KB), `eventBytes`, `fitsEvent`. `MAX_FRAGMENT_BYTES` (8192) stays and is now documented as the cap of the two deep-link routes only.
- `FLOCK_APPS`, `FLOCK_PACKAGES`, `appOfPackage`, `isFlockApp`: the apps and their Android package ids in one place.
- Removed: `EVENT_SHOPPING_LIST`, `ShoppingListEvent`, `ShoppingListItem`, `AISLES` (the nine Recpy labels), `Aisle`, `COVERED_REASONS`, `CoveredReason`, `validateShoppingList`. A `recpy.shopping_list` event now comes back from `validateFlockEvent` as `unknownType`. `recpy.meal_cooked` is unchanged.

## 0.1.2

- Licensed under Apache-2.0: `LICENSE` and `NOTICE` ship in the package, and every source file starts with an SPDX header. No code changes.

## 0.1.1

- `repr.run.planned`: optional `reason` (1 to `CAP.reason` = 140 characters) and `week` (`RunPlannedDay[]`: at most 7 days, each a calendar day inside the Monday-to-Sunday week of `date`, a `RunKind`, optional positive `distanceM` / `durationSec`, no repeated day). Additive, same `v: 1`; a 0.1.0 event still validates.
- `repr.session.finished`: optional `origin: { source, externalId }`, set by Repr when the session was imported from another app (runr), so a receiver that also hears from that app counts it once.
- `CAP` is exported from the index; `date` of `repr.run.planned` is now checked as a real calendar day (2026-02-30 is refused).

## 0.1.0

- First release. Envelope and `encodeFragment` / `decodeFragment` / `contentId` from Recpy's hand-off code; the run report contract and validator from Runr; the session types from Repr.
- Unified flat envelope `{ v, type, id, source, issuedAt }` (see README for what changed in runr and Nibbl).
- New validators: `repr.session.finished`, `recpy.shopping_list`, `recpy.meal_cooked`, and `validateFlockEvent`.
- Own UTF-8 and base64url code.
- Added `repr.run.planned` v1 (`validateRunPlanned`), the first set of `RunPlan` fields and validation of `run.planned`, `encodePayload` / `decodePayload` (shared by `#p=` and `?e=`), and an up-front size check in `decodeFragment`.
