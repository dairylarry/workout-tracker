import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useProgram } from '../context/ProgramContext'
import { getWorkoutDays } from '../lib/dynamodb'
import { getDisplayName } from '../constants/exercises'
import '../styles/ManageWorkout.css'

export default function WorkoutView() {
  const { workoutId } = useParams()
  const navigate = useNavigate()
  const { workouts, exerciseLibrary } = useProgram()
  const [days, setDays] = useState(null)

  const meta = workouts.find(w => w.workoutId === workoutId)

  useEffect(() => {
    async function load() {
      setDays(await getWorkoutDays(workoutId))
    }
    load()
  }, [workoutId])

  return (
    <div className="manage-workout">
      <button className="back" onClick={() => navigate('/manage/workouts')}>← Back</button>
      <div className="mw-page-header">
        <h2>{meta?.name || 'Workout'}</h2>
        {meta?.description && <p className="mw-workout-meta">{meta.description}</p>}
      </div>

      <div className="mw-actions">
        <button className="mw-edit-btn" onClick={() => navigate(`/manage/workouts/${workoutId}/edit`)}>Edit</button>
      </div>

      {days === null && <p>Loading...</p>}
      {days !== null && days.length === 0 && <p className="mw-no-subs">No days yet.</p>}

      {(days || []).map(day => (
        <div key={day.dayId} className="mw-session">
          <h3>{day.name} <span className="mw-day">{[day.day, day.focus].filter(Boolean).join(' · ')}</span></h3>

          {(day.exercises || []).map(ex => (
            <div key={ex.slotId || ex.name} className="mw-exercise">
              <div className="mw-exercise-header">
                <div className="mw-exercise-name">
                  {getDisplayName(ex.name, exerciseLibrary)}
                  {ex.superset && <span className={`mw-superset-badge superset-${ex.superset.toLowerCase()}`}>Superset {ex.superset}</span>}
                </div>
                {ex.is531 ? (
                  <span className="mw-badge-531">5s PRO</span>
                ) : (
                  <span className="mw-exercise-meta">
                    {`${ex.sets} × ${ex.repRange[0] === ex.repRange[1] ? ex.repRange[0] : `${ex.repRange[0]}–${ex.repRange[1]}`}${ex.perSide ? '/side' : ''} · RIR ${ex.rir} · ${ex.rest}`}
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
      ))}
    </div>
  )
}
