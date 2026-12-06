export const MG = {
  QUADS: 'quads',
  HAMSTRINGS: 'hamstrings',
  GLUTES: 'glutes',
  CALVES: 'calves',
  CHEST: 'chest',
  BACK: 'back',
  SHOULDERS: 'shoulders',
  BICEPS: 'biceps',
  TRICEPS: 'triceps',
  CORE: 'core',
}

export const FAM = {
  SQUAT: 'squat',
  LEG_EXTENSION: 'leg-extension',
  HINGE: 'hinge',
  LEG_CURL: 'leg-curl',
  HIP_THRUST: 'hip-thrust',
  CALF_RAISE: 'calf-raise',
  PRESS: 'press',
  FLY: 'fly',
  PULL: 'pull',
  ROW: 'row',
  REAR_DELT: 'rear-delt',
  LATERAL_RAISE: 'lateral-raise',
  PUSHDOWN: 'pushdown',
  EXTENSION: 'extension',
  CURL: 'curl',
  ABS: 'abs',
}

export const MUSCLE_GROUPS = Object.values(MG)
export const EXERCISE_FAMILIES = Object.values(FAM)

// Baseline used when adding an exercise with no family/clone to prefill from,
// and when rep range or sets are left blank on save.
export const GLOBAL_DEFAULT = { repRange: [8, 12], sets: 3 }

// Starting defaults prefilled when a family is chosen while adding an exercise.
// Suggestions only — always editable per exercise. A new family needs an entry here.
export const FAMILY_DEFAULTS = {
  [FAM.SQUAT]: { repRange: [8, 12], sets: 3 },
  [FAM.LEG_EXTENSION]: { repRange: [10, 12], sets: 3 },
  [FAM.HINGE]: { repRange: [6, 10], sets: 3 },
  [FAM.LEG_CURL]: { repRange: [10, 12], sets: 3 },
  [FAM.HIP_THRUST]: { repRange: [8, 12], sets: 2 },
  [FAM.CALF_RAISE]: { repRange: [15, 20], sets: 3 },
  [FAM.PRESS]: { repRange: [8, 12], sets: 3 },
  [FAM.FLY]: { repRange: [12, 15], sets: 3 },
  [FAM.PULL]: { repRange: [8, 12], sets: 3 },
  [FAM.ROW]: { repRange: [8, 12], sets: 3 },
  [FAM.REAR_DELT]: { repRange: [12, 15], sets: 3 },
  [FAM.LATERAL_RAISE]: { repRange: [12, 20], sets: 3 },
  [FAM.PUSHDOWN]: { repRange: [10, 12], sets: 3 },
  [FAM.EXTENSION]: { repRange: [10, 12], sets: 3 },
  [FAM.CURL]: { repRange: [10, 12], sets: 3 },
  [FAM.ABS]: { repRange: [10, 15], sets: 3 },
}
