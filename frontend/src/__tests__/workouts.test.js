import { describe, it, expect } from 'vitest'
import {
  DEFAULT_WORKOUT_ID,
  slugify,
  generateWorkoutId,
  generateDayId,
  sessionPK,
  sessionSK,
  parseSessionPK,
  resolveWorkoutId,
  resolveWorkoutName,
  cloneDays,
} from '../lib/workouts'

describe('slugify', () => {
  it('lowercases and hyphenates spaces', () => {
    expect(slugify('Upper B')).toBe('upper-b')
    expect(slugify('Leg Day')).toBe('leg-day')
  })
  it('strips punctuation', () => {
    expect(slugify('Push / Pull (A)')).toBe('push--pull-a')
  })
  it('handles empty/nullish', () => {
    expect(slugify('')).toBe('')
    expect(slugify(null)).toBe('')
  })
})

describe('id generation', () => {
  it('builds <slug>-<timestamp> for workouts and days', () => {
    expect(generateWorkoutId('Spring 2026', 1700000000000)).toBe('spring-2026-1700000000000')
    expect(generateDayId('Upper B', 1700000000000)).toBe('upper-b-1700000000000')
  })
  it('two days created in the same ms via generateDayId would collide — cloneDays must disambiguate', () => {
    expect(generateDayId('Row', 42)).toBe(generateDayId('Row', 42))
  })
})

describe('session key', () => {
  it('builds PK and SK', () => {
    expect(sessionPK('spring2026', 'upper-b')).toBe('SESSION#spring2026#upper-b')
    expect(sessionSK('2026-12-14')).toBe('DATE#2026-12-14')
  })
})

describe('parseSessionPK', () => {
  it('parses the multi-workout form', () => {
    expect(parseSessionPK('SESSION#spring2026#upper-b')).toEqual({ workoutId: 'spring2026', dayId: 'upper-b' })
  })
  it('keeps a hyphenated/slug-timestamp dayId intact (splits on first # only)', () => {
    expect(parseSessionPK('SESSION#cut-2027-1700000000000#leg-day-1700000000001'))
      .toEqual({ workoutId: 'cut-2027-1700000000000', dayId: 'leg-day-1700000000001' })
  })
  it('falls back to the default workout for a legacy SESSION#<dayId> key', () => {
    expect(parseSessionPK('SESSION#upper-b')).toEqual({ workoutId: DEFAULT_WORKOUT_ID, dayId: 'upper-b' })
  })
  it('uses the provided default for legacy keys', () => {
    expect(parseSessionPK('SESSION#upper-b', 'other')).toEqual({ workoutId: 'other', dayId: 'upper-b' })
  })
})

describe('resolveWorkoutId', () => {
  it('uses the session field when present', () => {
    expect(resolveWorkoutId({ workoutId: 'cut-2027' }, 'spring2026')).toBe('cut-2027')
  })
  it('falls back to the active workout when the field is missing', () => {
    expect(resolveWorkoutId({}, 'active-x')).toBe('active-x')
  })
  it('falls back to the default when there is no active either', () => {
    expect(resolveWorkoutId({})).toBe(DEFAULT_WORKOUT_ID)
    expect(resolveWorkoutId(null)).toBe(DEFAULT_WORKOUT_ID)
  })
})

describe('resolveWorkoutName (chip)', () => {
  const byId = { spring2026: { name: 'Spring 2026' } }
  it('prefers the live workout name so a rename reflects everywhere', () => {
    // Session was stamped with an old name; the live registry name wins.
    expect(resolveWorkoutName({ workoutName: 'Old Name', workoutId: 'spring2026' }, byId)).toBe('Spring 2026')
  })
  it('uses the live name when there is no denormalized name', () => {
    expect(resolveWorkoutName({ workoutId: 'spring2026' }, byId)).toBe('Spring 2026')
  })
  it('falls back to the denormalized name for a deleted workout (not in the map)', () => {
    expect(resolveWorkoutName({ workoutId: 'cut-2027', workoutName: 'Cut 2027' }, byId)).toBe('Cut 2027')
  })
  it('falls back to the id, then empty, when nothing resolves', () => {
    expect(resolveWorkoutName({ workoutId: 'ghost' }, byId)).toBe('ghost')
    expect(resolveWorkoutName({}, byId)).toBe('')
  })
})

describe('cloneDays', () => {
  const source = [
    { dayId: 'upper-b-1', name: 'Upper B', day: 'Friday', focus: 'Hypertrophy', exercises: [{ slotId: 'x', name: 'Bench' }] },
    { dayId: 'leg-day-1', name: 'Leg Day', exercises: [] },
  ]
  it('assigns fresh ids, none shared with the source', () => {
    const cloned = cloneDays(source, 1700000000000)
    const srcIds = new Set(source.map(d => d.dayId))
    expect(cloned.every(d => !srcIds.has(d.dayId))).toBe(true)
  })
  it('gives unique ids even within the same millisecond', () => {
    const cloned = cloneDays(source, 1700000000000)
    expect(new Set(cloned.map(d => d.dayId)).size).toBe(cloned.length)
    expect(cloned[0].dayId).toBe('upper-b-1700000000000-0')
    expect(cloned[1].dayId).toBe('leg-day-1700000000000-1')
  })
  it('preserves order and all other fields', () => {
    const cloned = cloneDays(source, 1700000000000)
    expect(cloned[0]).toMatchObject({ name: 'Upper B', day: 'Friday', focus: 'Hypertrophy', exercises: [{ slotId: 'x', name: 'Bench' }] })
    expect(cloned[1].name).toBe('Leg Day')
  })
  it('handles empty/nullish input', () => {
    expect(cloneDays([])).toEqual([])
    expect(cloneDays(null)).toEqual([])
  })
})
