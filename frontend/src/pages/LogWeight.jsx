import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { getToday } from '../lib/date'
import { putBodyweight, getAllBodyweights } from '../lib/dynamodb'
import WeightChart from '../components/WeightChart'
import '../styles/LogWeight.css'

function getTimeOfDay() {
  const hour = new Date().getHours()
  if (hour >= 4 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 18) return 'afternoon'
  return 'night'
}

const TIME_LABELS = { morning: 'morning', afternoon: 'afternoon', night: 'night' }

export default function LogWeight() {
  const navigate = useNavigate()
  const [date, setDate] = useState(getToday())
  const [weight, setWeight] = useState('')
  const [unit, setUnit] = useState('lbs')
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const data = await getAllBodyweights()
        setEntries(data)
      } catch (e) {
        console.error('Failed to load bodyweights:', e)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  async function handleLog() {
    if (!weight || !date) return
    const timeOfDay = getTimeOfDay()
    await putBodyweight(date, Number(weight), unit, timeOfDay)
    setEntries(prev => {
      const filtered = prev.filter(e => e.date !== date)
      return [{ date, weight: Number(weight), weightUnit: unit, timeOfDay }, ...filtered]
        .sort((a, b) => b.date.localeCompare(a.date))
    })
    setWeight('')
  }

  return (
    <div className="log-weight">
      <button className="back" onClick={() => navigate('/')}>← Back</button>
      <h2>Log Weight</h2>

      <div className="weight-input-area">
        <div className="weight-input-row">
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="date-input"
          />
          <input
            type="number"
            inputMode="decimal"
            placeholder="Weight"
            value={weight}
            onChange={e => setWeight(e.target.value)}
            className="weight-input"
          />
          <select value={unit} onChange={e => setUnit(e.target.value)} className="unit-select">
            <option value="lbs">lb</option>
            <option value="kg">kg</option>
          </select>
        </div>
        <button className="log-btn" onClick={handleLog} disabled={!weight || !date}>
          Log
        </button>
      </div>

      {loading && <p>Loading...</p>}

      {!loading && entries.length === 0 && (
        <p className="empty">No entries yet.</p>
      )}

      {!loading && entries.length > 0 && (
        <>
          <WeightChart
            points={entries.map(e => ({ date: e.date, value: e.weight, weightUnit: e.weightUnit, timeOfDay: e.timeOfDay }))}
            lineColor="#3b82f6"
            mode="trend"
            renderCaption={p => (
              <>
                <span className="chart-caption-main">{p.value} {p.weightUnit}</span>
                <span className="chart-caption-sub">{p.date}{p.timeOfDay ? ` · ${TIME_LABELS[p.timeOfDay]}` : ''}</span>
              </>
            )}
          />
          <div className="weight-list recent-list">
            {entries.slice(0, 3).map(entry => (
              <div key={entry.date} className="weight-entry">
                <span>{entry.date}{entry.timeOfDay ? ` · ${TIME_LABELS[entry.timeOfDay]}` : ''}</span>
                <span className="weight-value">{entry.weight} {entry.weightUnit}</span>
              </div>
            ))}
          </div>
          <button className="see-all-btn" onClick={() => navigate('/weight/all')}>
            See all →
          </button>
        </>
      )}
    </div>
  )
}
