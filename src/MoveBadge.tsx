const marks = {
  brilliant: ['!!', 'Brillante', 'Brilliant'],
  great: ['!', 'Ottima', 'Great'],
  best: ['★', 'Migliore', 'Best'],
  excellent: ['✓', 'Eccellente', 'Excellent'],
  good: ['✓', 'Buona', 'Good'],
  theory: ['▤', 'Teoria', 'Theory'],
  only: ['!', 'Unica', 'Only move'],
  tricky: ['!?', 'Mossa insidiosa', 'Tricky'],
  miss: ['?!', 'Occasione mancata', 'Miss'],
  inaccuracy: ['?!', 'Imprecisione', 'Inaccuracy'],
  mistake: ['?', 'Errore', 'Mistake'],
  blunder: ['??', 'Blunder', 'Blunder'],
} as const

export function MoveBadge({ classification, it }: { classification: string; it: boolean }) {
  if (!Object.hasOwn(marks, classification)) return null
  const [symbol, italian, english] = marks[classification as keyof typeof marks]
  const label = it ? italian : english
  return <span className={'move-badge badge-' + classification} title={label} aria-label={label}>{symbol}</span>
}
