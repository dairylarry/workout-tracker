// Resolves the effective rep range and RIR for the active exercise name in a slot.
// Priority: base slot → object sub → library defaultRepRange → slot fallback
export function getRangeRir(name, exConfig, library) {
  if (!name) return { repRange: null, rir: null }
  if (exConfig && name === exConfig.name) {
    return { repRange: exConfig.repRange, rir: exConfig.rir }
  }
  const objSub = exConfig?.subs?.find(s => typeof s === 'object' && s.name === name)
  if (objSub) {
    return { repRange: objSub.repRange, rir: objSub.rir }
  }
  const libEntry = library?.find(e => e.name === name)
  if (libEntry?.defaultRepRange) {
    return { repRange: libEntry.defaultRepRange, rir: exConfig?.rir ?? null }
  }
  // Plain string sub or unknown exercise: inherit the slot's rep scheme
  return { repRange: exConfig?.repRange ?? null, rir: exConfig?.rir ?? null }
}
