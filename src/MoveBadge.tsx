interface BadgeSpec {
  symbol: string
  it: string
  en: string
  bgTop: string
  bgBottom: string
  border: string
  fg: string
  fontSize?: number
}

const BADGES: Record<string, BadgeSpec> = {
  brilliant: {
    symbol: '!!',
    it: 'Brillante',
    en: 'Brilliant',
    bgTop: '#26c6bf',
    bgBottom: '#158f8a',
    border: '#0d6965',
    fg: '#ffffff',
    fontSize: 13,
  },
  great: {
    symbol: '!',
    it: 'Ottima',
    en: 'Great',
    bgTop: '#6aa1cc',
    bgBottom: '#4276a1',
    border: '#2d577a',
    fg: '#ffffff',
    fontSize: 15,
  },
  only: {
    symbol: '!',
    it: 'Unica',
    en: 'Only move',
    bgTop: '#6aa1cc',
    bgBottom: '#4276a1',
    border: '#2d577a',
    fg: '#ffffff',
    fontSize: 15,
  },
  best: {
    symbol: '★',
    it: 'Migliore',
    en: 'Best',
    bgTop: '#a3d158',
    bgBottom: '#7ea838',
    border: '#5e7e28',
    fg: '#ffffff',
    fontSize: 13,
  },
  excellent: {
    symbol: '✓',
    it: 'Eccellente',
    en: 'Excellent',
    bgTop: '#a8cf74',
    bgBottom: '#81aa4d',
    border: '#608036',
    fg: '#ffffff',
    fontSize: 13,
  },
  good: {
    symbol: '•',
    it: 'Buona',
    en: 'Good',
    bgTop: '#9fc088',
    bgBottom: '#7c9c64',
    border: '#5b7548',
    fg: '#ffffff',
    fontSize: 16,
  },
  book: {
    symbol: '▤',
    it: 'Teoria',
    en: 'Book',
    bgTop: '#c4a47c',
    bgBottom: '#9d7c54',
    border: '#765a38',
    fg: '#fff8ec',
    fontSize: 12,
  },
  theory: {
    symbol: '▤',
    it: 'Teoria',
    en: 'Theory',
    bgTop: '#c4a47c',
    bgBottom: '#9d7c54',
    border: '#765a38',
    fg: '#fff8ec',
    fontSize: 12,
  },
  tricky: {
    symbol: '!?',
    it: 'Mossa insidiosa',
    en: 'Tricky',
    bgTop: '#64b5f6',
    bgBottom: '#3988c9',
    border: '#276598',
    fg: '#ffffff',
    fontSize: 12,
  },
  inaccuracy: {
    symbol: '?!',
    it: 'Imprecisione',
    en: 'Inaccuracy',
    bgTop: '#f5d06a',
    bgBottom: '#d9a72b',
    border: '#a67d18',
    fg: '#2b2005',
    fontSize: 12,
  },
  mistake: {
    symbol: '?',
    it: 'Errore',
    en: 'Mistake',
    bgTop: '#f2a44b',
    bgBottom: '#d1781b',
    border: '#9c560f',
    fg: '#ffffff',
    fontSize: 14,
  },
  miss: {
    symbol: '✕',
    it: 'Occasione mancata',
    en: 'Miss',
    bgTop: '#ef866e',
    bgBottom: '#cf5a40',
    border: '#9b3e2a',
    fg: '#ffffff',
    fontSize: 12,
  },
  blunder: {
    symbol: '??',
    it: 'Blunder',
    en: 'Blunder',
    bgTop: '#e04f4c',
    bgBottom: '#b82421',
    border: '#821714',
    fg: '#ffffff',
    fontSize: 12,
  },
}

interface MoveBadgeProps {
  classification: string
  it: boolean
  epLoss?: number | null
  size?: number
}

export function MoveBadge({ classification, it, epLoss, size = 22 }: MoveBadgeProps) {
  const key = classification.toLowerCase()
  const spec = Object.hasOwn(BADGES, key) ? BADGES[key] : null
  if (!spec) return null

  const baseLabel = it ? spec.it : spec.en
  const tooltip = epLoss != null && Number.isFinite(epLoss)
    ? `${baseLabel} (−${(epLoss * 100).toFixed(1)}% EP)`
    : baseLabel
  const gradId = `mb-${key}`

  return (
    <span
      className={`move-badge badge-${key}`}
      title={tooltip}
      aria-label={tooltip}
      style={{
        display: 'inline-flex',
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45))',
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={spec.bgTop} />
            <stop offset="100%" stopColor={spec.bgBottom} />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="10.5" fill={`url(#${gradId})`} stroke={spec.border} strokeWidth="1.4" />
        <text
          x="12"
          y="12.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill={spec.fg}
          fontFamily="system-ui, -apple-system, Segoe UI, sans-serif"
          fontWeight="800"
          fontSize={spec.fontSize ?? 12}
          letterSpacing="-0.5px"
        >
          {spec.symbol}
        </text>
      </svg>
    </span>
  )
}
