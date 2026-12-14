import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { getToday } from '../lib/date'
import { getSession } from '../lib/dynamodb'
import { useProgram } from '../context/ProgramContext'
import '../styles/StartSession.css'

export default function StartSession() {
  const navigate = useNavigate()
  const today = getToday()
  const { program } = useProgram()
  const [inProgress, setInProgress] = useState({})

  const days = program
    ? program.dayOrder.map(id => ({ id, ...program.sessionTypes[id] })).filter(d => d.name)
    : []

  useEffect(() => {
    if (!program) return
    async function checkToday() {
      const results = await Promise.all(
        days.map(async d => {
          const session = await getSession(d.id, today)
          return [d.id, !!session]
        })
      )
      setInProgress(Object.fromEntries(results))
    }
    checkToday()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, program])

  function handleSelect(sessionId) {
    navigate(`/session/${sessionId}/${today}`)
  }

  return (
    <div className="start-session">
      <button className="back" onClick={() => navigate('/')}>← Back</button>
      <h2>Start / Resume Session</h2>
      <div className="session-list">
        {days.map(d => (
          <button key={d.id} className="session-card" onClick={() => handleSelect(d.id)}>
            <div className="session-card-top">
              <span className="session-label">{d.name}</span>
              {inProgress[d.id] && <span className="in-progress-badge">In progress</span>}
            </div>
            <span className="session-meta">{[d.day, d.focus].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
