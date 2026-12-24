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
  const [rearrange, setRearrange] = useState(false)
  const [rearrangeDays, setRearrangeDays] = useState(null) // staged order while rearranging
  const [expandedDays, setExpandedDays] = useState(() => new Set())
  const [addExFor, setAddExFor] = useState(null) // dayId with the exercise picker open
  const [addSubFor, setAddSubFor] = useState(null) // { dayId, idx } with the sub picker open
  const [exFilter, setExFilter] = useState('')
  const [exFamily, setExFamily] = useState('')
  const [editEx, setEditEx] = useState(null) // { dayId, idx }
  const [confirmRemoveEx, setConfirmRemoveEx] = useState(null) // { dayId, idx }
  const [editExVals, setEditExVals] = useState({ sets: '', repMin: '', repMax: '', rir: '', rest: '', perSide: false, optional: false, superset: '' })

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

  // --- Rearrange mode: stages order locally, persists only on "Done" ---

  function enterRearrange() {
    setRearrangeDays(days.map(d => ({ ...d, exercises: [...(d.exercises || [])] })))
    setExpandedDays(new Set())
    setRearrange(true)
  }

  function rmoveDay(index, dir) {
    const t = index + dir
    if (t < 0 || t >= rearrangeDays.length) return
    const next = [...rearrangeDays]
    ;[next[index], next[t]] = [next[t], next[index]]
    setRearrangeDays(next)
  }

  function rmoveExercise(dayIndex, idx, dir) {
    const day = rearrangeDays[dayIndex]
    const t = idx + dir
    if (t < 0 || t >= day.exercises.length) return
    const exs = [...day.exercises]
    ;[exs[idx], exs[t]] = [exs[t], exs[idx]]
    const next = [...rearrangeDays]
    next[dayIndex] = { ...day, exercises: exs }
    setRearrangeDays(next)
  }

  async function saveRearrange() {
    setBusy(true)
    try {
      const origById = new Map(days.map(d => [d.dayId, d]))
      for (const d of rearrangeDays) {
        const orig = origById.get(d.dayId)
        const before = (orig?.exercises || []).map(e => e.slotId || e.name).join('|')
        const after = d.exercises.map(e => e.slotId || e.name).join('|')
        if (before !== after) await putWorkoutDay(workoutId, d.dayId, { ...orig, exercises: d.exercises })
      }
      const newOrder = rearrangeDays.map(d => d.dayId)
      if (newOrder.join('|') !== days.map(d => d.dayId).join('|')) await setDayOrder(workoutId, newOrder)
      await refreshWorkouts()
      if (workoutId === activeWorkoutId) await reloadProgram()
      await reload()
    } finally {
      setBusy(false)
      setRearrange(false)
      setRearrangeDays(null)
    }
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
    const r = ex.repRange
    const reps = Array.isArray(r) ? (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`) : null
    const head = reps != null ? `${ex.sets} × ${reps}${ex.perSide ? '/side' : ''}` : null
    return [head, ex.rir != null ? `RIR ${ex.rir}` : null, ex.rest].filter(Boolean).join(' · ')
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

  function startEditExercise(day, idx) {
    const ex = day.exercises[idx]
    setEditEx({ dayId: day.dayId, idx })
    setEditExVals({
      sets: String(ex.sets ?? ''),
      repMin: String(ex.repRange?.[0] ?? ''),
      repMax: String(ex.repRange?.[1] ?? ''),
      rir: String(ex.rir ?? ''),
      rest: ex.rest || '',
      perSide: !!ex.perSide,
      optional: !!ex.optional,
      superset: ex.superset || '',
    })
    setAddSubFor(null)
  }

  async function handleSaveExercise(day, idx) {
    const v = editExVals
    const updated = (day.exercises || []).map((e, i) => {
      if (i !== idx) return e
      const next = {
        ...e,
        sets: Number(v.sets) || e.sets,
        repRange: [Number(v.repMin) || e.repRange?.[0] || 8, Number(v.repMax) || e.repRange?.[1] || 12],
        rir: v.rir === '' ? e.rir : Number(v.rir),
        rest: v.rest.trim(),
      }
      if (v.perSide) next.perSide = true; else delete next.perSide
      if (v.optional) next.optional = true; else delete next.optional
      if (v.superset.trim()) next.superset = v.superset.trim().toUpperCase(); else delete next.superset
      return next
    })
    await persistExercises(day, updated)
    setEditEx(null)
  }

  const subName = s => (typeof s === 'object' ? s.name : s)

  async function handleAddSub(day, idx, libEx) {
    const updated = (day.exercises || []).map((e, i) => i !== idx ? e : {
      ...e,
      subs: [...(e.subs || []).filter(s => subName(s) !== libEx.name), libEx.name],
    })
    await persistExercises(day, updated)
    setAddSubFor(null); setExFilter(''); setExFamily('')
  }

  async function handleRemoveSub(day, idx, name) {
    const updated = (day.exercises || []).map((e, i) => i !== idx ? e : {
      ...e,
      subs: (e.subs || []).filter(s => subName(s) !== name),
    })
    await persistExercises(day, updated)
  }

  function toggleExpand(dayId) {
    setExpandedDays(prev => {
      const next = new Set(prev)
      next.has(dayId) ? next.delete(dayId) : next.add(dayId)
      return next
    })
  }

  if (!days) return <div className="manage-workout"><p>Loading...</p></div>

  return (
    <div className="manage-workout">
      <button className="back" onClick={() => navigate('/manage/workouts')}>← Back</button>
      <div className="mw-page-header">
        <h2>{meta?.name || workoutId}</h2>
        {meta?.description && <p className="mw-workout-meta">{meta.description}</p>}
      </div>

      {rearrange ? (
        <div className="mw-rearrange">
          <button className="mw-rearrange-done" disabled={busy} onClick={saveRearrange}>Done rearranging</button>
          <p className="mw-rearrange-note">Order saves only when you tap Done.</p>
          <p className="mw-rearrange-hint">Dark arrows move days. Tap a day to expand it and reorder its exercises (lighter arrows).</p>
          {rearrangeDays.map((day, i) => {
            const expanded = expandedDays.has(day.dayId)
            return (
              <div key={day.dayId} className="mw-rearrange-group">
                <div className="mw-rearrange-row mw-rearrange-day-row">
                  <button className="mw-rearrange-name-btn" onClick={() => toggleExpand(day.dayId)}>
                    <span className="mw-rearrange-chevron">{expanded ? '▾' : '▸'}</span>
                    {day.name}
                  </button>
                  <span className="mw-day-reorder">
                    <button className="mw-reorder-btn mw-reorder-day" disabled={i === 0} onClick={() => rmoveDay(i, -1)} aria-label="Move day up">▲</button>
                    <button className="mw-reorder-btn mw-reorder-day" disabled={i === rearrangeDays.length - 1} onClick={() => rmoveDay(i, 1)} aria-label="Move day down">▼</button>
                  </span>
                </div>
                {expanded && (day.exercises || []).length === 0 && (
                  <div className="mw-rearrange-row mw-rearrange-ex-row"><span className="mw-no-subs">No exercises</span></div>
                )}
                {expanded && (day.exercises || []).map((ex, xi) => (
                  <div key={ex.slotId || xi} className="mw-rearrange-row mw-rearrange-ex-row">
                    <span className="mw-rearrange-name">{getDisplayName(ex.name, exerciseLibrary)}</span>
                    <span className="mw-day-reorder">
                      <button className="mw-reorder-btn mw-reorder-ex" disabled={xi === 0} onClick={() => rmoveExercise(i, xi, -1)} aria-label="Move exercise up">▲</button>
                      <button className="mw-reorder-btn mw-reorder-ex" disabled={xi === (day.exercises.length - 1)} onClick={() => rmoveExercise(i, xi, 1)} aria-label="Move exercise down">▼</button>
                    </span>
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      ) : (
        <>
      {days.length > 0 && <button className="mw-rearrange-btn" onClick={enterRearrange}>⇅ Rearrange</button>}

      {days.map((day) => (
        <div key={day.dayId} className="mw-day-card">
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
              <div className="mw-day-header-row">
                <h3 className="mw-day-title">{day.name}</h3>
                {confirmRemove !== day.dayId && (
                  <div className="mw-day-header-actions">
                    <button className="mw-sub-btn" onClick={() => startEditDay(day)}>Edit Name</button>
                    <button className="mw-workout-delete" onClick={() => { setConfirmRemove(day.dayId); setEditDayId(null) }}>Remove</button>
                  </div>
                )}
              </div>
              {[day.day, day.focus].filter(Boolean).length > 0 && (
                <p className="mw-day-subtitle">{[day.day, day.focus].filter(Boolean).join(' · ')}</p>
              )}
              {confirmRemove === day.dayId && (
                <div className="mw-confirm-inline mw-day-remove-confirm">
                  <span>Remove “{day.name}” and its exercises?</span>
                  <button className="mw-confirm-yes" disabled={busy} onClick={() => handleRemoveDay(day.dayId)}>Remove</button>
                  <button className="mw-confirm-no" disabled={busy} onClick={() => setConfirmRemove(null)}>Cancel</button>
                </div>
              )}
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
                      <div className="mw-ex-flags">
                        <label className="mw-ex-check"><input type="checkbox" checked={editExVals.perSide} onChange={e => setEditExVals({ ...editExVals, perSide: e.target.checked })} /> Per side</label>
                        <label className="mw-ex-check"><input type="checkbox" checked={editExVals.optional} onChange={e => setEditExVals({ ...editExVals, optional: e.target.checked })} /> Optional</label>
                        <label className="mw-ex-superset-label">Superset<input className="mw-ex-superset" maxLength={1} value={editExVals.superset} onChange={e => setEditExVals({ ...editExVals, superset: e.target.value })} /></label>
                      </div>
                      <div className="mw-confirm-inline">
                        <button className="mw-confirm-yes" disabled={busy} onClick={() => handleSaveExercise(day, xi)}>Save</button>
                        <button className="mw-confirm-no" disabled={busy} onClick={() => setEditEx(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div key={ex.slotId || xi} className="mw-exercise">
                      <div className="mw-ex-top">
                        <div className="mw-exercise-name">
                          {getDisplayName(ex.name, exerciseLibrary)}
                          {ex.superset && <span className={`mw-superset-badge superset-${ex.superset.toLowerCase()}`}>SS {ex.superset}</span>}
                          {ex.optional && <span className="mw-optional-badge">optional</span>}
                        </div>
                        <div className="mw-ex-actions">
                          <button className="mw-ex-edit-btn" disabled={busy} onClick={() => startEditExercise(day, xi)}>Edit</button>
                          <button className="mw-ex-remove" disabled={busy} onClick={() => setConfirmRemoveEx({ dayId: day.dayId, idx: xi })} aria-label="Remove exercise">✕</button>
                        </div>
                      </div>
                      {confirmRemoveEx && confirmRemoveEx.dayId === day.dayId && confirmRemoveEx.idx === xi && (
                        <div className="mw-confirm-inline mw-ex-remove-confirm">
                          <span>Remove this exercise?</span>
                          <button className="mw-confirm-yes" disabled={busy} onClick={async () => { await handleRemoveExercise(day, xi); setConfirmRemoveEx(null) }}>Remove</button>
                          <button className="mw-confirm-no" disabled={busy} onClick={() => setConfirmRemoveEx(null)}>Cancel</button>
                        </div>
                      )}
                      <div className="mw-editor-ex-meta">
                        {ex.is531 ? <span className="mw-badge-531">5/3/1</span> : exMeta(ex)}
                      </div>
                      {!ex.is531 && (
                        <div className="mw-subs">
                          <div className="mw-subs-label">Subs</div>
                          <div className="mw-subs-list">
                            {(ex.subs || []).length === 0 && <span className="mw-no-subs">None</span>}
                            {(ex.subs || []).map(s => {
                              const n = subName(s)
                              return (
                                <span key={n} className="mw-sub-chip">
                                  <span>{getDisplayName(n, exerciseLibrary)}</span>
                                  <button className="mw-sub-remove" disabled={busy} onClick={() => handleRemoveSub(day, xi, n)}>✕</button>
                                </span>
                              )
                            })}
                          </div>
                          {addSubFor && addSubFor.dayId === day.dayId && addSubFor.idx === xi ? (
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
                                {filteredLib().filter(l => l.name !== ex.name).map(libEx => (
                                  <button key={libEx.name} className="mw-sub-picker-item" disabled={busy} onClick={() => handleAddSub(day, xi, libEx)}>
                                    {libEx.displayName || libEx.name}
                                    <span className="mw-sub-picker-meta">{libEx.muscleGroups?.join(', ')}{libEx.family ? ` · ${libEx.family}` : ''}</span>
                                  </button>
                                ))}
                              </div>
                              <button className="mw-confirm-no" onClick={() => { setAddSubFor(null); setExFilter(''); setExFamily('') }}>Close</button>
                            </div>
                          ) : (
                            <button className="mw-add-sub-btn" onClick={() => { setAddSubFor({ dayId: day.dayId, idx: xi }); setAddExFor(null); setEditEx(null); setExFilter(''); setExFamily('') }}>+ Sub</button>
                          )}
                        </div>
                      )}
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
                  <button className="mw-add-sub-btn" onClick={() => { setAddExFor(day.dayId); setAddSubFor(null); setExFilter(''); setExFamily(''); setEditEx(null) }}>+ Add Exercise</button>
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

          <p className="mw-workouts-hint">Add, rename, or remove days; within each day, add exercises from the library and edit them. Use <strong>Rearrange</strong> to reorder days and exercises.</p>
        </>
      )}
    </div>
  )
}
