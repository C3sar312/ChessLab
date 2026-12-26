export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'tricky'
  | 'inaccuracy'
  | 'miss'
  | 'mistake'
  | 'blunder'

/**
 * Expected win probability in [0, 1] using a logistic centipawn curve.
 */
export function expectedPoints(cp: number): number {
  const clamped = Math.max(-1500, Math.min(1500, cp))
  return 1 / (1 + Math.pow(10, -clamped / 400))
}

export interface ClassificationContext {
  isBook?: boolean
  isSacrifice?: boolean
  isOnlyGoodMove?: boolean
  isTricky?: boolean
  opponentBlundered?: boolean
  bestCp: number
  playedCp: number
  /** Perspective: true if White made the move */
  white: boolean
}

export function classifyByExpectedPoints(ctx: ClassificationContext): {
  classification: MoveClassification
  epLoss: number
} {
  if (ctx.isBook) {
    return { classification: 'book', epLoss: 0 }
  }
  const before = expectedPoints(ctx.white ? ctx.bestCp : -ctx.bestCp)
  const after = expectedPoints(ctx.white ? ctx.playedCp : -ctx.playedCp)
  const epLoss = Math.max(0, before - after)

  if (ctx.isSacrifice && epLoss <= 0.02 && before > 0.15 && before < 0.92) {
    return { classification: 'brilliant', epLoss }
  }
  if (ctx.isOnlyGoodMove && epLoss <= 0.02) {
    return { classification: 'great', epLoss }
  }
  if (ctx.opponentBlundered && epLoss >= 0.10) {
    return { classification: 'miss', epLoss }
  }
  if (ctx.isTricky && epLoss > 0.02 && epLoss <= 0.10) {
    return { classification: 'tricky', epLoss }
  }

  if (epLoss === 0) return { classification: 'best', epLoss }
  if (epLoss < 0.02) return { classification: 'excellent', epLoss }
  if (epLoss < 0.05) return { classification: 'good', epLoss }
  if (epLoss < 0.10) return { classification: 'inaccuracy', epLoss }
  if (epLoss < 0.20) return { classification: 'mistake', epLoss }
  return { classification: 'blunder', epLoss }
}

/**
 * Estimates a performance Game Rating from accuracy percentage (0–100).
 */
export function estimateGameRating(accuracy: number, baselineElo = 1200): number {
  const clamped = Math.max(0, Math.min(100, accuracy))
  const delta = (clamped - 65) * 28
  return Math.max(400, Math.min(3200, Math.round((baselineElo + delta) / 10) * 10))
}

export interface SkillPoints {
  opening: number
  tactics: number
  endgame: number
  accuracy: number
  timeManagement: number
}

export function calculateSkillPoints(
  classifications: MoveClassification[],
  accuracyPct: number,
): SkillPoints {
  const total = Math.max(1, classifications.length)
  const goodCount = classifications.filter(c =>
    c === 'book' || c === 'brilliant' || c === 'great' || c === 'best' || c === 'excellent',
  ).length
  const blunderCount = classifications.filter(c => c === 'blunder' || c === 'miss').length
  const openingMoves = classifications.slice(0, Math.min(10, total))
  const openingGood = openingMoves.filter(c => c === 'book' || c === 'best' || c === 'excellent' || c === 'good').length
  const endgameMoves = classifications.slice(Math.max(0, total - 10))
  const endgameGood = endgameMoves.filter(c => c === 'best' || c === 'excellent' || c === 'good' || c === 'great').length

  return {
    opening: Math.round((openingGood / Math.max(1, openingMoves.length)) * 100),
    tactics: Math.max(0, Math.round(100 - (blunderCount / total) * 250)),
    endgame: Math.round((endgameGood / Math.max(1, endgameMoves.length)) * 100),
    accuracy: Math.round(Math.max(0, Math.min(100, accuracyPct))),
    timeManagement: Math.round((goodCount / total) * 100),
  }
}
