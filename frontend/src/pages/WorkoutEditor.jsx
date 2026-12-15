import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useProgram } from '../context/ProgramContext'
import { getWorkoutDays, putWorkoutDay, deleteWorkoutDay, setDayOrder } from '../lib/dynamodb'
import { generateDayId, slugify } from '../lib/workouts'
import { getDisplayName } from '../constants/exercises'
import '../styles/ManageWorkout.css'

const MUSCLE_GROUPS = ['quads', 'hamstrings', 'glutes', 'calves', 'chest', 'back', 'shoulders', 'biceps', 'triceps', 'core']

export default function WorkoutEditor() {
  const { workoutId } = useParams()
  const navigate = useNavigate()
  const { workouts, activeWorkoutId, exerciseLibrary, refreshWorkouts, reloadProgram } = useProgram()
  const meta = workouts.find(w => w.workoutId === workoutId)

  const [days, setDays] = useState(null)
  const [busy, setBusy] = useState(false)
  const [addingDay, setAddingDay] = useState(false)
  const [newDay, setNewDay] = useState({ name: '', day: '', focus: '' })
  const [editDayId, setEditDayId] = useState(null)
  const [editDay, setEditDay] = useState({ name: '', day: '', focus: '' })
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [addExFor, setAddExFor] = useState(null) // dayId with the exercise picker open
  const [exFilter, setExFilter] = useState('')
  const [exFamily, setExFamily] = useState('')
  const [editEx, setEditEx] = useState(null) // { dayId, idx }
  const [editExVals, setEditExVals] = useState({ sets: '', repMin: '', repMax: '', rir: '', rest: '' })

  async function reload() {
    setDays(await getWorkoutDays(workoutId))
  }

  useEffect(() => { reload() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [workoutId])

  // Persist a change, re-read days, and keep the registry + active program in sync.
  async function afterChange(newOrder) {
    if (newOrder) await setDayOrder(workoutId, newOrder)
    await refreshWorkouts()
    if (workoutId === activeWorkoutId) await reloadProgram()
    await reload()
  }

  async function handleAddDay() {
    if (!newDay.name.trim() || busy) return
    setBusy(true)
    try {
      const dayId = generateDayId(newDay.name)
      await putWorkoutDay(workoutId, dayId, {
        name: newDay.name.trim(),
        day: newDay.day.trim(),
        focus: newDay.focus.trim(),
        exercises: [],
      })
      await afterChange([...days.map(d => d.dayId), dayId])
      setNewDay({ name: '', day: '', focus: '' })
      setAddingDay(false)
    } finally { setBusy(false) }
  }

  async function handleSaveDay(day) {
    if (!editDay.name.trim() || busy) return
    setBusy(true)
    try {
      await putWorkoutDay(workoutId, day.dayId, {
        ...day,
        name: editDay.name.trim(),
        day: editDay.day.trim(),
        focus: editDay.focus.trim(),
      })
      await afterChange()
      setEditDayId(null)
    } finally { setBusy(false) }
  }

  async function handleRemoveDay(dayId) {
    setBusy(true)
    try {
      await deleteWorkoutDay(workoutId, dayId)
      await afterChange(days.map(d => d.dayId).filter(id => id !== dayId))
      setConfirmRemove(null)
    } finally { setBusy(false) }
  }

  async function moveDay(index, dir) {
    const order = days.map(d => d.dayId)
    const target = index + dir
    if (target < 0 || target >= order.length || busy) return
    ;[order[index], order[target]] = [order[target], order[index]]
    setBusy(true)
    try { await afterChange(order) } finally { setBusy(false) }
  }

  function startEditDay(day) {
    setEditDayId(day.dayId)
    setEditDay({ name: day.name || '', day: day.day || '', focus: day.focus || '' })
    setAddingDay(false); setConfirmRemove(null)
  }

  // --- Exercises within a day ---

  function filteredLib() {
    return exerciseLibrary
      .filter(ex => !exFilter || ex.muscleGroups?.includes(exFilter))
      .filter(ex => !exFamily || ex.family === exFamily)
      .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name))
  }

  function availFamilies() {
    const f = new Set(exerciseLibrary
      .filter(ex => !exFilter || ex.muscleGroups?.includes(exFilter))
      .map(ex => ex.family).filter(Boolean))
    return [...f].sort()
  }

  function exMeta(ex) {
    const r = ex.repRange || []
    const reps = r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`
    return `${ex.sets} × ${reps}${ex.perSide ? '/side' : ''}${ex.rir != null ? ` · RIR ${ex.rir}` : ''}${ex.rest ? ` · ${ex.rest}` : ''}`
  }

  async function persistExercises(day, exercises) {
    setBusy(true)
    try {
      await putWorkoutDay(workoutId, day.dayId, { ...day, exercises })
      await afterChange()
    } finally { setBusy(false) }
  }

  async function handleAddExercise(day, libEx) {
    const ex = {
      slotId: `${slugify(libEx.name)}-${Date.now()}`,
      name: libEx.name,
      sets: libEx.defaultSets || 3,
      repRange: libEx.defaultRepRange || [8, 12],
      rir: 2,
      rest: '90 sec',
      subs: [],
    }
    await persistExercises(day, [...(day.exercises || []), ex])
    setAddExFor(null); setExFilter(''); setExFamily('')
  }

  async function handleRemoveExercise(day, idx) {
    await persistExercises(day, (day.exercises || []).filter((_, i) => i !== idx))
  }

  async function moveExercise(day, idx, dir) {
    const list = [...(day.exercises || [])]
    const t = idx + dir
    if (t < 0 || t >= list.length) return
    ;[list[idx], list[t]] = [list[t], list[idx]]
    await persistExercises(day, list)
  }

  function startEditExercise(day, idx) {
    const ex = day.exercises[idx]
    setEditEx({ dayId: day.dayId, idx })
    setEditExVals({
      sets: String(ex.sets ?? ''),
      repMin: String(ex.repRange?.[0] ?? ''),
      repMax: String(ex.repRange?.[1] ?? ''),
      rir: String(ex.rir ?? ''),
      rest: ex.rest || '',
    })
  }

  async function handleSaveExercise(day, idx) {
    const v = editExVals
    const updated = (day.exercises || []).map((e, i) => i !== idx ? e : {
      ...e,
      sets: Number(v.sets) || e.sets,
      repRange: [Number(v.repMin) || e.repRange?.[0] || 8, Number(v.repMax) || e.repRange?.[1] || 12],
      rir: v.rir === '' ? e.rir : Number(v.rir),
      rest: v.rest.trim(),
    })
    await persistExercises(day, updated)
    setEditEx(null)
  }

  if (!days) return <div className="manage-workout"><p>Loading...</p></div>

  return (
    <div className="manage-workout">
      <button className="back" onClick={() => navigate('/manage/workouts')}>← Back</button>
      <h2>{meta?.name || workoutId}</h2>
      {meta?.description && <p className="mw-workout-meta">{meta.description}</p>}

      {days.map((day, i) => (
        <div key={day.dayId} className="mw-session">
          {editDayId === day.dayId ? (
            <div className="mw-rename-form">
              <input className="mw-input" placeholder="Day name (e.g. Upper B)" value={editDay.name} onChange={e => setEditDay({ ...editDay, name: e.target.value })} autoFocus />
              <input className="mw-input" placeholder="Day label (optional, e.g. Friday)" value={editDay.day} onChange={e => setEditDay({ ...editDay, day: e.target.value })} />
              <input className="mw-input" placeholder="Subtitle (optional)" value={editDay.focus} onChange={e => setEditDay({ ...editDay, focus: e.target.value })} />
              <div className="mw-confirm-inline">
                <button className="mw-confirm-yes" disabled={busy || !editDay.name.trim()} onClick={() => handleSaveDay(day)}>Save</button>
                <button className="mw-confirm-no" disabled={busy} onClick={() => setEditDayId(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <>
              <h3>
                <span className="mw-day-reorder">
                  <button className="mw-reorder-btn" disabled={i === 0 || busy} onClick={() => moveDay(i, -1)} aria-label="Move day up">▲</button>
                  <button className="mw-reorder-btn" disabled={i === days.length - 1 || busy} onClick={() => moveDay(i, 1)} aria-label="Move day down">▼</button>
                </span>
                {day.name} <span className="mw-day">{[day.day, day.focus].filter(Boolean).join(' · ')}</span>
              </h3>
              <div className="mw-editor-exercises">
                {(day.exercises || []).length === 0 && <span className="mw-no-subs">No exercises yet</span>}
                {(day.exercises || []).map((ex, xi) => (
                  editEx && editEx.dayId === day.dayId && editEx.idx === xi ? (
                    <div key={ex.slotId || xi} className="mw-rename-form">
                      <div className="mw-ex-name-label">{getDisplayName(ex.name, exerciseLibrary)}</div>
                      <div className="mw-ex-fields">
                        <label>Sets<input type="number" inputMode="numeric" value={editExVals.sets} onChange={e => setEditExVals({ ...editExVals, sets: e.target.value })} /></label>
                        <label>Reps<span className="mw-ex-reprange"><input type="number" inputMode="numeric" value={editExVals.repMin} onChange={e => setEditExVals({ ...editExVals, repMin: e.target.value })} />–<input type="number" inputMode="numeric" value={editExVals.repMax} onChange={e => setEditExVals({ ...editExVals, repMax: e.target.value })} /></span></label>
                        <label>RIR<input type="number" inputMode="numeric" value={editExVals.rir} onChange={e => setEditExVals({ ...editExVals, rir: e.target.value })} /></label>
                        <label>Rest<input value={editExVals.rest} onChange={e => setEditExVals({ ...editExVals, rest: e.target.value })} /></label>
                      </div>
                      <div className="mw-confirm-inline">
                        <button className="mw-confirm-yes" disabled={busy} onClick={() => handleSaveExercise(day, xi)}>Save</button>
                        <button className="mw-confirm-no" disabled={busy} onClick={() => setEditEx(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div key={ex.slotId || xi} className="mw-editor-ex-row">
                      <span className="mw-day-reorder">
                        <button className="mw-reorder-btn" disabled={xi === 0 || busy} onClick={() => moveExercise(day, xi, -1)} aria-label="Move exercise up">▲</button>
                        <button className="mw-reorder-btn" disabled={xi === (day.exercises.length - 1) || busy} onClick={() => moveExercise(day, xi, 1)} aria-label="Move exercise down">▼</button>
                      </span>
                      <div className="mw-editor-ex-info">
                        <span className="mw-editor-ex-title">{getDisplayName(ex.name, exerciseLibrary)}</span>
                        <span className="mw-editor-ex-meta">{exMeta(ex)}</span>
                      </div>
                      <button className="mw-sub-btn" disabled={busy} onClick={() => startEditExercise(day, xi)}>Edit</button>
                      <button className="mw-ex-remove" disabled={busy} onClick={() => handleRemoveExercise(day, xi)} aria-label="Remove exercise">✕</button>
                    </div>
                  )
                ))}

                {addExFor === day.dayId ? (
                  <div className="mw-sub-picker">
                    <div className="mw-filter-row">
                      <select value={exFilter} onChange={e => { setExFilter(e.target.value); setExFamily('') }} className="mw-filter">
                        <option value="">All muscle groups</option>
                        {MUSCLE_GROUPS.map(mg => <option key={mg} value={mg}>{mg}</option>)}
                      </select>
                      <select value={exFamily} onChange={e => setExFamily(e.target.value)} className="mw-filter">
                        <option value="">All families</option>
                        {availFamilies().map(f => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </div>
                    <div className="mw-sub-picker-list">
                      {filteredLib().map(libEx => (
                        <button key={libEx.name} className="mw-sub-picker-item" disabled={busy} onClick={() => handleAddExercise(day, libEx)}>
                          {libEx.displayName || libEx.name}
                          <span className="mw-sub-picker-meta">{libEx.muscleGroups?.join(', ')}{libEx.family ? ` · ${libEx.family}` : ''}</span>
                        </button>
                      ))}
                    </div>
                    <button className="mw-confirm-no" onClick={() => { setAddExFor(null); setExFilter(''); setExFamily('') }}>Close</button>
                  </div>
                ) : (
                  <button className="mw-add-sub-btn" onClick={() => { setAddExFor(day.dayId); setExFilter(''); setExFamily(''); setEditEx(null) }}>+ Add Exercise</button>
                )}
              </div>
              <div className="mw-workout-card-actions">
                <button className="mw-sub-btn" onClick={() => startEditDay(day)}>Edit day</button>
                {confirmRemove === day.dayId ? (
                  <div className="mw-confirm-inline">
                    <span>Remove “{day.name}”?</span>
                    <button className="mw-confirm-yes" disabled={busy} onClick={() => handleRemoveDay(day.dayId)}>Remove</button>
                    <button className="mw-confirm-no" disabled={busy} onClick={() => setConfirmRemove(null)}>Cancel</button>
                  </div>
                ) : (
                  <button className="mw-workout-delete" onClick={() => { setConfirmRemove(day.dayId); setEditDayId(null) }}>Remove day</button>
                )}
              </div>
            </>
          )}
        </div>
      ))}

      {addingDay ? (
        <div className="mw-rename-form">
          <input className="mw-input" placeholder="Day name (e.g. Upper B)" value={newDay.name} onChange={e => setNewDay({ ...newDay, name: e.target.value })} autoFocus />
          <input className="mw-input" placeholder="Day label (optional, e.g. Friday)" value={newDay.day} onChange={e => setNewDay({ ...newDay, day: e.target.value })} />
          <input className="mw-input" placeholder="Subtitle (optional)" value={newDay.focus} onChange={e => setNewDay({ ...newDay, focus: e.target.value })} />
          <div className="mw-confirm-inline">
            <button className="mw-confirm-yes" disabled={busy || !newDay.name.trim()} onClick={handleAddDay}>Add</button>
            <button className="mw-confirm-no" disabled={busy} onClick={() => { setAddingDay(false); setNewDay({ name: '', day: '', focus: '' }) }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="mw-edit-btn" onClick={() => { setAddingDay(true); setEditDayId(null); setConfirmRemove(null) }}>+ Add Day</button>
      )}

      <p className="mw-workouts-hint">Add, rename, reorder, or remove days; within each day, add exercises from the library and edit their sets, reps, RIR, and rest.</p>
    </div>
  )
}
