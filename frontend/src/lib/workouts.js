// Pure helpers for the multi-workout model. No I/O here — DynamoDB access lives in
// dynamodb.js. See docs/add-workouts.md for the design.

export const DEFAULT_WORKOUT_ID = 'spring2026'

export function slugify(name) {
  return (name || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
}

// New workouts/days get `<slug>-<timestamp>` IDs. The original program keeps its
// bare `spring2026` id (like old vs. new exercise IDs).
export function generateWorkoutId(name, now = Date.now()) {
  return `${slugify(name)}-${now}`
}
export function generateDayId(name, now = Date.now()) {
  return `${slugify(name)}-${now}`
}

// Session record key: PK = SESSION#<workoutId>#<dayId>, SK = DATE#<date>.
export function sessionPK(workoutId, dayId) {
  return `SESSION#${workoutId}#${dayId}`
}
export function sessionSK(date) {
  return `DATE#${date}`
}

// Parse a session PK, tolerating the legacy `SESSION#<dayId>` form (pre-multi-workout).
// Splits on the first '#' only; day IDs never contain '#', so extra hyphens are safe.
export function parseSessionPK(pk, defaultWorkoutId = DEFAULT_WORKOUT_ID) {
  const rest = (pk || '').replace(/^SESSION#/, '')
  const hash = rest.indexOf('#')
  if (hash === -1) return { workoutId: defaultWorkoutId, dayId: rest } // legacy key
  return { workoutId: rest.slice(0, hash), dayId: rest.slice(hash + 1) }
}

// Resolve a session's workout id, guarding missing fields on older records.
export function resolveWorkoutId(session, activeWorkoutId = DEFAULT_WORKOUT_ID) {
  return session?.workoutId || activeWorkoutId
}

// Resolve the workout chip label: live workout name → denormalized name → id.
// Live name first so a rename reflects on every session's chip; the denormalized
// workoutName is the fallback for deleted/missing workouts (not in workoutsById).
export function resolveWorkoutName(session, workoutsById) {
  const id = session?.workoutId
  const live = id ? workoutsById?.[id]?.name : undefined
  return live || session?.workoutName || id || ''
}

// Clone day templates with fresh, unique ids. The index suffix guarantees uniqueness
// even for a batch created within the same millisecond. Caller assigns the new
// workoutId; other day fields (name, day, focus, exercises, subs) are preserved.
export function cloneDays(days, now = Date.now()) {
  return (days || []).map((d, i) => ({
    ...d,
    dayId: `${slugify(d.name)}-${now}-${i}`,
  }))
}
