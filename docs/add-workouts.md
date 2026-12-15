# Design: Add Workouts (multiple workouts, one active)

Status: **design — not yet implemented.** This repo is the active codebase for this
work (the `../workout-tracker-app` migration is paused; `CLAUDE.md` has been updated
to reflect that active development happens here).

## Goal
Replace the single hardcoded program with multiple **Workouts**, exactly one
**active** at a time. Workouts can be created from scratch or cloned from an
existing one, edited while inactive, and switched. Every logged session records
which workout it belonged to and shows it as a chip.

## Terminology
- **Workout** — the named collection (e.g. "Spring 2026"). Has name + optional
  description. (Internally still keyed under the existing `PROGRAM#` prefix to
  minimize migration; "program" is an internal word only.)
- **Day** — a training day inside a workout (e.g. "Upper B", "Leg Day"). We use
  **Day** because it matches natural usage ("leg day", "upper day"). Rejected
  alternatives: "Session" (already means a *logged* instance — `SESSION#…`, "New
  Session", `SessionDetail`), "Routine" (already used by Core Routines). "Training
  Day" is an acceptable longer form if "Day" alone reads as too bare in the UI.
- **Session** — a logged instance of a Day on a date (unchanged meaning).

A Day has: `name`, optional `day` label (e.g. "Monday" — descriptive only, not
enforced; you can do Monday's day on Sunday), optional subtitle (kept in the existing
`focus` field — no rename/migration, labeled "Subtitle" in the UI), and an ordered
`exercises[]`. No "main exercise" concept — the first exercise in the list is
implicitly primary, as today.

## Data model

### Active pointer (single source of truth)
```
PK = APP_STATE, SK = ACTIVE_WORKOUT  →  { workoutId }
```
Switching active = one write to this record. Guarantees exactly one active; no
per-record `active` flag to drift.

### Workout registry (metadata + listing)
We cannot `Scan` (IAM denies it), so a single registry record holds every workout's
metadata — one read lists all workouts and resolves chips:
```
PK = APP_STATE, SK = WORKOUTS
→ { workouts: [ { workoutId, name, description, color, dayOrder: [dayId, …], createdAt, deleted?: bool } ] }
```
- `color` drives the workout chip (reuse the `TAG_COLORS` palette).
- `dayOrder` is the ordered array of day IDs — render days in this order. "Order"
  is just array position; reordering rewrites this one array.
- `deleted: true` is the soft-delete flag; the entry is retained so chips resolve.
- `getWorkouts`/`upsertWorkoutMeta` read/merge this record; days live separately
  under `PROGRAM#<workoutId>` (below).

### Day template (unchanged shape, now one set per workout)
```
PK = PROGRAM#<workoutId>, SK = SESSION_TYPE#<dayId>
→ { dayId, name, day?, subtitle?, exercises[] }
```
- `dayId` is globally unique (`<slug>-<timestamp>`, like exercise IDs), so it never
  collides across workouts.
- Existing `spring2026` day items already match this; only a `META` item and the
  active pointer need to be added for the current workout.

### Session (logged) — key UNCHANGED, workout stored as fields
```
PK = SESSION#<dayId>, SK = DATE#<date>
→ { …existing fields…, workoutId, workoutName }
```
- **Decided: field-only, not a key change.** New workouts' day ids are globally
  unique (`slug-timestamp`; `spring2026`'s `lower-a` etc. are used by no other
  workout), so `SESSION#<dayId>` never collides across workouts. Putting the workout
  in the key (`SESSION#<workoutId>#<dayId>`) would have the same PK granularity as
  today (per-day) — no query benefit — while forcing a full key-rewrite migration and
  threading `workoutId` through every session function, caller and route. Fields give
  the chip, filtering, and all-workouts history with a safe additive backfill.
- `workoutId` + `workoutName` are stamped on session creation (from the active
  workout) and backfilled onto existing sessions via `UpdateCommand` (no key rewrite).
- Session functions keep their `(sessionType, date)` signature unchanged.
- History spans all workouts by querying each `dayId` from every workout's `dayOrder`
  (registry). Caveat of the no-`Scan` design: a day removed from a workout's
  `dayOrder` orphans its sessions from the History query (acceptable — removed days
  here had no sessions).

## Workout chip on sessions ("default" / system tags)
- Store `workoutId` (and denormalized `workoutName` for resilience) as first-class
  fields on each session — **not** a user-editable tag.
- Render as a chip using the workout's `color`, visually distinct from user tags
  (reuse the system-pill style from `STYLE.md`). This introduces a general notion of
  **default/system tags** (workout, deload) separate from user-created tags.
- Resolution order mirrors `resolveSessionTags`: `session.workoutName` →
  look up workout meta by `workoutId` → fallback label. Because the name is
  denormalized, the chip still renders after a workout is deleted.

## Deleting a workout
Only inactive workouts can be deleted. **Decided: soft-delete** — set
`deleted: true` on the meta, drop it from all lists, but keep the meta + day
templates + all sessions. This preserves history and keeps chips resolvable, and
allows undelete. (We can add hard-delete of day templates later if clutter matters;
sessions and the meta identity must always be retained so history stays intact.)

## Templates
"New Workout" offers: **blank** or **copy from an existing workout**. Cloning deep-
copies the source's days + exercises + subs, assigning **new** `dayId`s under the
new `workoutId`. (Same pattern as the Add-Exercise "copy from existing" we built.)

## Migration (one-time script, with defensive fallback in code)
1. Create `META` for the current workout: `workoutId = spring2026`, `name = "Spring 2026"`,
   a color, `dayOrder` from the current `SESSION_ORDER`. (Also replaces the hardcoded
   `name: 'Fall 2026'` in `ProgramContext` — the name now comes from `META`.)
2. Set the active pointer → `spring2026`.
3. Rewrite existing sessions: `SESSION#<dayId>` → `SESSION#spring2026#<dayId>`, add
   `workoutId = spring2026`, `workoutName = "Spring 2026"`, `dayId`.
4. Defensive code: a session or query with a missing `workoutId` resolves to the
   active workout / `spring2026` (per the "guard against missing fields" rule), so a
   missed record can't crash history or the chip.

## UI
Keep the **active workout visible with zero extra clicks**: "Manage Workout"
continues to land directly on the active workout's days (as today), editable in
place.

Placement of the entry point: a small **header at the top of Manage Workout** showing
the active workout's name (e.g. "Spring 2026") with an **"All Workouts →"** control
next to it. This keeps the active workout's days in view immediately (no extra clicks)
while making clear *which* workout you're editing and giving one tap to the list.

Tapping "All Workouts →" opens a list screen:
- Active workout at top with an **Active** badge.
- Inactive workouts below.
- **+ New Workout** (blank) and **+ New from template** (clone).
- Per inactive workout: **Set active**, **Edit**, **Delete**.
- Tapping any workout opens the same day-editor UI, scoped to that workout.

In the day editor, days can be **reordered** with up/down arrows (writes the new
`dayOrder` via `setDayOrder`). Up/down rather than drag — more reliable on iOS touch
and matches the app's minimal style.

Naming: the active editor stays "Manage Workout"; the list is "All Workouts" — this
avoids the "Manage Workout vs Manage Workouts" collision from the first sketch. The
list is the logical parent, but we reach it from the active view so the common case
(see/edit the active workout) stays one tap.

## API / function surface
So a workout can be created by handing Claude a plan (no UI needed). New functions in
`frontend/src/lib/dynamodb.js`:
- `getActiveWorkoutId()`, `setActiveWorkout(workoutId)`
- `getWorkouts()` (metas, excl. soft-deleted), `getWorkout(workoutId)` (meta + days)
- `putWorkoutMeta(workoutId, meta)`, `putWorkoutDay(workoutId, dayId, data)`,
  `deleteWorkoutDay(workoutId, dayId)`, `setDayOrder(workoutId, [dayId,…])`
- `createWorkout({ name, description, days })` → returns `workoutId`
- `cloneWorkout(sourceWorkoutId, { name, description })`
- `softDeleteWorkout(workoutId)`
- Session functions (`getSession`, `putSession`, `getRecentSessions`, history sync)
  gain a `workoutId` parameter.

Plus `scripts/create-workout.mjs <plan.json>` so a plan can be applied directly.

## Testing (tags & IDs — pre-catch bugs)
Pure, unit-testable helpers (node env, like the existing `__tests__`):
- **ID/slug generation** for new `workoutId` and `dayId` — slug rules, uniqueness,
  special-char stripping (reuse/align with `exerciseKey`'s normalization).
- **Session key construction** `SESSION#<workoutId>#<dayId>` — round-trips, and the
  defensive parse of a legacy `SESSION#<dayId>` key → default workout.
- **`workoutId` resolution with missing field** → falls back to active/default,
  never throws (mirrors `resolveSessionTags` legacy handling).
- **Workout chip resolution** — `workoutName` denorm → meta lookup → fallback;
  resolves even when the workout is soft-deleted.
- **Clone/template ID regeneration** — cloned days/exercises get fresh IDs, none
  shared with the source; `dayOrder` preserved.
- **Active-pointer invariant** — `setActiveWorkout` yields exactly one active.
- Extend tag tests: default/system tags (workout, deload) are distinguished from
  user tags and never collide on id.

Follow the repo rule: only add tests for this feature's logic (not blanket coverage).

## Implemented (v1.8.x)
- Data layer, registry, active pointer, migration, backup script.
- Active-workout-driven ProgramContext; Manage Workout + StartSession read `dayOrder`.
- Workout chip on History + SessionDetail (live name, denorm fallback).
- All Workouts screen: set active (inline confirm + resume-cache clear), duplicate
  (clone), delete (soft), rename + description (edited in place).
- Day reorder (up/down arrows) in Manage Workout.
- **Sync Options** moved to its own page (Home menu), out of Manage Workout.
- **WorkoutEditor** (`/manage/workouts/:workoutId`, from the Workouts screen) — scoped
  to any workout (active or inactive): create a blank workout; add/rename/remove/reorder
  days; within a day add exercises from the library (prefilled with their default
  sets/reps), edit sets/reps/RIR/rest, remove, and reorder.

## Deferred follow-ups
- **Subs & advanced per-exercise fields in the editor** — the WorkoutEditor doesn't yet
  edit an exercise's substitutions or its superset / per-side / optional flags. Add via
  the `create-workout.mjs` API script, or (for subs on the active workout) Manage
  Workout's sub picker.

## Out of scope / future
- **5/3/1 per workout.** TMs stay global for now. Later: a per-workout checkbox
  "use 5/3/1 with current TMs". Must be addressed before a second 5/3/1 workout.
- **Per-workout tags.** Tags are global today (`TAGS/ALL`). Later: scope user tags to
  a workout, with a UI to pull a tag from the global library into a workout. Deferred
  until after the initial multi-workout change. (The workout chip itself is a *system*
  tag and is unaffected.)
- Hard-delete / archive cleanup of day templates.

## Resolved decisions
- Workout name for the current program: **"Spring 2026"** (`workoutId = spring2026`).
- Inner term: **Day**.
- Subtitle kept in the existing `focus` field (no migration), labeled "Subtitle".
- Delete: **soft-delete**.
- `CLAUDE.md` updated: active development happens in this repo.

## Switching the active workout
- Sessions auto-persist continuously, so switching **never loses data** and needs no
  "save or clear" prompt. The in-progress session stays in History with its chip.
- Use a simple **inline confirm** (Yes/Cancel row, matching the app's existing
  delete/sync confirms — not a modal popup) on "Set active".
- On switch, **clear the Home resume-session cache** so a stale resume from the
  previous workout's day isn't offered.

## History scope — all workouts
Both **session history** and **exercise history** show entries across *all* workouts,
told apart by the workout chip. Exercise history (`EXERCISE_LIB`) is already global by
exercise name, so it spans workouts for free; the session History screen queries every
workout's days (not just the active one).
