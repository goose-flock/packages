# @goose/flock-events

The contracts between flock apps: one flat envelope, the event types, the action manifest and the apply event, validators for everything that arrives from outside, and the deep-link fragment encoding. No dependencies (it carries its own UTF-8 and base64url, so it does not rely on `TextDecoder`, `atob` or `btoa` being present in Hermes).

## The envelope

```ts
interface FlockEnvelope<T> { v: 1; type: T; id: string; source: string; issuedAt: number } // + the event's own fields, flat
```

- `v` is 1. A receiver that sees another `v` tells the user the other app is newer and does nothing.
- `id` (1 to 100 chars) makes delivery idempotent. A receiver that has seen the id does nothing.
- Input from outside is untrusted: validate as if a user typed it, ignore unknown fields, strings are length-capped (name 120, title 120, note 300, at most 300 items).
- One size limit for any event: `MAX_EVENT_BYTES` (64 KB of UTF-8 JSON), over any transport. It equals flock-link's own limit in Kotlin. `eventBytes(event)` and `fitsEvent(event, max?)` measure it. `MAX_FRAGMENT_BYTES` (8192) is only the cap of the two deep-link routes (`repr://runr/report?e=` and `runr://start?e=`); no event is limited by it.
- Additive changes (new optional fields) keep `v: 1`. Renaming, removing or re-meaning a field is `v: 2`.

## Exports

| Part | API |
|---|---|
| Envelope | `FlockEnvelope`, `Validated<E>`, `parseEnvelope(unknown)`, `contentId(text)` (16 hex, deterministic), `encodeFragment(event)` / `decodeFragment(fragment)` (`p=<base64url(UTF-8 JSON)>`, 8192-byte cap, `{ ok: false, reason: 'too-large' }` above it; `decodeFragment` refuses an over-long link before decoding), `encodePayload` / `decodePayload` (the same codec without the `p=`, for `?e=` links such as `repr://runr/report?e=` and `runr://start?e=`), `MAX_PAYLOAD_CHARS`, `MAX_FRAGMENT_BYTES`, `IMPORT_EVENT_ACTION = 'eu.gooseapps.flock.action.IMPORT_EVENT'` |
| Any event | `FlockEvent`, `EVENT_TYPES`, `validateFlockEvent(unknown)`: picks the validator by `type`; an envelope-valid event of another type returns `{ ok: false, unknownType: true }` |
| Repr | `Feel`, `FEELS`, `SetValues`, `ExternalSetInput`, `ExternalSessionInput` (what `SessionRepo.importExternal` takes); `repr.session.finished` v1: `SessionFinishedEvent` (optional `origin: { source, externalId }`, 0.1.1), `validateSessionFinished` |
| runr | `runr.run.completed` v1: `RunCompletedEvent`, `RunPlan` (with `ref`, `kind`, `zone`, `paceRangeSecPerKm`, `intervals`; `description` max 300 and all of it validated), `RunSplit`, `RunKind`, `RUN_KINDS`, `repr.run.planned` v1: `RunPlannedEvent` (with optional `reason` <= 140 and `week: RunPlannedDay[]`, 0.1.1), `RunPlannedDay`, `EVENT_RUN_PLANNED`, `runPlannedId(ref)`, `validateRunPlanned`, `runPlanFromPlanned`, `REPR_RUN_EXERCISE_ID`, `runCompletedId(runId)`, `validateRunCompleted`, `bindRunExercise(session, exerciseId)`. The builders stay in runr |
| Recpy | `recpy.meal_cooked` v1: `MealCookedEvent`, `Macros`, `validateMealCooked` |
| Apps | `FLOCK_APPS`, `FlockApp`, `FLOCK_PACKAGES` (Android package ids), `appOfPackage(packageName)`, `isFlockApp` |
| Manifest | `MANIFEST`, `manifestEntry(name)`, `NotifyEntry`, `ApplyEntry`, `ManifestEntry`, `Checked<T>` |
| Apply event | `EVENT_ACTION_APPLY`, `ActionApplyEvent`, `validateActionApply(input, expect?)`, `buildActionApply(...)`, `ApplyCheck`, `AskedBy` |
| Pantri | `ACTION_PANTRI_ADD_ITEMS`, `PantriAddItemsInput`, `PantriItem`, `PantriRecipeRef`, `PANTRI_AISLES`, `PANTRI_MAX_ITEMS`, `validatePantriAddItems` |
| Caps | `CAP` (`name`, `title`, `note`, `ref`, `items`, `reason`) |
| Low level | `utf8Encode`, `utf8Decode`, `base64UrlEncode`, `base64UrlDecode` |

All validators have the shape `validateX(unknown) -> { ok: true, event } | { ok: false, errors: string[] }`, never throw, and report every problem found.

## Contract decisions made in 0.1.0 (none of these apps had shipped)

- The envelope is flat, as three of the four drafts already were.
- runr: `sentAt` became `issuedAt`; the event gained `id = 'runr:run:<runId>'` and `source: 'runr'`.
- Nibbl's draft envelope (`payload`, `version`, `occurredAt`) is dropped: `repr.session.finished` carries its fields flat next to the envelope.
- `recpy.shopping_list` existed in 0.1.x and is gone in 0.2.0: a shopping list is now the `pantri.add_items` action (below).

## The action manifest

`MANIFEST` lists what the apps tell each other and what they let each other do, as data. Each entry has a `name` (`${app}.${verb}`, or the event type for a notify), the owning `app`, a `version`, a `kind` (`notify`, `read`, `propose`, `apply`), a `tier` (0 read, 1 small and undoable, 2 changes a plan, 3 leaves the phone or cannot be undone), an `undo` kind, a one-sentence `summary`, `maxBytes`, the data categories it `reads` and `writes`, the `surfaces` it may be used on, and a `validate` function that never throws. Only `notify` and `apply` entries exist today.

| name | kind | app | to | tier |
|---|---|---|---|---|
| `repr.session.finished` | notify | repr | nibbl | 0 |
| `runr.run.completed` | notify | runr | repr, nibbl | 0 |
| `repr.run.planned` | notify | repr | runr | 0 |
| `recpy.meal_cooked` | notify | recpy | nibbl | 0 |
| `pantri.add_items` | apply | pantri | | 1 |

A notify entry validates the whole event. An apply entry validates the `input` of the apply event only.

## The apply event

One app asks the owning app to do something:

```ts
{ v: 1, type: 'flock.action.apply', id, source: 'recpy', issuedAt,
  action: 'pantri.add_items', av: 1, askedBy: { kind: 'app', app: 'recpy' }, groupId?, input: { ... } }
```

- The envelope `id` is the action id. `buildActionApply` makes it from the content (`contentId` of `{ action, av, input }`), so the same content sent again is a duplicate at the receiver; `issuedAt` is not part of it.
- `validateActionApply(input, expect?)` checks, in order: the envelope, the type, that `source` is a flock app and equals `askedBy.app`, that `action` is an apply entry (`unknown-action`), that it equals `expect` when given, that `av` is an integer from 1 up to the entry's version (`newer` above it), the size (`too-large`), `groupId`, then the entry's input validator, with errors prefixed `input.`. The answer is `{ ok: true, event, entry }` or `{ ok: false, reason, errors }`.
- `flock.action.result` and `flock.action.undo` are reserved names. They are not validated or sent yet.

### `pantri.add_items`

Input: `{ listId: string | null, title?, recipe?, sourceRef?, items: PantriItem[1..200], subtractStock: boolean }`. `listId: null` means the list Pantri shows now. `title` is what the items are for ("Week of 16 Nov"). `sourceRef` is the re-send key (`recpy:plan:<planId>`): a later apply with the same `sourceRef` only raises amounts on the lines that earlier apply added, and never touches lines the user added. Each item is `{ name, qty: number | null, unit: string | null, note?, optional?: true, aisle?: PantriAisle }`; with no `aisle`, Pantri sorts the name itself. `PANTRI_AISLES` has Pantri's fifteen aisle keys in its order.

## Versioning

- The envelope stays `v: 1`. A receiver that sees another `v` does nothing and says the other app is newer.
- Each manifest entry has a `version`. For a notify it is the event's contract version. For an apply the event carries it as `av`.
- An added optional field keeps the version. Renaming, removing or re-meaning a field raises it; the owning app accepts every version up to its own and keeps an adapter for the previous one for at least one release.
- A receiver that gets an `av` above its entry's version refuses with `newer` and drops the event (the person updates the app).
- Package semver while 0.x: a minor bump for a breaking change, a patch bump for an additive one.

## Transport

@goose/flock-link (an app-to-app inbox, up to `MAX_EVENT_BYTES`), the Android intent with action `IMPORT_EVENT_ACTION` and the JSON as the string extra `event`, or a deep-link fragment up to `MAX_FRAGMENT_BYTES` (8192) on the two routes that exist. Sending is the job of `@goose/flock-link` (a separate package), not this one.
