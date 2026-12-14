import { useProgram } from '../context/ProgramContext'
import { resolveWorkoutId } from '../lib/workouts'

// System/default tag marking which workout a session belongs to. Resolves the name
// from the session's denormalized workoutName, then the registry, then the id — and
// falls back to the active workout for pre-migration sessions with no workoutId.
export default function WorkoutChip({ session }) {
  const { workouts, activeWorkoutId } = useProgram()
  const workoutId = resolveWorkoutId(session, activeWorkoutId)
  const meta = workouts?.find(w => w.workoutId === workoutId)
  const name = session?.workoutName || meta?.name || workoutId
  if (!name) return null
  const style = meta?.color ? { color: meta.color.text } : undefined
  return <span className="workout-chip" style={style}>{name}</span>
}
