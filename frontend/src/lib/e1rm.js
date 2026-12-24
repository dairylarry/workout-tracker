// Epley estimated 1-rep max. Returns null for a set with no load or no reps.
export function estimate1RM(weight, reps) {
  const w = Number(weight)
  const r = Number(reps)
  if (!(w > 0) || !(r > 0)) return null
  return w * (1 + r / 30)
}

export const LB_PER_KG = 2.20462

// Best (highest) estimated 1RM across a history entry's sets, normalized to lb
// and rounded. Returns null when no set has both a load and reps.
export function bestSetE1RM(entry) {
  const toLb = entry.weightUnit === 'kg' ? LB_PER_KG : 1
  let best = null
  for (const s of entry.sets || []) {
    const e = estimate1RM(Number(s.weight) * toLb, s.reps)
    if (e != null && (best == null || e > best)) best = e
  }
  return best == null ? null : Math.round(best)
}
