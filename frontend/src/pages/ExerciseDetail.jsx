import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useProgram } from '../context/ProgramContext'
import { getTags, getExerciseLibrary } from '../lib/dynamodb'
import { resolveHistoryTags, DEFAULT_TAGS } from '../constants/tags'
import { bestSetE1RM, LB_PER_KG } from '../lib/e1rm'
import TagChip from '../components/TagChip'
import WeightChart from '../components/WeightChart'
import '../styles/ManageWorkout.css'
import '../styles/LogWeight.css'

const EXERCISES_531 = ['Barbell Back Squat', 'Flat Barbell Bench Press']

function setsLabel(h) {
  return (h.sets || [])
    .filter(s => s.weight || s.reps)
    .map(s => `${s.weight}${h.weightUnit === 'kg' ? 'kg' : ''}×${s.reps}`)
    .join(', ')
}

export default function ExerciseDetail() {
  const { name } = useParams()
  const exName = decodeURIComponent(name)
  const navigate = useNavigate()
  const { exerciseLibrary, refreshExerciseLibrary } = useProgram()
  const [allTags, setAllTags] = useState([])
  const [visibleCount, setVisibleCount] = useState(10)

  useEffect(() => {
    async function load() {
      const loaded = await getTags()
      setAllTags(loaded || DEFAULT_TAGS)
      // Re-fetch the library so history written on leaving a session (tags, new
      // sets) shows here without an app reload.
      refreshExerciseLibrary(await getExerciseLibrary())
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ex = exerciseLibrary.find(e => e.name === exName)
  const history = ex?.history || []

  const points = useMemo(() => {
    const byDate = {}
    for (const h of history) {
      const value = bestSetE1RM(h)
      if (value == null) continue
      if (!byDate[h.date] || value > byDate[h.date].value) {
        const tags = resolveHistoryTags(h)
        byDate[h.date] = {
          date: h.date,
          value,
          sessionType: h.sessionType,
          label: setsLabel(h),
          tags,
          muted: tags.includes('deload'),
        }
      }
    }
    return Object.values(byDate)
  }, [history])

  if (!ex) {
    return (
      <div className="log-weight">
        <button className="back" onClick={() => navigate('/manage/library')}>← Back</button>
        <p className="empty">Exercise not found.</p>
      </div>
    )
  }

  const is531 = EXERCISES_531.includes(ex.name)
  const hasAnySets = history.some(h => h.sets?.some(s => s.weight || s.reps))

  let chartState
  if (is531) chartState = '531'
  else if (points.length >= 2) chartState = 'chart'
  else if (hasAnySets && points.length === 0) chartState = 'unweighted'
  else chartState = 'nodata'

  const notes = {
    '531': 'Squat and Bench are tracked through your 5/3/1 cycle',
    unweighted: 'Charting is only available for weighted exercises',
    nodata: 'Not enough data to chart yet',
  }

  return (
    <div className="log-weight">
      <button className="back" onClick={() => navigate('/manage/library')}>← Back</button>
      <h2>{ex.displayName || ex.name}</h2>

      {chartState === 'chart' ? (
        <>
          <WeightChart
            points={points}
            lineColor="#16a34a"
            mode="connect"
            renderCaption={p => (
              <>
                <span className="chart-caption-main">e1RM {p.value} lb · {Math.round(p.value / LB_PER_KG)} kg</span>
                <span className="chart-caption-sub">{p.date} · {p.sessionType}{p.tags?.length ? ` · ${p.tags.join(', ')}` : ''} · {p.label}</span>
              </>
            )}
          />
          <p className="e1rm-note">
            <strong>Estimated 1-rep max (e1RM):</strong> Projected from the best set.
            Enables rough comparison across rep schemes (e.g., 135 lb × 8 ≈ 145 lb × 5).
            <br />
            Formula: e1RM = weight × (1 + reps / 30)
          </p>
        </>
      ) : (
        <p className="chart-note">{notes[chartState]}</p>
      )}

      {history.length > 0 && (
        <>
          <div className="mw-exercise-history">
            {history.slice(0, visibleCount).map((h, i) => {
              const tagObjs = resolveHistoryTags(h).map(id => allTags.find(t => t.id === id)).filter(Boolean)
              return (
                <div key={`${h.date}-${h.sessionType}-${h.slotIndex}-${i}`} className="mw-history-entry">
                  <span className="mw-history-date">{h.date}</span>
                  <span className="mw-history-session">{h.sessionType}</span>
                  {tagObjs.map(tag => <TagChip key={tag.id} tag={tag} />)}
                  <span className="mw-history-sets">{setsLabel(h)}</span>
                </div>
              )
            })}
          </div>
          {history.length > visibleCount && (
            <button className="mw-history-more" onClick={() => setVisibleCount(c => c + 10)}>
              Show more ({history.length - visibleCount} remaining)
            </button>
          )}
        </>
      )}
    </div>
  )
}
