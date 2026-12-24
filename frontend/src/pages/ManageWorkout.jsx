import { useNavigate } from 'react-router-dom'
import { useProgram } from '../context/ProgramContext'
import { getDisplayName } from '../constants/exercises'
import '../styles/ManageWorkout.css'

// Exercises with reduced sets on 5-day weeks. Value = sets to subtract.
const FIVE_DAY_REDUCTIONS = {
  'upper-a': { 'EZ Bar Skullcrusher': 1, 'EZ Bar Curl': 1 },
  'upper-b': { 'Cable Lateral Raise': 1, 'Hammer Curl': 1 },
}

export default function ManageWorkout() {
  const navigate = useNavigate()
  const { program, exerciseLibrary } = useProgram()

  if (!program) return <div className="manage-workout"><p>Loading...</p></div>

  return (
    <div className="manage-workout">
      <button className="back" onClick={() => navigate('/')}>← Back</button>
      <div className="mw-active-header">
        <h2>Manage Workout</h2>
        <button className="mw-all-workouts-link" onClick={() => navigate('/manage/workouts')}>
          {program.name} · All Workouts →
        </button>
      </div>

      <div className="mw-actions">
        <button className="mw-edit-btn" onClick={() => navigate(`/manage/workouts/${program.workoutId}/edit`)}>Edit Current Workout</button>
        <button className="mw-nav-btn" onClick={() => navigate('/manage/tags')}>Manage Tags</button>
      </div>

      {program.dayOrder.map(sessionId => {
        const session = program.sessionTypes[sessionId]
        if (!session) return null

        return (
          <div key={sessionId} className="mw-session">
            <h3>{session.name} <span className="mw-day">{[session.day, session.focus].filter(Boolean).join(' · ')}</span></h3>

            {session.exercises.map(ex => (
              <div key={ex.name} className="mw-exercise">
                <div className="mw-exercise-header">
                  <div className="mw-exercise-name">
                    {getDisplayName(ex.name, exerciseLibrary)}
                    {ex.superset && <span className={`mw-superset-badge superset-${ex.superset.toLowerCase()}`}>Superset {ex.superset}</span>}
                  </div>
                  {ex.is531 ? (
                    <span className="mw-badge-531">5s PRO</span>
                  ) : (
                    <span className="mw-exercise-meta">
                      {(() => {
                        const reduction = FIVE_DAY_REDUCTIONS[sessionId]?.[ex.name]
                        const setsDisplay = reduction ? `${ex.sets} / ${ex.sets - reduction}` : ex.sets
                        return `${setsDisplay} × ${ex.repRange[0] === ex.repRange[1] ? ex.repRange[0] : `${ex.repRange[0]}–${ex.repRange[1]}`}${ex.perSide ? '/side' : ''} · RIR ${ex.rir} · ${ex.rest}`
                      })()}
                    </span>
                  )}
                </div>

                {!ex.is531 && (
                  <div className="mw-subs">
                    <div className="mw-subs-label">Subs:</div>
                    <div className="mw-subs-list">
                      {(ex.subs || []).length === 0 && <span className="mw-no-subs">None</span>}
                      {(ex.subs || []).map(sub => {
                        const subName = typeof sub === 'object' ? sub.name : sub
                        const subDetail = typeof sub === 'object'
                          ? ` (${sub.sets}×${sub.repRange[0] === sub.repRange[1] ? sub.repRange[0] : `${sub.repRange[0]}–${sub.repRange[1]}`}, RIR ${sub.rir})`
                          : ''
                        return (
                          <div key={subName} className="mw-sub-chip">
                            <span>{getDisplayName(subName, exerciseLibrary)}{subDetail}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
