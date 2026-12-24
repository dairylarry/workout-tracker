// Guards the exercise-library state update: a refresh must replace the library
// only with a real list. Ignoring non-array input prevents an accidental
// refreshExerciseLibrary(undefined) — e.g. a failed/empty fetch — from wiping
// the in-memory library.
export function nextExerciseLibrary(current, incoming) {
  return Array.isArray(incoming) ? incoming : current
}
