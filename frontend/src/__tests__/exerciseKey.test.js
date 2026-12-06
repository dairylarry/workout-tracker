import { describe, it, expect } from 'vitest'
import { exerciseSK } from '../lib/exerciseKey'

describe('exerciseSK', () => {
  it('normalizes a human-readable name to a lowercased, hyphenated slug', () => {
    expect(exerciseSK('Machine Chest-Supported Row')).toBe('EXERCISE#machine-chest-supported-row')
  })

  it('passes a slug-timestamp ID through unchanged', () => {
    expect(exerciseSK('t-bar-row-1790353668642')).toBe('EXERCISE#t-bar-row-1790353668642')
  })

  it('collapses multiple spaces into a single dash', () => {
    expect(exerciseSK('Cable  Lateral  Raise')).toBe('EXERCISE#cable-lateral-raise')
  })

  // Regression: history write/remove used to omit the special-char strip that
  // create/meta applied, so a name with parens resolved to a different SK and
  // history writes silently missed the record.
  it('strips parentheses so create and history paths resolve to the same SK', () => {
    expect(exerciseSK('DB RDL (dumbbell)')).toBe('EXERCISE#db-rdl-dumbbell')
  })

  it('strips slashes and other punctuation', () => {
    expect(exerciseSK('Cross-Body / Hammer Curl')).toBe('EXERCISE#cross-body--hammer-curl')
  })

  it('is idempotent on an already-normalized name', () => {
    const once = exerciseSK('EZ Bar Skullcrusher')
    expect(exerciseSK(once.replace('EXERCISE#', ''))).toBe(once)
  })
})
