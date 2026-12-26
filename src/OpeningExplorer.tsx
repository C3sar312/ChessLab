import { useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ChessPiece } from './ChessPiece'

interface OpeningChoice { uci: string; san: string; opening: string | null; paths: number }
interface PositionState { fen: string; legalMoves: string[] }
interface PlayedMove { san: string; position: PositionState }

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
function parseFen(fen: string) {
  return fen.split(' ')[0].split('/').flatMap(row => [...row].flatMap(c => /\d/.test(c) ? Array<string | null>(Number(c)).fill(null) : [c]))
}

export default function OpeningExplorer({ it }: { it: boolean }) {
  const [fen, setFen] = useState(START)
  const [history, setHistory] = useState<Array<{ fen: string; san: string; opening: string | null }>>([])
  const [result, setResult] = useState<{ fen: string; choices: OpeningChoice[]; error: string | null } | null>(null)
  const [actionError, setActionError] = useState('')
  const [acting, setActing] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const actionLock = useRef(false)
  const squares = useMemo(() => parseFen(fen), [fen])
  const displaySquares = useMemo(() => flipped ? [...squares].reverse() : squares, [squares, flipped])
  const currentResult = result?.fen === fen ? result : null
  const choices = currentResult?.choices ?? []
  const loading = currentResult === null
  const error = currentResult?.error ?? actionError

  useEffect(() => {
    let active = true
    void invoke<OpeningChoice[]>('explore_openings', { fen })
      .then(items => { if (active) setResult({ fen, choices: items, error: null }) })
      .catch(e => { if (active) setResult({ fen, choices: [], error: String(e) }) })
    return () => { active = false }
  }, [fen])

  async function follow(choice: OpeningChoice) {
    if (actionLock.current) return
    actionLock.current = true
    setActing(true)
    setActionError('')
    try {
      const played = await invoke<PlayedMove>('play_uci_move', { fen, uci: choice.uci })
      setHistory(current => [...current, { fen, san: played.san, opening: choice.opening }])
      setFen(played.position.fen)
    } catch (e) { setActionError(String(e)) }
    finally { actionLock.current = false; setActing(false) }
  }

  function back() {
    const previous = history.at(-1)
    if (!previous) return
    setFen(previous.fen)
    setHistory(current => current.slice(0, -1))
    setActionError('')
  }

  function reset() {
    setFen(START)
    setHistory([])
    setActionError('')
  }

  const currentOpening = history.at(-1)?.opening

  return <section className="library-view explorer-view">
    <div className="library-head"><div><p className="eyebrow">{it ? 'Repertorio locale CC0' : 'Local CC0 repertoire'}</p><h1>{it ? 'Explorer delle aperture' : 'Opening explorer'}</h1></div>
      <div className="dialog-actions"><button className="quiet-button" onClick={() => setFlipped(value => !value)}>{it ? 'Gira scacchiera' : 'Flip board'}</button><button className="quiet-button" disabled={!history.length} onClick={back}>{it ? 'Indietro' : 'Back'}</button><button className="quiet-button" onClick={reset}>{it ? 'Ricomincia' : 'Reset'}</button></div>
    </div>
    <div className="explorer-content">
      <div className="explorer-board-wrap">
        <p className="muted">{currentOpening ?? (it ? 'Segui una linea per esplorare le aperture note.' : 'Follow a line to explore known openings.')}</p>
        <div className="explorer-board-frame board-surface">
          <div className="board explorer-board">{displaySquares.map((piece, i) => {
            const realIdx = flipped ? 63 - i : i
            const square = String.fromCharCode(97 + realIdx % 8) + (8 - Math.floor(realIdx / 8))
            return <div key={square} data-square={square} className={`square ${(realIdx % 8 + Math.floor(realIdx / 8)) % 2 ? 'dark' : 'light'}`}>
              {piece && <ChessPiece piece={piece} style="staunton"/>}
              {i >= 56 && <small className="file-label">{square[0]}</small>}
              {i % 8 === 0 && <small className="rank-label">{square[1]}</small>}
            </div>
          })}</div>
        </div>
      </div>
      <div className="explorer-lines">
        <h2>{it ? 'Linee dal repertorio' : 'Repertoire moves'}</h2>
        {history.length > 0 && <p className="move-sequence">{history.map(move => move.san).join(' ')}</p>}
        {loading ? <p className="muted" role="status">{it ? 'Cerco linee…' : 'Loading lines…'}</p>
          : error ? <p className="form-message" role="alert">{error}</p>
            : choices.length ? <div className="explorer-choice-list">{choices.map(choice => <button key={choice.uci} className="explorer-choice" disabled={acting} onClick={() => void follow(choice)}>
              <strong>{choice.san}</strong><span>{choice.opening ?? (it ? 'Linea nel repertorio' : 'Repertoire line')}</span><small>{choice.paths} {it ? 'linee' : 'lines'}</small>
            </button>)}
            </div> : <p className="muted">{it ? 'Nessuna linea del repertorio da questa posizione.' : 'No repertoire lines from this position.'}</p>}
        <p className="muted">{it ? 'I conteggi indicano quante linee del repertorio locale contengono la mossa; non sono statistiche di partite.' : 'Counts indicate how many local repertoire lines contain the move; they are not game statistics.'}</p>
      </div>
    </div>
  </section>
}
