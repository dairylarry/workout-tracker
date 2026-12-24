/**
 * Builds a single exercise-history entry from a session's exercise + the
 * session's current tags. Shared by the live session writer and the edit-sync
 * path so they can't diverge on what gets persisted (e.g. tags/deload).
 */
export function buildHistoryEntry({ date, sessionType, slotIndex, supplemental = false, sets, weightUnit, tags = [], note }) {
  const dedupeKey = supplemental ? { supplemental: true } : { slotIndex }
  return {
    date,
    sessionType,
    ...dedupeKey,
    sets: (sets || []).filter(s => s.weight || s.reps).map(s => ({ weight: s.weight, reps: s.reps, rir: s.rir })),
    weightUnit: weightUnit || 'lbs',
    // Legacy: keep writing deload field so pre-tag clients can still read history
    ...(tags.includes('deload') && { deload: true }),
    ...(tags.length && { tags }),
    ...(note && { note }),
  }
}

/**
 * Builds the list of EXERCISE_LIB cache operations needed after a session edit.
 * Returns an array of { op: 'remove'|'update', name, args } descriptors so the
 * logic can be tested without a DynamoDB connection.
 */
export function buildExerciseHistoryOps(editExercises, prevExercises, { date, sessionType, tags = [] }) {
  return editExercises.flatMap((ex, slotIndex) => {
    const newName = ex.swappedName || ex.name
    const oldName = prevExercises[slotIndex]?.swappedName || prevExercises[slotIndex]?.name
    const hasSets = ex.sets?.some(s => s.weight || s.reps)
    if (!hasSets) return []

    const isSupplemental = !!ex.supplemental
    const result = []

    if (oldName && oldName !== newName) {
      result.push({
        op: 'remove',
        name: oldName,
        args: isSupplemental
          ? { date, sessionType, supplemental: true }
          : { date, sessionType, slotIndex },
      })
    }

    result.push({
      op: 'update',
      name: newName,
      entry: buildHistoryEntry({
        date,
        sessionType,
        slotIndex,
        supplemental: isSupplemental,
        sets: ex.sets,
        weightUnit: ex.weightUnit,
        tags,
        note: ex.note,
      }),
    })

    return result
  })
}
