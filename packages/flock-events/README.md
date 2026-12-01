# @goose/flock-events

The contracts between flock apps: one flat envelope, the event types, validators for everything that arrives from outside, and the deep-link fragment encoding. No dependencies (it carries its own UTF-8 and base64url, so it does not rely on `TextDecoder`, `atob` or `btoa` being present in Hermes).

## The envelope

```ts
interface FlockEnvelope<T> { v: 1; type: T; id: string; source: string; issuedAt: number } // + the event's own fields, flat
```

- `v` is 1. A receiver that sees another `v` tells the user the other app is newer and does nothing.
- `id` (1 to 100 chars) makes delivery idempotent. A receiver that has seen the id does nothing.
- Input from outside is untrusted: validate as if a user typed it, ignore unknown fields, strings are length-capped (name 120, title 120, note 300, at most 300 items).
- Additive changes (new optional fields) keep `v: 1`. Renaming, removing or re-meaning a field is `v: 2`.

## Exports

| Part | API |
|---|---|
| Envelope | `FlockEnvelope`, `Validated<E>`, `parseEnvelope(unknown)`, `contentId(text)` (16 hex, deterministic), `encodeFragment(event)` / `decodeFragment(fragment)` (`p=<base64url(UTF-8 JSON)>`, 8192-byte cap, `{ ok: false, reason: 'too-large' }` above it; `decodeFragment` refuses an over-long link before decoding), `encodePayload` / `decodePayload` (the same codec without the `p=`, for `?e=` links such as `repr://runr/report?e=` and `runr://start?e=`), `MAX_PAYLOAD_CHARS`, `MAX_FRAGMENT_BYTES`, `IMPORT_EVENT_ACTION = 'eu.gooseapps.flock.action.IMPORT_EVENT'` |
| Any event | `FlockEvent`, `EVENT_TYPES`, `validateFlockEvent(unknown)`: picks the validator by `type`; an envelope-valid event of another type returns `{ ok: false, unknownType: true }` |
| Repr | `Feel`, `FEELS`, `SetValues`, `ExternalSetInput`, `ExternalSessionInput` (what `SessionRepo.importExternal` takes); `repr.session.finished` v1: `SessionFinishedEvent` (optional `origin: { source, externalId }`, 0.1.1), `validateSessionFinished` |
| runr | `runr.run.completed` v1: `RunCompletedEvent`, `RunPlan` (with `ref`, `kind`, `zone`, `paceRangeSecPerKm`, `intervals`; `description` max 300 and all of it validated), `RunSplit`, `RunKind`, `RUN_KINDS`, `repr.run.planned` v1: `RunPlannedEvent` (with optional `reason` <= 140 and `week: RunPlannedDay[]`, 0.1.1), `RunPlannedDay`, `EVENT_RUN_PLANNED`, `runPlannedId(ref)`, `validateRunPlanned`, `runPlanFromPlanned`, `REPR_RUN_EXERCISE_ID`, `runCompletedId(runId)`, `validateRunCompleted`, `bindRunExercise(session, exerciseId)`. The builders stay in runr |
| Recpy | `recpy.shopping_list` v1: `ShoppingListEvent`, `ShoppingListItem`, `AISLES`, `validateShoppingList`. `recpy.meal_cooked` v1: `MealCookedEvent`, `Macros`, `validateMealCooked` |
| Caps | `CAP` (`name`, `title`, `note`, `ref`, `items`, `reason`) |
| Low level | `utf8Encode`, `utf8Decode`, `base64UrlEncode`, `base64UrlDecode` |

All validators have the shape `validateX(unknown) -> { ok: true, event } | { ok: false, errors: string[] }`, never throw, and report every problem found.

## Contract decisions made in 0.1.0 (none of these apps had shipped)

- The envelope is flat, as three of the four drafts already were.
- runr: `sentAt` became `issuedAt`; the event gained `id = 'runr:run:<runId>'` and `source: 'runr'`.
- Nibbl's draft envelope (`payload`, `version`, `occurredAt`) is dropped: `repr.session.finished` carries its fields flat next to the envelope.
- `recpy.shopping_list` has Recpy's shape (the sender does the thinking). Pantri's draft shape (`recipe`, `items[{name, qty, unit}]`, `subtractStock`) is a legacy input that Pantri maps internally.

## Transport

Android intent with action `IMPORT_EVENT_ACTION` and the JSON as the string extra `event` (about 100 KB at most); a deep-link fragment up to 8192 bytes; a shared `.flock.json` file for anything larger. The sending side is `@goose/flock-link` (a separate package), not this one.
