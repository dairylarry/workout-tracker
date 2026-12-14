import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProgram, seedFromConfig, seedCoreRoutines } from '../context/ProgramContext'
import { putSessionType } from '../lib/dynamodb'
import { reseedExerciseLibraryMetaOnly } from '../seeds/reseed'
import { getDisplayName } from '../constants/exercises'
import '../styles/ManageWorkout.css'

// Exercises with reduced sets on 5-day weeks. Value = sets to subtract.
const FIVE_DAY_REDUCTIONS = {
  'upper-a': { 'EZ Bar Skullcrusher': 1, 'EZ Bar Curl': 1 },
  'upper-b': { 'Cable Lateral Raise': 1, 'Hammer Curl': 1 },
}
const MUSCLE_GROUPS = ['quads', 'hamstrings', 'glutes', 'calves', 'chest', 'back', 'shoulders', 'biceps', 'triceps', 'core']

export default function ManageWorkout() {
  const navigate = useNavigate()
  const { program, exerciseLibrary, updateProgram, updateDayOrder } = useProgram()
  const [editMode, setEditMode] = useState(false)
  const [editingSubs, setEditingSubs] = useState(null) // { sessionId, exerciseName }
  const [subFilter, setSubFilter] = useState('')
  const [subFamilyFilter, setSubFamilyFilter] = useState('')
  const [syncLibStatus, setSyncLibStatus] = useState(null) // null | 'syncing' | 'done' | 'error'
  const [syncConfigStatus, setSyncConfigStatus] = useState(null) // null | 'confirm' | 'syncing' | 'done' | 'error'
  const [syncCoreStatus, setSyncCoreStatus] = useState(null) // null | 'syncing' | 'done' | 'error'

  if (!program) return <div className="manage-workout"><p>Loading...</p></div>

  function moveDay(index, dir) {
    const order = [...program.dayOrder]
    const target = index + dir
    if (target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    updateDayOrder(order)
  }

  async function handleRemoveSub(sessionId, exerciseName, subToRemove) {
    const session = program.sessionTypes[sessionId]
    const updatedExercises = session.exercises.map(ex => {
      if (ex.name !== exerciseName) return ex
      const updatedSubs = (ex.subs || []).filter(s => {
        const name = typeof s === 'object' ? s.name : s
        return name !== subToRemove
      })
      return { ...ex, subs: updatedSubs }
    })
    const updatedSession = { ...session, exercises: updatedExercises }
    await putSessionType(sessionId, updatedSession)
    updateProgram(sessionId, updatedSession)
  }

  async function handleAddSub(sessionId, exerciseName, libExercise) {
    const session = program.sessionTypes[sessionId]
    const updatedExercises = session.exercises.map(ex => {
      if (ex.name !== exerciseName) return ex
      const currentSubs = ex.subs || []
      // Check if already a sub
      const alreadyExists = currentSubs.some(s => {
        const name = typeof s === 'object' ? s.name : s
        return name === libExercise.name
      })
      if (alreadyExists) return ex
      return { ...ex, subs: [...currentSubs, libExercise.name] }
    })
    const updatedSession = { ...session, exercises: updatedExercises }
    await putSessionType(sessionId, updatedSession)
    updateProgram(sessionId, updatedSession)
    setEditingSubs(null)
  }

  async function handleSyncLibrary() {
    setSyncLibStatus('syncing')
    try {
      await reseedExerciseLibraryMetaOnly()
      setSyncLibStatus('done')
      setTimeout(() => setSyncLibStatus(null), 2000)
    } catch (e) {
      console.error('Sync exercise library failed:', e)
      setSyncLibStatus('error')
      setTimeout(() => setSyncLibStatus(null), 3000)
    }
  }

  async function handleSyncCoreRoutines() {
    setSyncCoreStatus('syncing')
    try {
      await seedCoreRoutines()
      setSyncCoreStatus('done')
      setTimeout(() => setSyncCoreStatus(null), 2000)
    } catch (e) {
      console.error('Sync core routines failed:', e)
      setSyncCoreStatus('error')
      setTimeout(() => setSyncCoreStatus(null), 3000)
    }
  }

  async function handleSyncConfig() {
    setSyncConfigStatus('syncing')
    try {
      await seedFromConfig()
      setSyncConfigStatus('done')
      setTimeout(() => setSyncConfigStatus(null), 2000)
    } catch (e) {
      console.error('Sync program config failed:', e)
      setSyncConfigStatus('error')
      setTimeout(() => setSyncConfigStatus(null), 3000)
    }
  }

  // Filter exercise library for sub picker
  function getFilteredLibrary(exerciseName) {
    const muscleFiltered = exerciseLibrary
      .filter(ex => ex.name !== exerciseName)
      .filter(ex => !subFilter || ex.muscleGroups?.some(mg => mg === subFilter))
    return muscleFiltered
      .filter(ex => !subFamilyFilter || ex.family === subFamilyFilter)
      .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name))
  }

  // Get available families from muscle-filtered results
  function getAvailableFamilies(exerciseName) {
    const muscleFiltered = exerciseLibrary
      .filter(ex => ex.name !== exerciseName)
      .filter(ex => !subFilter || ex.muscleGroups?.some(mg => mg === subFilter))
    const families = new Set(muscleFiltered.map(ex => ex.family).filter(Boolean))
    return [...families].sort()
  }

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
        <button className="mw-nav-btn" onClick={() => navigate('/manage/tags')}>Manage Tags</button>
      </div>

      {program.dayOrder.map((sessionId, dayIndex) => {
        const session = program.sessionTypes[sessionId]
        if (!session) return null

        return (
          <div key={sessionId} className="mw-session">
            <h3>
              {editMode && (
                <span className="mw-day-reorder">
                  <button className="mw-reorder-btn" disabled={dayIndex === 0} onClick={() => moveDay(dayIndex, -1)} aria-label="Move day up">▲</button>
                  <button className="mw-reorder-btn" disabled={dayIndex === program.dayOrder.length - 1} onClick={() => moveDay(dayIndex, 1)} aria-label="Move day down">▼</button>
                </span>
              )}
              {session.name} <span className="mw-day">{[session.day, session.focus].filter(Boolean).join(' · ')}</span>
            </h3>

            {session.exercises.map(ex => {
              const isEditing = editingSubs?.sessionId === sessionId && editingSubs?.exerciseName === ex.name

              return (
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
                              {editMode && <button className="mw-sub-remove" onClick={() => handleRemoveSub(sessionId, ex.name, subName)}>✕</button>}
                            </div>
                          )
                        })}
                      </div>
                      {editMode && (
                        <button
                          className="mw-add-sub-btn"
                          onClick={() => { setEditingSubs(isEditing ? null : { sessionId, exerciseName: ex.name }); setSubFilter(''); setSubFamilyFilter('') }}
                        >
                          {isEditing ? 'Done' : '+ Add Sub'}
                        </button>
                      )}

                      {editMode && isEditing && (
                        <div className="mw-sub-picker">
                          <div className="mw-filter-row">
                            <select value={subFilter} onChange={e => { setSubFilter(e.target.value); setSubFamilyFilter('') }} className="mw-filter">
                              <option value="">All muscle groups</option>
                              {MUSCLE_GROUPS.map(mg => (
                                <option key={mg} value={mg}>{mg}</option>
                              ))}
                            </select>
                            <select value={subFamilyFilter} onChange={e => setSubFamilyFilter(e.target.value)} className="mw-filter">
                              <option value="">All families</option>
                              {getAvailableFamilies(ex.name).map(f => (
                                <option key={f} value={f}>{f}</option>
                              ))}
                            </select>
                          </div>
                          <div className="mw-sub-picker-list">
                            {getFilteredLibrary(ex.name).map(libEx => (
                              <button
                                key={libEx.name}
                                className="mw-sub-picker-item"
                                onClick={() => handleAddSub(sessionId, ex.name, libEx)}
                              >
                                {libEx.displayName || libEx.name}
                                <span className="mw-sub-picker-meta">
                                  {libEx.muscleGroups?.join(', ')}
                                  {libEx.family ? ` · ${libEx.family}` : ''}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}

      {!editMode ? (
        <button className="mw-edit-btn" onClick={() => setEditMode(true)}>Edit Workout</button>
      ) : (
        <button className="mw-done-btn" onClick={() => { setEditMode(false); setEditingSubs(null) }}>Done Editing</button>
      )}

      {editMode && (
        <div className="mw-sync-section">
          <button
            className="mw-sync-btn"
            onClick={handleSyncLibrary}
            disabled={syncLibStatus === 'syncing'}
          >
            {syncLibStatus === 'syncing' ? 'Syncing...' : syncLibStatus === 'done' ? 'Synced' : syncLibStatus === 'error' ? 'Failed — retry' : 'Sync Exercise Library'}
          </button>
          {syncConfigStatus === 'confirm' ? (
            <div className="mw-sync-confirm">
              <p className="mw-sync-warning">This will reset all subs to defaults from the seed config.</p>
              <div className="mw-sync-confirm-actions">
                <button className="mw-confirm-yes" onClick={() => { setSyncConfigStatus(null); handleSyncConfig() }}>Confirm</button>
                <button className="mw-confirm-no" onClick={() => setSyncConfigStatus(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button
              className="mw-sync-btn"
              onClick={() => setSyncConfigStatus('confirm')}
              disabled={syncConfigStatus === 'syncing'}
            >
              {syncConfigStatus === 'syncing' ? 'Syncing...' : syncConfigStatus === 'done' ? 'Synced' : syncConfigStatus === 'error' ? 'Failed — retry' : 'Sync Program Config'}
            </button>
          )}
          <button
            className="mw-sync-btn"
            onClick={handleSyncCoreRoutines}
            disabled={syncCoreStatus === 'syncing'}
          >
            {syncCoreStatus === 'syncing' ? 'Syncing...' : syncCoreStatus === 'done' ? 'Synced' : syncCoreStatus === 'error' ? 'Failed — retry' : 'Sync Core Routines'}
          </button>
        </div>
      )}

    </div>
  )
}
