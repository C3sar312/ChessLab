export type DrillCategory = 'endgame' | 'opening' | 'master'

export interface PracticeDrill {
  id: string
  category: DrillCategory
  title: { it: string; en: string }
  subtitle: { it: string; en: string }
  fen: string
  goal: 'win' | 'draw'
  eco?: string
}

export const PRACTICE_DRILLS: PracticeDrill[] = [
  {
    id: 'endgame-kqk',
    category: 'endgame',
    title: { it: 'Re + Donna vs Re', en: 'King + Queen vs King' },
    subtitle: { it: 'Dai scacco matto spingendo il re sul bordo.', en: 'Checkmate by driving the king to the edge.' },
    fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    goal: 'win',
  },
  {
    id: 'endgame-krk',
    category: 'endgame',
    title: { it: 'Re + Torre vs Re', en: 'King + Rook vs King' },
    subtitle: { it: 'Tecnica base del taglio con la torre.', en: 'Basic rook cut-off checkmate technique.' },
    fen: '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1',
    goal: 'win',
  },
  {
    id: 'endgame-opposition',
    category: 'endgame',
    title: { it: 'Opposizione di pedoni', en: 'Pawn opposition' },
    subtitle: { it: 'Conquista le case chiave e promuovi.', en: 'Seize the key squares and promote.' },
    fen: '8/8/4k3/8/4P3/4K3/8/8 w - - 0 1',
    goal: 'win',
  },
  {
    id: 'endgame-philidor',
    category: 'endgame',
    title: { it: 'Posizione di Philidor', en: 'Philidor position' },
    subtitle: { it: 'Difendi la patta controllando la sesta traversa.', en: 'Hold the draw by guarding the sixth rank.' },
    fen: '4k3/8/8/4P3/8/8/r7/4KR2 b - - 0 1',
    goal: 'draw',
  },
  {
    id: 'opening-italian',
    category: 'opening',
    title: { it: 'Partita Italiana (C50)', en: 'Italian Game (C50)' },
    subtitle: { it: 'Pressione sul centro e su f7.', en: 'Central pressure and play against f7.' },
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
    goal: 'win',
    eco: 'C50',
  },
  {
    id: 'opening-sicilian',
    category: 'opening',
    title: { it: 'Difesa Siciliana (B20)', en: 'Sicilian Defense (B20)' },
    subtitle: { it: 'Controgioco asimmetrico sul lato di donna.', en: 'Asymmetrical counterplay on the queenside.' },
    fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    goal: 'win',
    eco: 'B20',
  },
  {
    id: 'master-morphy-opera',
    category: 'master',
    title: { it: 'Morphy — Partita dell’Opera (1858)', en: 'Morphy — Opera Game (1858)' },
    subtitle: { it: 'Sviluppo rapido e sacrificio decisivo.', en: 'Rapid development and decisive sacrifice.' },
    fen: 'rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1Q6/PPP2PPP/RN2K2R w KQkq - 0 11',
    goal: 'win',
  },
]

export function filterDrills(category: DrillCategory | 'all'): PracticeDrill[] {
  if (category === 'all') return PRACTICE_DRILLS
  return PRACTICE_DRILLS.filter(d => d.category === category)
}
