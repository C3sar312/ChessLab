export interface MoveBadgeMeta {
  symbol: string
  color: string
}

const BADGE_MAP: Record<string, MoveBadgeMeta> = {
  brilliant: { symbol: '!!', color: '#1baca6' },
  great: { symbol: '!', color: '#5c8bb0' },
  best: { symbol: '★', color: '#96bc4b' },
  excellent: { symbol: '✓', color: '#96bc4b' },
  good: { symbol: '•', color: '#95b776' },
  inaccuracy: { symbol: '?!', color: '#f0c15c' },
  mistake: { symbol: '?', color: '#e6912c' },
  miss: { symbol: '✗', color: '#e07a5f' },
  blunder: { symbol: '??', color: '#ca3431' },
}

export function badgeForClassification(classification: string | null | undefined): MoveBadgeMeta | null {
  if (!classification) return null
  return BADGE_MAP[classification.toLowerCase()] ?? null
}

export function findBiggestMistakePly(
  points: { ply: number; loss: number | null }[],
): number | null {
  let worstPly: number | null = null
  let worstLoss = -1
  for (const p of points) {
    if (p.ply > 0 && p.loss !== null && p.loss > worstLoss) {
      worstLoss = p.loss
      worstPly = p.ply
    }
  }
  return worstLoss > 0 ? worstPly : null
}

export function coachHintText(san: string, it: boolean): string {
  if (san.startsWith('O-O')) {
    return it
      ? `Arrocca (${san}) per mettere al sicuro il re e attivare la torre.`
      : `Castle (${san}) to keep your king safe and activate the rook.`
  }
  if (san.includes('x')) {
    return it
      ? `Valuta la cattura ${san} per guadagnare materiale o iniziativa.`
      : `Consider the capture ${san} to gain material or initiative.`
  }
  if (san.includes('+')) {
    return it
      ? `La mossa ${san} dà scacco e guadagna un tempo importante.`
      : `Playing ${san} gives check and gains an important tempo.`
  }
  return it
    ? `La mossa consigliata dal motore è ${san}: migliora il controllo della posizione.`
    : `The engine recommends ${san} to improve your control of the position.`
}
