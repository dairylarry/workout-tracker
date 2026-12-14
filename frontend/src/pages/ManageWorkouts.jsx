import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProgram } from '../context/ProgramContext'
import { cloneWorkout, softDeleteWorkout } from '../lib/dynamodb'
import '../styles/ManageWorkout.css'

export default function ManageWorkouts() {
  const navigate = useNavigate()
  const { workouts, activeWorkoutId, switchActiveWorkout, refreshWorkouts, renameWorkout } = useProgram()
  const [confirmSwitch, setConfirmSwitch] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [dupId, setDupId] = useState(null)
  const [dupName, setDupName] = useState('')
  const [renameId, setRenameId] = useState(null)
  const [renameName, setRenameName] = useState('')
  const [renameDesc, setRenameDesc] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSwitch(workoutId) {
    setBusy(true)
    try {
      await switchActiveWorkout(workoutId)
      setConfirmSwitch(null)
    } finally { setBusy(false) }
  }

  async function handleDelete(workoutId) {
    setBusy(true)
    try {
      await softDeleteWorkout(workoutId)
      await refreshWorkouts()
      setConfirmDelete(null)
    } finally { setBusy(false) }
  }

  async function handleDuplicate(sourceId) {
    if (!dupName.trim()) return
    setBusy(true)
    try {
      await cloneWorkout(sourceId, { name: dupName.trim() })
      await refreshWorkouts()
      setDupId(null)
      setDupName('')
    } finally { setBusy(false) }
  }

  async function handleRename(workoutId) {
    if (!renameName.trim()) return
    setBusy(true)
    try {
      await renameWorkout(workoutId, { name: renameName.trim(), description: renameDesc.trim() })
      setRenameId(null)
    } finally { setBusy(false) }
  }

  function startRename(w) {
    setRenameId(w.workoutId)
    setRenameName(w.name)
    setRenameDesc(w.description || '')
    setConfirmSwitch(null); setConfirmDelete(null); setDupId(null)
  }

  const active = workouts.filter(w => w.workoutId === activeWorkoutId)
  const inactive = workouts.filter(w => w.workoutId !== activeWorkoutId)

  function renderCard(w) {
    const isActive = w.workoutId === activeWorkoutId
    return (
      <div key={w.workoutId} className="mw-workout-card">
        <div className="mw-workout-card-top">
          <div className="mw-workout-card-info">
            <span className="mw-workout-name">{w.name}</span>
            <span className="mw-workout-meta">
              {(w.dayOrder?.length || 0)} day{(w.dayOrder?.length || 0) === 1 ? '' : 's'}
              {w.description ? ` · ${w.description}` : ''}
            </span>
          </div>
          {isActive && <span className="mw-workout-active-badge">Active</span>}
        </div>

        {renameId === w.workoutId ? (
          <div className="mw-rename-form">
            <input className="mw-input" placeholder="Workout name" value={renameName} onChange={e => setRenameName(e.target.value)} autoFocus />
            <input className="mw-input" placeholder="Description (optional)" value={renameDesc} onChange={e => setRenameDesc(e.target.value)} />
            <div className="mw-confirm-inline">
              <button className="mw-confirm-yes" disabled={busy || !renameName.trim()} onClick={() => handleRename(w.workoutId)}>Save</button>
              <button className="mw-confirm-no" disabled={busy} onClick={() => setRenameId(null)}>Cancel</button>
            </div>
          </div>
        ) : (
        <div className="mw-workout-card-actions">
          <button className="mw-sub-btn" onClick={() => startRename(w)}>Rename</button>
          {!isActive && (
            confirmSwitch === w.workoutId ? (
              <div className="mw-confirm-inline">
                <span>Set “{w.name}” active?</span>
                <button className="mw-confirm-yes" disabled={busy} onClick={() => handleSwitch(w.workoutId)}>Set active</button>
                <button className="mw-confirm-no" disabled={busy} onClick={() => setConfirmSwitch(null)}>Cancel</button>
              </div>
            ) : (
              <button className="mw-sub-btn" onClick={() => { setConfirmSwitch(w.workoutId); setConfirmDelete(null); setDupId(null) }}>Set active</button>
            )
          )}

          {dupId === w.workoutId ? (
            <div className="mw-rename-form">
              <input
                className="mw-input"
                placeholder="New workout name"
                value={dupName}
                onChange={e => setDupName(e.target.value)}
                autoFocus
              />
              <div className="mw-confirm-inline">
                <button className="mw-confirm-yes" disabled={busy || !dupName.trim()} onClick={() => handleDuplicate(w.workoutId)}>Create</button>
                <button className="mw-confirm-no" disabled={busy} onClick={() => { setDupId(null); setDupName('') }}>Cancel</button>
              </div>
            </div>
          ) : (
            <button className="mw-sub-btn" onClick={() => { setDupId(w.workoutId); setDupName(`${w.name} (copy)`); setConfirmSwitch(null); setConfirmDelete(null) }}>Duplicate</button>
          )}

          {!isActive && (
            confirmDelete === w.workoutId ? (
              <div className="mw-confirm-inline">
                <span>Delete “{w.name}”? Past sessions are kept.</span>
                <button className="mw-confirm-yes" disabled={busy} onClick={() => handleDelete(w.workoutId)}>Delete</button>
                <button className="mw-confirm-no" disabled={busy} onClick={() => setConfirmDelete(null)}>Cancel</button>
              </div>
            ) : (
              <button className="mw-workout-delete" onClick={() => { setConfirmDelete(w.workoutId); setConfirmSwitch(null); setDupId(null) }}>Delete</button>
            )
          )}
        </div>
        )}
      </div>
    )
  }

  return (
    <div className="manage-workout">
      <button className="back" onClick={() => navigate('/manage')}>← Back</button>
      <h2>Workouts</h2>

      {active.map(renderCard)}
      {inactive.length > 0 && <h3 className="mw-workouts-subhead">Inactive</h3>}
      {inactive.map(renderCard)}

      <p className="mw-workouts-hint">
        Duplicate a workout to run a modified version. Editing a workout's days and
        creating one from scratch are coming next.
      </p>
    </div>
  )
}
