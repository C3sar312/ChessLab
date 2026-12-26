export interface ArrowSpec {
  from: string
  to: string
  color?: string
}

function squareCenter(square: string, flipped: boolean): { x: number; y: number } | null {
  if (square.length < 2) return null
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  if (file < 0 || file > 7 || rank < 0 || rank > 7 || Number.isNaN(rank)) return null
  const col = flipped ? 7 - file : file
  const row = flipped ? rank : 7 - rank
  return { x: (col + 0.5) * 12.5, y: (row + 0.5) * 12.5 }
}

export function BoardArrows({ arrows, flipped = false }: { arrows: ArrowSpec[]; flipped?: boolean }) {
  if (!arrows.length) return null

  return (
    <svg
      className="board-arrows"
      viewBox="0 0 100 100"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 4,
      }}
    >
      <defs>
        <marker id="chesslab-arrow-head" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
          <polygon points="0,0.4 3.4,2 0,3.6" fill="currentColor" />
        </marker>
      </defs>
      {arrows.map((arrow, idx) => {
        const start = squareCenter(arrow.from, flipped)
        const end = squareCenter(arrow.to, flipped)
        if (!start || !end) return null
        const dx = end.x - start.x
        const dy = end.y - start.y
        const len = Math.hypot(dx, dy)
        if (len < 1) return null
        const ux = dx / len
        const uy = dy / len
        const x1 = start.x + ux * 2.2
        const y1 = start.y + uy * 2.2
        const x2 = end.x - ux * 2.4
        const y2 = end.y - uy * 2.4
        const stroke = arrow.color ?? 'rgba(129, 182, 76, 0.82)'
        return (
          <line
            key={`${arrow.from}-${arrow.to}-${idx}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            markerEnd="url(#chesslab-arrow-head)"
            style={{ color: stroke }}
          />
        )
      })}
    </svg>
  )
}
