import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { deleteBodyweight, getAllBodyweights } from '../lib/dynamodb'
import '../styles/LogWeight.css'

const TIME_LABELS = { morning: 'morning', afternoon: 'afternoon', night: 'night' }

export default function WeightList() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleteMode, setDeleteMode] = useState(false)
  const [visibleCount, setVisibleCount] = useState(25)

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

  async function handleDelete(entryDate) {
    await deleteBodyweight(entryDate)
    setEntries(prev => prev.filter(e => e.date !== entryDate))
  }

  return (
    <div className="log-weight">
      <button className="back" onClick={() => navigate('/weight')}>← Back</button>
      <h2>All Weights</h2>

      {loading && <p>Loading...</p>}

      {!loading && entries.length === 0 && (
        <p className="empty">No entries yet.</p>
      )}

      {!loading && entries.length > 0 && (
        <>
          <div className="weight-list">
            {entries.slice(0, visibleCount).map(entry => (
              <div key={entry.date} className="weight-entry">
                <span>{entry.date}{entry.timeOfDay ? ` · ${TIME_LABELS[entry.timeOfDay]}` : ''}</span>
                <span className="weight-value">{entry.weight} {entry.weightUnit}</span>
                {deleteMode && (
                  <button className="delete-x" onClick={() => handleDelete(entry.date)}>✕</button>
                )}
              </div>
            ))}
          </div>
          {visibleCount < entries.length && (
            <div className="show-more-row">
              <button className="show-more-btn" onClick={() => setVisibleCount(c => c + 25)}>
                Show more
              </button>
              <button className="show-more-btn" onClick={() => setVisibleCount(entries.length)}>
                Show all
              </button>
            </div>
          )}
          <button
            className="delete-mode-btn"
            onClick={() => setDeleteMode(!deleteMode)}
          >
            {deleteMode ? 'Done' : 'Delete entries'}
          </button>
        </>
      )}
    </div>
  )
}
