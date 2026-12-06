// Derives the EXERCISE_LIB sort key from an exercise name/ID. Slug-timestamp IDs
// pass through unchanged; human-readable name IDs are normalized to a slug.
// Single source of truth — every EXERCISE_LIB read/write must key off this so
// create, update, history, and delete all resolve to the same record.
export function exerciseSK(name) {
  return `EXERCISE#${name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`
}
