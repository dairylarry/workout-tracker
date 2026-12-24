import { useState } from 'react'
import { getToday } from '../lib/date'

const RANGES = [
  { key: '4W', label: '4W', days: 28 },
  { key: '3M', label: '3M', days: 91 },
  { key: '1Y', label: '1Y', days: 365 },
  { key: 'All', label: 'All', days: null },
]

const TIME_LABELS = { morning: 'morning', afternoon: 'afternoon', night: 'night' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const W = 340
const H = 200
const PAD = { left: 34, right: 12, top: 12, bottom: 22 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom

function dayNum(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}

function formatDay(n) {
  const d = new Date(n * 86400000)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
}

function trailingAverages(points) {
  return points.map(p => {
    const window = points.filter(q => q.x <= p.x && q.x > p.x - 7)
    const avg = window.reduce((s, q) => s + q.weight, 0) / window.length
    return { x: p.x, avg }
  })
}

export default function WeightChart({ entries }) {
  const [range, setRange] = useState('4W')
  const [selected, setSelected] = useState(null)

  const todayNum = dayNum(getToday())
  const rangeDays = RANGES.find(r => r.key === range).days

  const allPoints = entries
    .map(e => ({ ...e, x: dayNum(e.date), weight: e.weight }))
    .sort((a, b) => a.x - b.x)

  const maxX = allPoints.length ? Math.max(todayNum, allPoints[allPoints.length - 1].x) : todayNum
  const minX = rangeDays == null
    ? (allPoints.length ? allPoints[0].x : maxX - 7)
    : maxX - rangeDays

  const visible = allPoints.filter(p => p.x >= minX && p.x <= maxX)

  if (visible.length === 0) {
    return (
      <div className="weight-chart">
        <RangeTabs range={range} setRange={r => { setRange(r); setSelected(null) }} />
        <p className="chart-empty">No entries in this range.</p>
      </div>
    )
  }

  const weights = visible.map(p => p.weight)
  let minW = Math.min(...weights)
  let maxW = Math.max(...weights)
  const span = maxW - minW
  const padW = span < 1 ? 2 : span * 0.15
  minW -= padW
  maxW += padW

  const domX = maxX - minX || 1
  const domY = maxW - minW || 1
  const sx = x => PAD.left + ((x - minX) / domX) * PLOT_W
  const sy = w => PAD.top + (1 - (w - minW) / domY) * PLOT_H

  const trend = entries.length >= 7
    ? trailingAverages(allPoints).filter(p => p.x >= minX && p.x <= maxX)
    : []
  const trendPath = trend.length >= 2
    ? trend.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)} ${sy(p.avg).toFixed(1)}`).join(' ')
    : ''

  return (
    <div className="weight-chart">
      <svg viewBox={`0 0 ${W} ${H}`} className="weight-chart-svg" role="img">
        <rect x="0" y="0" width={W} height={H} fill="transparent" onClick={() => setSelected(null)} />

        <text x={PAD.left - 4} y={sy(maxW - padW) + 3} className="axis-label" textAnchor="end">{Math.round(maxW - padW)}</text>
        <text x={PAD.left - 4} y={sy(minW + padW) + 3} className="axis-label" textAnchor="end">{Math.round(minW + padW)}</text>

        <text x={PAD.left} y={H - 6} className="axis-label" textAnchor="start">{formatDay(minX)}</text>
        <text x={W - PAD.right} y={H - 6} className="axis-label" textAnchor="end">{formatDay(maxX)}</text>

        {trendPath && <path d={trendPath} className="trend-line" fill="none" />}

        {visible.map(p => {
          const isToday = p.x === todayNum
          return (
            <circle
              key={p.date}
              cx={sx(p.x)}
              cy={sy(p.weight)}
              r={isToday ? 3.5 : 2.5}
              className={isToday ? 'dot dot-today' : 'dot'}
              onClick={() => setSelected(p)}
            />
          )
        })}

        {selected && (
          <circle cx={sx(selected.x)} cy={sy(selected.weight)} r="5" className="dot-selected" fill="none" />
        )}
      </svg>

      <div className="chart-caption">
        {selected
          ? `${selected.date}${selected.timeOfDay ? ` · ${TIME_LABELS[selected.timeOfDay]}` : ''} · ${selected.weight} ${selected.weightUnit}`
          : '\u00A0'}
      </div>

      <RangeTabs range={range} setRange={r => { setRange(r); setSelected(null) }} />
    </div>
  )
}

function RangeTabs({ range, setRange }) {
  return (
    <div className="range-tabs">
      {RANGES.map(r => (
        <button
          key={r.key}
          className={range === r.key ? 'range-tab active' : 'range-tab'}
          onClick={() => setRange(r.key)}
        >
          {r.label}
        </button>
      ))}
    </div>
  )
}
