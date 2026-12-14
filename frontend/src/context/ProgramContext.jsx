import { createContext, useContext, useState, useEffect } from 'react'
import { getActiveWorkoutId, getWorkouts, getWorkoutDays, putSessionType, getExerciseLibrary, putExercise, getCoreRoutines, putCoreRoutine } from '../lib/dynamodb'
import { DEFAULT_WORKOUT_ID } from '../lib/workouts'
import { PROGRAM } from '../seeds/programConfigSeed'
import { EXERCISE_SEED } from '../seeds/exerciseLibrarySeed'
import { CORE_WORKOUT_SEED } from '../seeds/coreWorkoutLibrarySeed'

const ProgramContext = createContext(null)

export function ProgramProvider({ children }) {
  const [program, setProgram] = useState(null)
  const [workouts, setWorkouts] = useState([])
  const [activeWorkoutId, setActiveWorkoutId] = useState(null)
  const [exerciseLibrary, setExerciseLibrary] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const activeId = await getActiveWorkoutId()
        const registry = await getWorkouts()
        setWorkouts(registry)
        setActiveWorkoutId(activeId)
        const meta = registry.find(w => w.workoutId === activeId)

        let days = await getWorkoutDays(activeId)
        if (days.length === 0 && activeId === DEFAULT_WORKOUT_ID) {
          // First load — seed the original program from programConfigSeed.js
          console.log('No program config in DynamoDB — seeding from programConfigSeed.js')
          await seedFromConfig()
          days = await getWorkoutDays(activeId)
        } else if (activeId === DEFAULT_WORKOUT_ID) {
          // Seed any seed session types missing from DynamoDB (legacy behavior)
          const existing = new Set(days.map(d => d.dayId))
          const missing = Object.keys(PROGRAM.sessionTypes).filter(id => !existing.has(id))
          for (const id of missing) {
            await putSessionType(id, PROGRAM.sessionTypes[id])
            days.push({ dayId: id, ...PROGRAM.sessionTypes[id] })
          }
        }

        const sessionTypes = {}
        for (const d of days) {
          const { dayId, ...data } = d
          sessionTypes[dayId] = data
        }
        setProgram({
          workoutId: activeId,
          name: meta?.name || (activeId === DEFAULT_WORKOUT_ID ? 'Spring 2026' : activeId),
          description: meta?.description || '',
          dayOrder: meta?.dayOrder || days.map(d => d.dayId),
          sessionTypes,
        })

        // Load exercise library (seed if empty)
        let lib = await getExerciseLibrary()
        if (lib.length === 0) {
          console.log('No exercise library in DynamoDB — seeding')
          await seedExerciseLibrary()
          lib = await getExerciseLibrary()
        }
        setExerciseLibrary(lib)

        // Load core routines (seed if empty)
        const coreRoutines = await getCoreRoutines()
        if (coreRoutines.length === 0) {
          console.log('No core routines in DynamoDB — seeding')
          await seedCoreRoutines()
        }
      } catch (e) {
        console.error('Failed to load program config:', e)
        // Fallback to hardcoded config
        setProgram({
          workoutId: DEFAULT_WORKOUT_ID,
          name: 'Spring 2026',
          description: '',
          dayOrder: Object.keys(PROGRAM.sessionTypes),
          sessionTypes: PROGRAM.sessionTypes,
        })
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  function updateProgram(sessionTypeId, updatedSessionType) {
    setProgram(prev => ({
      ...prev,
      sessionTypes: {
        ...prev.sessionTypes,
        [sessionTypeId]: updatedSessionType,
      },
    }))
  }

  function refreshExerciseLibrary(lib) {
    setExerciseLibrary(lib)
  }

  return (
    <ProgramContext.Provider value={{ program, workouts, activeWorkoutId, exerciseLibrary, loading, updateProgram, refreshExerciseLibrary }}>
      {children}
    </ProgramContext.Provider>
  )
}

export function useProgram() {
  const ctx = useContext(ProgramContext)
  if (!ctx) throw new Error('useProgram must be used within ProgramProvider')
  return ctx
}

/**
 * Seed DynamoDB from programConfig.js.
 * Call this on first load or when programConfig.js is updated.
 */
export async function seedFromConfig() {
  for (const [id, sessionType] of Object.entries(PROGRAM.sessionTypes)) {
    await putSessionType(id, sessionType)
  }
  console.log('Program config seeded to DynamoDB')
}

/**
 * Seed exercise library from exerciseLibrarySeed.js.
 */
export async function seedExerciseLibrary() {
  for (const exercise of EXERCISE_SEED) {
    await putExercise({ ...exercise, createdAt: new Date().toISOString().split('T')[0] })
  }
  console.log(`Exercise library seeded: ${EXERCISE_SEED.length} exercises`)
}

/**
 * Seed core workout routines from coreWorkoutLibrarySeed.js.
 */
export async function seedCoreRoutines() {
  for (const routine of CORE_WORKOUT_SEED) {
    await putCoreRoutine(routine)
  }
  console.log(`Core routines seeded: ${CORE_WORKOUT_SEED.length} routines`)
}
