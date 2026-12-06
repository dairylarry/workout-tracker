import { describe, it, expect } from 'vitest'
import { getRangeRir } from '../lib/exerciseRanges'

const BASE_SLOT = {
  name: 'Machine Chest-Supported Row',
  repRange: [8, 12],
  rir: 2,
  subs: [
    'T-Bar Row',
    'Chest-Supported DB Row',
    { name: 'Single-Arm DB Row', repRange: [10, 15], rir: 1 },
  ],
}

describe('getRangeRir', () => {
  it('returns slot range for the base exercise', () => {
    expect(getRangeRir('Machine Chest-Supported Row', BASE_SLOT, [])).toEqual({ repRange: [8, 12], rir: 2 })
  })

  it('returns object sub range for a configured object sub', () => {
    expect(getRangeRir('Single-Arm DB Row', BASE_SLOT, [])).toEqual({ repRange: [10, 15], rir: 1 })
  })

  it('falls back to slot range for a plain string sub with no library entry', () => {
    // This was the crash: T-Bar Row is a string sub, library has no entry → used to return null
    expect(getRangeRir('T-Bar Row', BASE_SLOT, [])).toEqual({ repRange: [8, 12], rir: 2 })
  })

  it('falls back to slot range for a plain string sub not in the library', () => {
    const library = [{ name: 'Some Other Exercise', defaultRepRange: [6, 8] }]
    expect(getRangeRir('Chest-Supported DB Row', BASE_SLOT, library)).toEqual({ repRange: [8, 12], rir: 2 })
  })

  it('uses library defaultRepRange when the sub has one', () => {
    const library = [{ name: 'T-Bar Row', defaultRepRange: [6, 10] }]
    expect(getRangeRir('T-Bar Row', BASE_SLOT, library)).toEqual({ repRange: [6, 10], rir: 2 })
  })

  // End-to-end: a new exercise is created (slug-timestamp ID), added to the
  // program as a plain string sub, then swapped in. It carries a defaultRepRange.
  it('uses library defaultRepRange for a slug-ID sub that exists in the library', () => {
    const slot = { ...BASE_SLOT, subs: ['t-bar-row-1790353668642', 'Chest-Supported DB Row'] }
    const library = [{ name: 't-bar-row-1790353668642', displayName: 'T-Bar Row', defaultRepRange: [6, 10] }]
    expect(getRangeRir('t-bar-row-1790353668642', slot, library)).toEqual({ repRange: [6, 10], rir: 2 })
  })

  // A slug-ID sub whose library record lacks defaultRepRange must still not crash.
  it('falls back to slot range for a slug-ID sub with no defaultRepRange', () => {
    const slot = { ...BASE_SLOT, subs: ['t-bar-row-1790353668642'] }
    const library = [{ name: 't-bar-row-1790353668642', displayName: 'T-Bar Row' }]
    expect(getRangeRir('t-bar-row-1790353668642', slot, library)).toEqual({ repRange: [8, 12], rir: 2 })
  })

  // Guards displayRange[0] in the render: slot itself has a null repRange (5/3/1).
  it('returns null repRange when the base slot itself has none', () => {
    const slot = { name: 'Barbell Back Squat', repRange: null, rir: null, is531: true }
    expect(getRangeRir('mystery-exercise', slot, [])).toEqual({ repRange: null, rir: null })
  })

  it('returns nulls for a falsy name', () => {
    expect(getRangeRir(null, BASE_SLOT, [])).toEqual({ repRange: null, rir: null })
    expect(getRangeRir('', BASE_SLOT, [])).toEqual({ repRange: null, rir: null })
  })

  it('handles missing exConfig gracefully', () => {
    expect(getRangeRir('T-Bar Row', null, [])).toEqual({ repRange: null, rir: null })
  })
})
