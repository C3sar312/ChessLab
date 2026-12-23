const glyph: Record<string, string> = { P: '♙', N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔', p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' }
const solid: Record<string, string> = { P: '♟', N: '♞', B: '♝', R: '♜', Q: '♛', K: '♚' }
export type PieceStyle = 'classic' | 'solid' | 'staunton' | 'geometric'

const silhouettes: Record<string, string> = {
  P: 'M15 34h15l-2-4c-2-3-3-6-3-9a7 7 0 1 0-5 0c0 3-1 6-3 9z',
  R: 'M12 9h5v5h3V9h5v5h3V9h5v10l-4 3-1 10 3 3H14l3-3-1-10-4-3z',
  N: 'M13 34c1-5 4-9 10-13l-6 2-5-3 4-6 8-6 2-4 3 5c8 5 9 14 4 25z',
  B: 'M15 34h15l-3-5-2-7c5-3 6-7 3-11l-5-6-6 6c-4 4-4 8 1 11l-1 7z',
  Q: 'M13 33h19l-2-7 4-12-7 6-4-10-5 10-7-6 4 12z',
  K: 'M14 34h18l-3-8c4-5 3-10-2-12l-3-1V9h4V6h-4V3h-3v3h-4v3h4v4l-3 1c-5 2-6 7-2 12z',
}
const geometric: Record<string, string> = {
  P: 'M17 35l2-8 3-5-5-5 5-6h5l5 6-5 5 3 5 2 8z',
  R: 'M12 9h6v5h3V9h5v5h3V9h5v10l-5 5v10H16V24l-4-5z',
  N: 'M13 34l5-10-6-4 6-8 10-7 1 7 6 6-3 16z',
  B: 'M14 34l4-11-3-5 8-12 8 12-4 5 4 11z',
  Q: 'M12 15l7 6 4-12 5 12 7-6-4 19H16z',
  K: 'M14 34l3-10-3-6 7-5V9h-4V6h4V3h4v3h4v3h-4v4l7 5-3 6 3 10z',
}

export function ChessPiece({ piece, style }: { piece: string; style: PieceStyle }) {
  const white = piece === piece.toUpperCase()
  const role = piece.toUpperCase()
  if (style === 'classic' || style === 'solid') return <span aria-hidden="true" className={`piece ${white ? 'white-piece' : 'black-piece'}`}>{style === 'solid' ? solid[role] : glyph[piece]}</span>
  return <svg aria-hidden="true" className="piece-svg" viewBox="0 0 45 45" fill={white ? '#fff7e6' : '#26312d'} stroke={white ? '#26312d' : '#e3e7d8'} strokeWidth={style === 'geometric' ? 1.5 : 1.7} strokeLinejoin="round" strokeLinecap="round">
    <path d={(style === 'geometric' ? geometric : silhouettes)[role]}/>
    <path d="M12 35h21l2 4H10z" />
    {style === 'staunton' && <g fill="none" strokeWidth="1.4">
      {role === 'N' && <><path d="M22 13l-3 4m7-5c4 4 5 8 4 13"/><circle cx="21" cy="14" r="1" fill={white ? '#26312d' : '#e3e7d8'}/></>}
      {role === 'B' && <path d="M24 9l-5 7m-2 14h12"/>}
      {(role === 'R' || role === 'K' || role === 'Q') && <path d="M16 28h13"/>}
    </g>}
  </svg>
}
