export interface TacticalPuzzle {
  id: string
  fen: string
  solution: string[]
  rating: number
  theme: { it: string; en: string }
}

export const OFFLINE_PUZZLES: TacticalPuzzle[] = [
  {
    id: 'mate-in-1-scholar',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    rating: 400,
    theme: { it: 'Matto in 1', en: 'Mate in 1' },
  },
  {
    id: 'back-rank-mate',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'],
    rating: 500,
    theme: { it: 'Matto dell’ottava traversa', en: 'Back-rank mate' },
  },
  {
    id: 'knight-fork-queen',
    fen: 'r1bqk2r/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['f3g5'],
    rating: 800,
    theme: { it: 'Attacco su f7', en: 'Attack on f7' },
  },
  {
    id: 'smothered-setup',
    fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['h6f7'],
    rating: 1100,
    theme: { it: 'Matto affogato', en: 'Smothered mate' },
  },
  {
    id: 'rook-skewer',
    fen: '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1',
    solution: ['e2e4'],
    rating: 1200,
    theme: { it: 'Controllo colonna', en: 'File control' },
  },
]

export function checkPuzzleMove(puzzle: TacticalPuzzle, stepIndex: number, uciMove: string): 'correct' | 'solved' | 'wrong' {
  const expected = puzzle.solution[stepIndex]
  if (!expected || uciMove.toLowerCase() !== expected.toLowerCase()) {
    return 'wrong'
  }
  return stepIndex + 1 >= puzzle.solution.length ? 'solved' : 'correct'
}
