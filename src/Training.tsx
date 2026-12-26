import { useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ChessPiece } from './ChessPiece'

interface TrainingMove { uci: string; san: string }
interface TrainingPuzzle {
  id: string
  gameId: number
  white: string
  black: string
  ply: number
  fen: string
  playedSan: string
  classification: string
  solution: TrainingMove[]
}
interface PositionState { fen: string; turn: 'white' | 'black'; legalMoves: string[] }
interface PlayedMove { san: string; position: PositionState }

function parseFen(fen: string) {
  return fen.split(' ')[0].split('/').flatMap(row => [...row].flatMap(c => /\d/.test(c) ? Array<string | null>(Number(c)).fill(null) : [c]))
}

function shuffled<T>(items: T[]) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export default function Training({ it, openGame }: { it: boolean; openGame: (id: number) => void }) {
  const [puzzles, setPuzzles] = useState<TrainingPuzzle[]>([])
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fen, setFen] = useState('')
  const [legalMoves, setLegalMoves] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [promotionMoves, setPromotionMoves] = useState<string[]>([])
  const [solved, setSolved] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [attempts, setAttempts] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const playLock = useRef(false)
  const puzzle = puzzles[index]
  const squares = useMemo(() => fen ? parseFen(fen) : [], [fen])
  const displaySquares = useMemo(() => flipped ? [...squares].reverse() : squares, [squares, flipped])

  useEffect(() => {
    let active = true
    void invoke<TrainingPuzzle[]>('training_puzzles')
      .then(items => {
        if (active) {
          const ordered = shuffled(items)
          setPuzzles(ordered)
          setFen(ordered[0]?.fen ?? '')
        }
      })
      .catch(e => { if (active) setError(String(e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!fen) return
    let active = true
    void invoke<PositionState>('position_state', { fen })
      .then(position => { if (active) setLegalMoves(position.legalMoves) })
      .catch(e => { if (active) setError(String(e)) })
    return () => { active = false }
  }, [fen])

  async function play(uci: string) {
    if (!puzzle || solved || revealed || playLock.current) return
    playLock.current = true
    try {
      const move = await invoke<PlayedMove>('play_uci_move', { fen, uci })
      setError('')
      setAttempts(value => value + 1)
      setSelected(null); setPromotionMoves([])
      if (uci === puzzle.solution[0].uci) {
        setFen(move.position.fen)
        setSolved(true)
        setFeedback(it ? 'Giusto: hai trovato la mossa migliore.' : 'Correct: you found the best move.')
      } else {
        setFeedback(it ? 'Non è la mossa cercata. Riprova.' : 'That is not the target move. Try again.')
      }
    } catch (e) { setError(String(e)) }
    finally { playLock.current = false }
  }

  function chooseSquare(square: string) {
    const from = legalMoves.some(move => move.slice(0, 2) === square)
    if (!selected || selected === square) {
      setSelected(from && selected !== square ? square : null)
      return
    }
    const matches = legalMoves.filter(move => move.slice(0, 2) === selected && move.slice(2, 4) === square)
    if (matches.length > 1) setPromotionMoves(matches)
    else if (matches.length === 1) void play(matches[0])
    else setSelected(from ? square : null)
  }

  function next() {
    const nextIndex = (index + 1) % puzzles.length
    setIndex(nextIndex)
    setFen(puzzles[nextIndex].fen)
    setSelected(null); setPromotionMoves([]); setSolved(false); setRevealed(false); setFeedback(''); setAttempts(0)
    setError('')
  }

  const labels: Record<string, string> = {
    miss: it ? 'Occasione mancata' : 'Missed opportunity',
    mistake: it ? 'Errore' : 'Mistake',
    blunder: 'Blunder',
  }

  return <section className="library-view training-view">
    <div className="library-head"><div><p className="eyebrow">{it ? 'Allenamento personale' : 'Personal training'}</p><h1>{it ? 'Risolvi le tue occasioni mancate' : 'Solve your missed chances'}</h1></div>
      <span className="muted">{puzzles.length ? `${index + 1} / ${puzzles.length}` : ''}</span>
    </div>
    {loading ? <p className="muted" role="status">{it ? 'Caricamento esercizi…' : 'Loading exercises…'}</p>
      : error ? <p className="form-message" role="alert">{error}</p>
        : !puzzle ? <div className="training-empty">
          <p>{it ? 'Non ci sono ancora esercizi. Importa una partita e completa Game Review per generare posizioni da allenare.' : 'No exercises yet. Import a game and complete Game Review to generate positions to practice.'}</p>
        </div> : <div className="training-content">
          <div className="training-board-wrap">
            <p className="muted">{it ? 'Tocca a' : 'To move'} {fen.split(' ')[1] === 'w' ? (it ? 'Bianco' : 'White') : (it ? 'Nero' : 'Black')}</p>
            <div className="training-board-frame board-surface">
              <div className="board training-board">{displaySquares.map((piece, i) => {
                const realIdx = flipped ? 63 - i : i
                const square = String.fromCharCode(97 + realIdx % 8) + (8 - Math.floor(realIdx / 8))
                const target = selected && legalMoves.some(move => move.slice(0, 2) === selected && move.slice(2, 4) === square)
                return <button key={square} data-square={square} className={`square ${(realIdx % 8 + Math.floor(realIdx / 8)) % 2 ? 'dark' : 'light'} ${selected === square ? 'selected' : ''} ${target ? 'target' : ''}`} onClick={() => chooseSquare(square)} aria-label={square}>
                  {piece && <ChessPiece piece={piece} style="staunton"/>}
                  {i >= 56 && <small className="file-label">{square[0]}</small>}
                  {i % 8 === 0 && <small className="rank-label">{square[1]}</small>}
                </button>
              })}</div>
              {promotionMoves.length > 0 && <div className="promotion">{promotionMoves.map(move => <button key={move} onClick={() => void play(move)}><ChessPiece piece={fen.split(' ')[1] === 'w' ? move.slice(-1).toUpperCase() : move.slice(-1)} style="staunton"/></button>)}</div>}
            </div>
          </div>
          <div className="training-details">
            <p className="eyebrow">{labels[puzzle.classification] ?? puzzle.classification}</p>
            <h2>{puzzle.white} — {puzzle.black}</h2>
            <p className="muted">{Math.ceil(puzzle.ply / 2)}{puzzle.ply % 2 ? '.' : '…'} · {it ? 'Nella partita hai giocato' : 'In the game you played'} {puzzle.playedSan}</p>
            <p>{it ? 'Trova la mossa migliore dalla posizione precedente.' : 'Find the best move from the position before it.'}</p>
            {feedback && <p className={solved ? 'training-success' : 'form-message'} role="status">{feedback}</p>}
            {(revealed || solved) && <div className="review-detail"><strong>{it ? 'Linea suggerita' : 'Suggested line'}</strong><p>{puzzle.solution.map(move => move.san).join(' ')}</p></div>}
            <div className="dialog-actions">
              {!solved && !revealed && <button className="quiet-button" onClick={() => setRevealed(true)}>{it ? 'Mostra soluzione' : 'Reveal solution'}</button>}
              {(solved || revealed) && <button className="primary-button" onClick={next}>{it ? 'Prossimo esercizio' : 'Next exercise'}</button>}
              <button className="quiet-button" onClick={() => openGame(puzzle.gameId)}>{it ? 'Apri partita' : 'Open game'}</button>
              <button className="quiet-button" onClick={() => setFlipped(value => !value)}>{it ? 'Gira scacchiera' : 'Flip board'}</button>
            </div>
            {attempts > 0 && <small className="muted">{it ? `Tentativi: ${attempts}` : `Attempts: ${attempts}`}</small>}
          </div>
        </div>}
  </section>
}
