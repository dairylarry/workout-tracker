import { useState, useRef } from 'react'
import { getToday } from '../lib/date'

const RANGES = [
  { key: '4W', label: '4W', days: 28, smooth: 7 },
  { key: '3M', label: '3M', days: 91, smooth: 14 },
  { key: '1Y', label: '1Y', days: 365, smooth: 28 },
  { key: 'All', label: 'All', days: null, smooth: 28 },
]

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

function formatDay(n, showYear) {
  const d = new Date(n * 86400000)
  const base = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
  return showYear ? `${base} '${String(d.getUTCFullYear()).slice(-2)}` : base
}

function trailingAverages(points, windowDays) {
  return points.map(p => {
    const window = points.filter(q => q.x <= p.x && q.x > p.x - windowDays)
    const avg = window.reduce((s, q) => s + q.v, 0) / window.length
    return { x: p.x, avg }
  })
}

function straightPath(pts) {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
}

// Catmull-Rom spline through the points, as cubic beziers, for a smooth curve.
function smoothPath(pts) {
  if (pts.length < 2) return ''
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || p2
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

export default function WeightChart({ points, lineColor = '#3b82f6', mode = 'trend', renderCaption }) {
  const [range, setRange] = useState('4W')
  const [selected, setSelected] = useState(null)
  const svgRef = useRef(null)

  const todayNum = dayNum(getToday())
  const rangeDef = RANGES.find(r => r.key === range)
  const rangeDays = rangeDef.days

  const allPoints = points
    .map(p => ({ ...p, x: dayNum(p.date), v: p.value }))
    .sort((a, b) => a.x - b.x)

  const maxX = allPoints.length ? Math.max(todayNum, allPoints[allPoints.length - 1].x) : todayNum
  const windowStart = rangeDays == null ? -Infinity : maxX - rangeDays
  const visible = allPoints.filter(p => p.x >= windowStart && p.x <= maxX)

  // Fit the x-axis to the data actually present in the window, so points
  // span the full width instead of bunching against the right edge.
  const minX = visible.length ? visible[0].x : maxX - 7

  if (visible.length === 0) {
    return (
      <div className="weight-chart">
        <p className="chart-empty">No entries in this range.</p>
        <div className="chart-caption">{'\u00A0'}</div>
        <RangeTabs range={range} setRange={r => { setRange(r); setSelected(null) }} />
      </div>
    )
  }

  const values = visible.map(p => p.v)
  let minW = Math.min(...values)
  let maxW = Math.max(...values)
  const span = maxW - minW
  const padW = span < 1 ? 2 : span * 0.15
  minW -= padW
  maxW += padW

  const domX = maxX - minX || 1
  const domY = maxW - minW || 1
  const sx = x => PAD.left + ((x - minX) / domX) * PLOT_W
  const sy = w => PAD.top + (1 - (w - minW) / domY) * PLOT_H

  const crossesYears = new Date(minX * 86400000).getUTCFullYear() !== new Date(maxX * 86400000).getUTCFullYear()

  let linePath = ''
  if (mode === 'trend') {
    const trend = allPoints.length >= 7
      ? trailingAverages(allPoints, rangeDef.smooth).filter(p => p.x >= minX && p.x <= maxX)
      : []
    if (trend.length >= 2) linePath = smoothPath(trend.map(p => ({ x: sx(p.x), y: sy(p.avg) })))
  } else {
    // Connect only non-muted points (e.g. deloads) so off-trend sessions don't
    // skew the line, though their dots are still plotted (faded).
    const lined = visible.filter(p => !p.muted)
    if (lined.length >= 2) linePath = straightPath(lined.map(p => ({ x: sx(p.x), y: sy(p.v) })))
  }

  // Select the dot nearest the tap's x position, so each point has a full
  // vertical column as its hit area (no overlapping hit circles to mis-fire).
  function handleTap(e) {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const tapX = ((e.clientX - rect.left) / rect.width) * W
    let nearest = null
    let best = Infinity
    for (const p of visible) {
      const d = Math.abs(sx(p.x) - tapX)
      if (d < best) { best = d; nearest = p }
    }
    setSelected(nearest)
  }

  return (
    <div className="weight-chart">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="weight-chart-svg" role="img" onClick={handleTap}>
        <rect x="0" y="0" width={W} height={H} fill="transparent" />

        <text x={PAD.left - 4} y={sy(maxW - padW) + 3} className="axis-label" textAnchor="end" pointerEvents="none">{Math.round(maxW - padW)}</text>
        <text x={PAD.left - 4} y={sy(minW + padW) + 3} className="axis-label" textAnchor="end" pointerEvents="none">{Math.round(minW + padW)}</text>

        <text x={PAD.left} y={H - 6} className="axis-label" textAnchor="start" pointerEvents="none">{formatDay(minX, crossesYears)}</text>
        <text x={W - PAD.right} y={H - 6} className="axis-label" textAnchor="end" pointerEvents="none">{formatDay(maxX, crossesYears)}</text>

        {linePath && <path d={linePath} className="trend-line" style={{ stroke: lineColor }} fill="none" pointerEvents="none" />}

        {visible.map(p => {
          const isToday = p.x === todayNum
          return (
            <circle
              key={p.date}
              cx={sx(p.x)}
              cy={sy(p.v)}
              r={isToday ? 4 : 3}
              className={isToday ? 'dot dot-today' : 'dot'}
              opacity={p.muted ? 0.3 : 1}
              pointerEvents="none"
            />
          )
        })}

        {selected && (
          <circle cx={sx(selected.x)} cy={sy(selected.v)} r="6" className="dot-selected" fill="none" pointerEvents="none" />
        )}
      </svg>

      <div className="chart-caption">
        {selected ? renderCaption(selected) : '\u00A0'}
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
