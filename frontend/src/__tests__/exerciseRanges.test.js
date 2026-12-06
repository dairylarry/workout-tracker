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

  it('returns nulls for a falsy name', () => {
    expect(getRangeRir(null, BASE_SLOT, [])).toEqual({ repRange: null, rir: null })
    expect(getRangeRir('', BASE_SLOT, [])).toEqual({ repRange: null, rir: null })
  })

  it('handles missing exConfig gracefully', () => {
    expect(getRangeRir('T-Bar Row', null, [])).toEqual({ repRange: null, rir: null })
  })
})
