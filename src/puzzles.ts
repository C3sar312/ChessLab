export type PuzzleThemeKey = 'mate1' | 'backrank' | 'fork' | 'smothered' | 'skewer'
export type PuzzleRushMode = 'rush3' | 'rush5' | 'survival'

export interface TacticalPuzzle {
  id: string
  fen: string
  solution: string[]
  rating: number
  themeKey: PuzzleThemeKey
  theme: { it: string; en: string }
}

export const DAILY_MAX_LIVES = 5
export const RUSH_MAX_STRIKES = 3

export const RUSH_MODE_SECONDS: Record<PuzzleRushMode, number> = {
  rush3: 180,
  rush5: 300,
  survival: 0,
}

export const OFFLINE_PUZZLES: TacticalPuzzle[] = [
  {
    id: 'mate-in-1-scholar',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    rating: 400,
    themeKey: 'mate1',
    theme: { it: 'Matto in 1', en: 'Mate in 1' },
  },
  {
    id: 'back-rank-mate',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'],
    rating: 500,
    themeKey: 'backrank',
    theme: { it: 'Matto dell’ottava traversa', en: 'Back-rank mate' },
  },
  {
    id: 'knight-fork-queen',
    fen: 'r1bqk2r/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['f3g5'],
    rating: 800,
    themeKey: 'fork',
    theme: { it: 'Forchetta / Attacco su f7', en: 'Fork / Attack on f7' },
  },
  {
    id: 'smothered-setup',
    fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['h6f7'],
    rating: 1100,
    themeKey: 'smothered',
    theme: { it: 'Matto affogato', en: 'Smothered mate' },
  },
  {
    id: 'rook-skewer',
    fen: '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1',
    solution: ['e2e4'],
    rating: 1200,
    themeKey: 'skewer',
    theme: { it: 'Controllo colonna / Infilata', en: 'File control / Skewer' },
  },
]

export function checkPuzzleMove(
  puzzle: TacticalPuzzle,
  stepIndex: number,
  uciMove: string,
): 'correct' | 'solved' | 'wrong' {
  const expected = puzzle.solution[stepIndex]
  if (!expected || uciMove.toLowerCase() !== expected.toLowerCase()) {
    return 'wrong'
  }
  return stepIndex + 1 >= puzzle.solution.length ? 'solved' : 'correct'
}

export function getDailyPuzzle(date = new Date()): TacticalPuzzle {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
  return OFFLINE_PUZZLES[key % OFFLINE_PUZZLES.length]
}

export function getRushPuzzles(): TacticalPuzzle[] {
  return [...OFFLINE_PUZZLES].sort((a, b) => a.rating - b.rating)
}

export function filterPuzzlesByTheme(theme: PuzzleThemeKey | 'all'): TacticalPuzzle[] {
  if (theme === 'all') return OFFLINE_PUZZLES
  return OFFLINE_PUZZLES.filter(p => p.themeKey === theme)
}

export function getFailedPuzzles(failedIds: string[]): TacticalPuzzle[] {
  const failedSet = new Set(failedIds)
  return OFFLINE_PUZZLES.filter(p => failedSet.has(p.id))
}

export function updatePuzzleRating(playerRating: number, puzzleRating: number, solved: boolean): number {
  const expected = 1 / (1 + Math.pow(10, (puzzleRating - playerRating) / 400))
  const score = solved ? 1 : 0
  const k = 24
  return Math.max(400, Math.round(playerRating + k * (score - expected)))
}
