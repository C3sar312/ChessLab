interface EvalBarProps {
  cp: number | null
  mate: number | null
  flipped?: boolean
}

function whiteShare(cp: number | null, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 100 : 0
  if (cp === null) return 50
  const clamped = Math.max(-1000, Math.min(1000, cp))
  return 50 + (50 * clamped) / 1000
}

function formatScore(cp: number | null, mate: number | null): string {
  if (mate !== null) return `${mate > 0 ? '+' : '-'}M${Math.abs(mate)}`
  if (cp === null) return '0.0'
  const pawns = cp / 100
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`
}

export function EvalBar({ cp, mate, flipped = false }: EvalBarProps) {
  const whitePct = whiteShare(cp, mate)
  const label = formatScore(cp, mate)
  const whiteWinning = (mate !== null && mate > 0) || (mate === null && (cp ?? 0) >= 0)

  return (
    <div
      className={`eval-bar ${flipped ? 'flipped' : ''}`}
      role="meter"
      aria-label="Valutazione posizione"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct)}
    >
      <div className="eval-bar-fill" style={{ height: `${whitePct}%` }} />
      <span className={`eval-bar-label ${whiteWinning ? 'light' : 'dark'}`}>
        {label}
      </span>
    </div>
  )
}
