import { describe, it, expect } from 'vitest'
import { nextExerciseLibrary } from '../lib/exerciseLibrary'

const CURRENT = [{ name: 'Barbell Back Squat', history: [] }]

describe('nextExerciseLibrary — refresh guard', () => {
  it('replaces the library with a fetched list', () => {
    const incoming = [{ name: 'Bench Press' }]
    expect(nextExerciseLibrary(CURRENT, incoming)).toBe(incoming)
  })

  it('accepts an empty list (a valid, fully-cleared library)', () => {
    expect(nextExerciseLibrary(CURRENT, [])).toEqual([])
  })

  it('keeps the current library when a refresh passes undefined (failed/empty fetch)', () => {
    expect(nextExerciseLibrary(CURRENT, undefined)).toBe(CURRENT)
  })

  it('keeps the current library when passed null', () => {
    expect(nextExerciseLibrary(CURRENT, null)).toBe(CURRENT)
  })

  it('keeps the current library when passed a non-array', () => {
    expect(nextExerciseLibrary(CURRENT, { oops: true })).toBe(CURRENT)
  })
})
