import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open, save } from '@tauri-apps/plugin-dialog'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, MarkLineComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, CanvasRenderer])

interface EngineConfig { path: string; name: string; nnuePath: string | null; nnueSha256: string | null }
interface NnueFile { path: string; name: string; sizeBytes: number; sha256: string }
interface Resources {
  threads: number; physicalCores: number | null; totalMemory: number; availableMemory: number
  recommendedThreads: number; recommendedHash: number; critical: boolean
}
interface Evaluation { cp: number | null; mate: number | null; depth: number; pv?: string[] }
interface Point { ply: number; san: string | null; evaluation: Evaluation; loss: number | null; classification: string | null; bestLine: string[] }
interface Review { gameId: number; depth: number; engine: string; points: Point[]; whiteAccuracy: number | null; blackAccuracy: number | null }
interface Progress { gameId: number; done: number; total: number }
interface AnalysisLine { evaluation: Evaluation; moves: string[] }

const labels: Record<string, [string, string]> = {
  best: ['Migliore', 'Best'], great: ['Ottima', 'Great'], excellent: ['Eccellente', 'Excellent'],
  good: ['Buona', 'Good'], inaccuracy: ['Imprecisione', 'Inaccuracy'],
  mistake: ['Errore', 'Mistake'], blunder: ['Blunder', 'Blunder'],
  miss: ['Occasione mancata', 'Miss'], tricky: ['Mossa insidiosa', 'Tricky'],
  theory: ['Teoria', 'Theory'], brilliant: ['Brillante', 'Brilliant'], only: ['Unica', 'Only move'],
}
const explanations: Record<string, [string, string]> = {
  best: ['Coincide con la prima scelta del motore.', 'Matches the engine’s first choice.'],
  great: ['Perdita stimata fino a 10 centipawn.', 'Estimated loss up to 10 centipawns.'],
  excellent: ['Perdita stimata fino a 25 centipawn.', 'Estimated loss up to 25 centipawns.'],
  good: ['Perdita stimata fino a 50 centipawn.', 'Estimated loss up to 50 centipawns.'],
  inaccuracy: ['Il motore valuta meglio un’alternativa.', 'The engine prefers an alternative.'],
  mistake: ['La mossa comporta una perdita significativa.', 'The move causes a significant loss.'],
  blunder: ['La mossa comporta una perdita elevata.', 'The move causes a large loss.'],
  miss: ['Il motore aveva una scelta nettamente superiore, ma la linea preferita non è stata giocata.', 'The engine found a clearly stronger unique option that was not played.'],
  tricky: ['La mossa lascia all’avversario una sola risposta nettamente migliore.', 'The move leaves the opponent one clearly stronger reply.'],
  theory: ['Posizione presente nel repertorio di aperture Lichess.', 'Position found in the Lichess opening database.'],
  brilliant: ['Prima scelta con materiale offerto e valutazione favorevole secondo la soglia ChessLab.', 'First choice offering material with a favorable ChessLab evaluation.'],
  only: ['La prima variante supera la seconda di almeno 150 centipawn.', 'The first line exceeds the second by at least 150 centipawns.'],
}

function score(e: Evaluation) {
  if (e.mate !== null) return `M${e.mate > 0 ? '+' : ''}${e.mate}`
  return e.cp === null ? '—' : `${e.cp >= 0 ? '+' : ''}${(e.cp / 100).toFixed(2)}`
}

function EvaluationChart({ review, ply, jump, it }: { review: Review; ply: number; jump: (n: number) => void; it: boolean }) {
  const element = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  const jumpRef = useRef(jump)
  useEffect(() => { jumpRef.current = jump }, [jump])
  useEffect(() => {
    if (!element.current) return
    const instance = echarts.init(element.current)
    chart.current = instance
    instance.on('click', params => {
      if (typeof params.dataIndex === 'number') jumpRef.current(params.dataIndex)
    })
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(element.current)
    return () => { observer.disconnect(); instance.dispose(); chart.current = null }
  }, [])
  useEffect(() => {
    chart.current?.setOption({
      animation: false,
      grid: { left: 36, right: 12, top: 10, bottom: 20 },
      tooltip: { trigger: 'axis', formatter: (items: { dataIndex: number }[]) => {
        const point = review.points[items[0]?.dataIndex]
        return point ? `${it ? 'Semimossa' : 'Ply'} ${point.ply} · ${score(point.evaluation)}` : ''
      } },
      xAxis: { type: 'category', data: review.points.map(p => p.ply), axisLabel: { color: '#89958e', fontSize: 10 }, axisLine: { lineStyle: { color: '#65736b' } } },
      yAxis: { type: 'value', axisLabel: { color: '#89958e', fontSize: 10 }, splitLine: { lineStyle: { color: '#65736b44' } } },
      series: [{ type: 'line', showSymbol: true, symbolSize: 5, connectNulls: false, data: review.points.map(p => p.evaluation.cp === null ? null : p.evaluation.cp / 100),
        lineStyle: { color: '#63bfa2', width: 2 }, areaStyle: { color: '#63bfa233' },
        markLine: { symbol: 'none', silent: true, label: { show: false }, lineStyle: { color: '#d3a75d' }, data: [{ xAxis: ply }] },
      }],
    }, true)
  }, [review, ply, it])
  return <div className="evaluation-chart" ref={element} role="img" aria-label={it ? 'Grafico delle valutazioni, seleziona un punto per navigare' : 'Evaluation chart, select a point to navigate'}/>
}

interface EngineEntry { path: string; name: string; releaseTag: string | null }
export function ReviewPanel({ gameId, fen, ply, jump, tryAlternative, onReviewed, it }: { gameId: number | null; fen: string; ply: number; jump: (n: number) => void; tryAlternative: (n: number, uci: string) => void; onReviewed: (review: Review) => void; it: boolean }) {
  const [config, setConfig] = useState<EngineConfig | null>(null)
  const [resources, setResources] = useState<Resources | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [running, setRunning] = useState(false)
  const runningRef = useRef(false)
  const [installing, setInstalling] = useState(false)
  const [engines, setEngines] = useState<EngineEntry[]>([])
  const [versions, setVersions] = useState<string[]>([])
  const [version, setVersion] = useState('')
  const moveList = useRef<HTMLDivElement>(null)
  const [settings, setSettings] = useState(false)
  const [path, setPath] = useState('')
  const [nnuePath, setNnuePath] = useState('')
  const [nnueSha, setNnueSha] = useState('')
  const [nnueFiles, setNnueFiles] = useState<NnueFile[]>([])
  const [depth, setDepth] = useState(12)
  const [threads, setThreads] = useState(1)
  const [hash, setHash] = useState(16)
  const [multipv, setMultipv] = useState(3)
  const [limit, setLimit] = useState<'depth' | 'time'>('depth')
  const [seconds, setSeconds] = useState(3)
  const [analysis, setAnalysis] = useState<{ fen: string; lines: AnalysisLine[] } | null>(null)
  const [jobKind, setJobKind] = useState<'review' | 'position'>('review')
  const currentFen = useRef(fen)
  const [error, setError] = useState('')

  useEffect(() => { currentFen.current = fen }, [fen])

  useEffect(() => {
    let active = true
    void invoke<EngineEntry[]>('list_engines').then(entries => { if (active) setEngines(entries) }).catch(e => { if (active) setError(String(e)) })
    void Promise.all([invoke<EngineConfig | null>('engine_config'), invoke<Resources>('resource_status'), invoke<NnueFile[]>('installed_nnue')])
      .then(([c, r, nnue]) => { if (active) { setConfig(c); setPath(c?.path ?? ''); setNnuePath(c?.nnuePath ?? ''); setNnueSha(c?.nnueSha256 ?? ''); setNnueFiles(nnue); setResources(r); setThreads(r.recommendedThreads); setHash(r.recommendedHash) } })
      .catch(e => { if (active) setError(String(e)) })
    if (gameId !== null) void invoke<Review | null>('load_review', { gameId })
      .then(r => { if (active) setReview(r) }).catch(e => { if (active) setError(String(e)) })
    const subscription = listen<Progress>('review-progress', event => {
      if (active && event.payload.gameId === gameId) setProgress(event.payload)
    })
    return () => {
      active = false
      void subscription.then(unlisten => unlisten())
      if (runningRef.current) void invoke('cancel_review')
    }
  }, [gameId])

  async function install() {
    setInstalling(true); setError('')
    try { const c = await invoke<EngineConfig>('install_stockfish', { version: version || null }); await selectConfig(c); }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function savePath() {
    setInstalling(true); setError('')
    try { const c = await invoke<EngineConfig>('set_engine', { path }); await selectConfig(c); }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function selectConfig(c: EngineConfig) {
    setConfig(c); setPath(c.path); setNnuePath(c.nnuePath ?? ''); setNnueSha(c.nnueSha256 ?? '')
    setEngines(await invoke<EngineEntry[]>('list_engines'))
    setNnueFiles(await invoke<NnueFile[]>('installed_nnue'))
  }
  async function loadVersions() {
    setInstalling(true); setError('')
    try { setVersions(await invoke<string[]>('stockfish_versions')) }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function switchEngine(selectedPath: string) {
    if (!selectedPath) return
    setInstalling(true); setError('')
    try { await selectConfig(await invoke<EngineConfig>('set_engine', { path: selectedPath })) }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function browsePath() {
    try {
      const selected = await open({ multiple: false, filters: [{ name: 'UCI', extensions: ['exe'] }] })
      if (selected) setPath(selected)
    } catch (e) { setError(String(e)) }
  }
  async function browseNnue() {
    try {
      const selected = await open({ multiple: false, filters: [{ name: 'NNUE', extensions: ['nnue'] }] })
      if (selected) { setNnuePath(selected); setNnueSha('') }
    } catch (e) { setError(String(e)) }
  }
  async function inspectNnue() {
    setInstalling(true); setError('')
    try { setNnueSha(await invoke<string>('inspect_nnue', { path: nnuePath })) }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function saveNnue() {
    setInstalling(true); setError('')
    try { const c = await invoke<EngineConfig>('set_nnue', { path: nnuePath, sha256: nnueSha }); setConfig(c) }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function clearNnue() {
    setInstalling(true); setError('')
    try { const c = await invoke<EngineConfig>('clear_nnue'); setConfig(c); setNnuePath(''); setNnueSha('') }
    catch (e) { setError(String(e)) } finally { setInstalling(false) }
  }
  async function exportPdf() {
    if (gameId === null) return
    try {
      const path = await save({ defaultPath: `ChessLab-review-${gameId}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
      if (path) { await invoke('export_review_pdf', { gameId, path }); setError(it ? 'PDF esportato.' : 'PDF exported.') }
    } catch (e) { setError(String(e)) }
  }
  async function start() {
    if (gameId === null || runningRef.current) return
    runningRef.current = true; setRunning(true); setJobKind('review'); setProgress(null); setError(''); setSettings(false)
    try { const result = await invoke<Review>('run_review', { gameId, depth, threads, hash }); setReview(result); onReviewed(result) }
    catch (e) { setError(String(e)) }
    finally { runningRef.current = false; setRunning(false); setProgress(null) }
  }
  async function analyze() {
    if (runningRef.current) return
    runningRef.current = true; setRunning(true); setJobKind('position'); setError(''); setAnalysis(null)
    try {
      const lines = await invoke<AnalysisLine[]>('analyze_position', {
        fen, depth, movetime: limit === 'time' ? seconds * 1000 : null, threads, hash, multipv,
      })
      if (currentFen.current === fen) setAnalysis({ fen, lines })
    } catch (e) { setError(String(e)) }
    finally { runningRef.current = false; setRunning(false) }
  }
  async function cancel() {
    try { await invoke('cancel_review') } catch (e) { setError(String(e)) }
  }
  const point = review?.points[ply]
  useEffect(() => {
    const list = moveList.current
    const current = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (list && current) {
      const top = current.offsetTop - list.offsetTop
      if (top < list.scrollTop || top + current.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = Math.max(0, top - list.clientHeight / 2)
    }
  }, [ply, review])
  const keyMoves = review?.points.filter(p => p.classification && ['brilliant','only','tricky','inaccuracy','mistake','miss','blunder'].includes(p.classification)) ?? []
  const previousKey = keyMoves.findLast(p => p.ply < ply)
  const nextKey = keyMoves.find(p => p.ply > ply)
  const bestUci = ply > 0 ? review?.points[ply - 1]?.evaluation.pv?.[0] : undefined
  const scoreLabel = (value: number | null | undefined) => value === null || value === undefined ? '—' : String(value.toFixed(1)) + '%'
  const errorCount = review?.points.filter(p => ['inaccuracy','mistake','miss','blunder'].includes(p.classification ?? '')).length ?? 0
  const standoutCount = review?.points.filter(p => ['brilliant','great','tricky','only'].includes(p.classification ?? '')).length ?? 0
  return <div className="review-panel">
    <div className="review-actions">
      <button className="quiet-button" disabled={running} onClick={() => setSettings(s => !s)}>{it ? 'Motore e risorse' : 'Engine and resources'}</button>
      {running ? <button className="quiet-button" onClick={() => void cancel()}>{jobKind === 'position' ? (it ? 'Annulla analisi' : 'Cancel analysis') : (it ? 'Annulla revisione' : 'Cancel review')}</button>
        : <><button className="quiet-button" disabled={!config || !!resources?.critical} onClick={() => void analyze()}>{it ? 'Analizza posizione' : 'Analyze position'}</button>
          <button className="primary-button" disabled={!config || gameId === null || !!resources?.critical} onClick={() => void start()}>{it ? 'Avvia revisione' : 'Start review'}</button></>}
    </div>
    {!config && !settings && <p className="muted">{it ? 'Configura un motore UCI per iniziare.' : 'Configure a UCI engine to begin.'}</p>}
    {settings && <div className="engine-settings">
      <strong>{config?.name ?? (it ? 'Nessun motore configurato' : 'No engine configured')}</strong>
      {engines.length > 0 && <label>{it ? 'Motore installato' : 'Installed engine'}<select disabled={installing} value={engines.some(e => e.path === config?.path) ? config?.path : ''} onChange={e => void switchEngine(e.target.value)}>
        <option value="">{it ? 'Seleziona motore' : 'Select engine'}</option>{engines.map(e => <option key={e.path} value={e.path}>{e.name}{e.releaseTag ? ' · ' + e.releaseTag : ''}</option>)}</select></label>}
      <label>{it ? 'Versione Stockfish' : 'Stockfish version'}<select value={version} disabled={installing} onChange={e => setVersion(e.target.value)}>
        <option value="">{it ? 'Ultima stabile' : 'Latest stable'}</option>{versions.map(v => <option key={v} value={v}>{v}</option>)}</select></label>
      <button className="quiet-button" disabled={installing} onClick={() => void loadVersions()}>{it ? 'Cerca versioni verificabili' : 'Find verifiable versions'}</button>
      <button className="quiet-button" disabled={installing} onClick={() => void install()}>{installing ? (it ? 'Operazione in corso…' : 'Working…') : (it ? 'Installa / aggiorna Stockfish' : 'Install / update Stockfish')}</button>
      <label>{it ? 'Percorso eseguibile UCI' : 'UCI executable path'}<input value={path} onChange={e => setPath(e.target.value)} placeholder="C:\\Engines\\stockfish.exe"/></label>
      <button className="quiet-button" disabled={installing} onClick={() => void browsePath()}>{it ? 'Sfoglia eseguibile' : 'Browse executable'}</button>
      <button className="quiet-button" disabled={installing || !path.trim()} onClick={() => void savePath()}>{it ? 'Verifica e salva' : 'Verify and save'}</button>
      {config && <details className="nnue-settings"><summary>Stockfish NNUE</summary>
        {nnueFiles.length > 0 && <>
          <label>{it ? 'Reti installate con Stockfish' : 'Networks installed with Stockfish'}<select disabled={installing} value={nnueFiles.some(file => file.path === nnuePath) ? nnuePath : ''} onChange={event => {
            const selected = nnueFiles.find(file => file.path === event.target.value)
            setNnuePath(selected?.path ?? '')
            setNnueSha(selected?.sha256 ?? '')
          }}>
            <option value="">{it ? 'Scegli una rete' : 'Choose a network'}</option>
            {nnueFiles.map(file => <option key={file.path} value={file.path}>{file.name} · {(file.sizeBytes / 1024 / 1024).toFixed(1)} MiB</option>)}
          </select></label>
          <button className="quiet-button" disabled={installing || !nnuePath || nnueFiles.every(file => file.path !== nnuePath) || nnuePath === config.nnuePath} onClick={() => void saveNnue()}>{it ? 'Usa rete selezionata' : 'Use selected network'}</button>
          <p className="muted">{it ? 'Le reti incluse nella versione Stockfish sono già installate. La più grande viene selezionata automaticamente; puoi scegliere una rete più piccola.' : 'Networks bundled with this Stockfish version are installed automatically. The largest is selected by default; you can choose a smaller network.'}</p>
        </>}
        <label>{it ? 'File rete' : 'Network file'}<input value={nnuePath} onChange={e => { setNnuePath(e.target.value); setNnueSha('') }}/></label>
        <button className="quiet-button" disabled={installing} onClick={() => void browseNnue()}>{it ? 'Sfoglia NNUE' : 'Browse NNUE'}</button>
        <button className="quiet-button" disabled={installing || !nnuePath} onClick={() => void inspectNnue()}>SHA-256</button>
        <label>SHA-256<input value={nnueSha} onChange={e => setNnueSha(e.target.value)}/></label>
        <p className="muted">{it ? 'Confronta il valore con il checksum della fonte fidata.' : 'Compare this value with the trusted source checksum.'}</p>
        <button className="quiet-button" disabled={installing || !nnuePath || nnueSha.length !== 64} onClick={() => void saveNnue()}>{it ? 'Verifica e usa rete' : 'Verify and use network'}</button>
        {config.nnuePath && <button className="quiet-button" disabled={installing} onClick={() => void clearNnue()}>{it ? 'Usa rete predefinita' : 'Use default network'}</button>}
      </details>}
      <div className="engine-fields">
        <label>{it ? 'Profondità' : 'Depth'}<input type="number" min={6} max={22} value={depth} onChange={e => setDepth(Number(e.target.value))}/></label>
        <label>Threads<input type="number" min={1} max={resources?.recommendedThreads ?? 1} value={threads} onChange={e => setThreads(Number(e.target.value))}/></label>
        <label>Hash (MB)<input type="number" min={16} max={resources?.recommendedHash ?? 16} value={hash} onChange={e => setHash(Number(e.target.value))}/></label>
        <label>MultiPV<input type="number" min={1} max={5} value={multipv} onChange={e => setMultipv(Number(e.target.value))}/></label>
      </div>
      <label>{it ? 'Limite analisi posizione' : 'Position analysis limit'}<select value={limit} onChange={e => setLimit(e.target.value as 'depth' | 'time')}><option value="depth">{it ? 'Profondità' : 'Depth'}</option><option value="time">{it ? 'Tempo' : 'Time'}</option></select></label>
      {limit === 'time' && <label>{it ? 'Secondi' : 'Seconds'}<input type="number" min={1} max={60} value={seconds} onChange={e => setSeconds(Number(e.target.value))}/></label>}
      {resources && <p className="muted">{resources.threads} {it ? 'thread disponibili' : 'logical threads'} · {Math.round(resources.availableMemory / 1024 ** 3)} GB RAM {it ? 'disponibili' : 'available'}</p>}
    </div>}
    {progress && <div role="status"><progress max={progress.total} value={progress.done}/><p className="muted">{progress.done} / {progress.total}</p></div>}
    {error && <p className="form-message" role="alert">{error}</p>}
    {analysis?.fen === fen && analysis.lines.length > 0 && <div className="review-detail"><strong>{it ? 'Varianti del motore' : 'Engine lines'}</strong>
      {analysis.lines.map((line, i) => <p key={i}><b>{score(line.evaluation)}</b> {line.moves.join(' ')}</p>)}</div>}
    {review && <><div className="review-summary" aria-label={it ? 'Riepilogo della revisione' : 'Review summary'}>
        <div className="review-score"><span>{it ? 'Precisione bianco' : 'White accuracy'}</span><strong>{scoreLabel(review.whiteAccuracy)}</strong></div>
        <div className="review-score"><span>{it ? 'Precisione nero' : 'Black accuracy'}</span><strong>{scoreLabel(review.blackAccuracy)}</strong></div>
        <div className="review-count"><span>{it ? 'Errori e occasioni' : 'Errors and misses'}</span><b>{errorCount}</b></div>
        <div className="review-count"><span>{it ? 'Mosse brillanti e insidiose' : 'Brilliant and tricky moves'}</span><b>{standoutCount}</b></div>
      </div><EvaluationChart review={review} ply={ply} jump={jump} it={it}/>
      <div className="review-navigation">
        <button className="quiet-button" disabled={ply === 0} onClick={() => jump(ply - 1)} aria-label={it ? 'Mossa precedente' : 'Previous move'}>◀</button>
        <button className="quiet-button" disabled={!previousKey} onClick={() => previousKey && jump(previousKey.ply)}>{it ? 'Chiave ‹' : '‹ Key'}</button>
        <button className="quiet-button" disabled={!nextKey} onClick={() => nextKey && jump(nextKey.ply)}>{it ? 'Chiave ›' : 'Key ›'}</button>
        <button className="quiet-button" disabled={ply >= review.points.length - 1} onClick={() => jump(ply + 1)} aria-label={it ? 'Mossa successiva' : 'Next move'}>▶</button>
      </div>
      <div className="review-move-list" ref={moveList} aria-label={it ? 'Mosse della revisione' : 'Review moves'}>
        {review.points.map(p => <button key={p.ply} aria-current={p.ply === ply ? 'true' : undefined} onClick={() => jump(p.ply)}>
          <span>{p.ply ? Math.ceil(p.ply / 2) + (p.ply % 2 ? '. ' : '… ') + p.san : '0'}</span>
          {p.classification && <small className={'class-' + p.classification}>{labels[p.classification]?.[it ? 0 : 1] ?? p.classification}</small>}
        </button>)}
      </div>
      <div className="review-detail">
        <strong>{point?.san ?? (it ? 'Posizione iniziale' : 'Initial position')} <span className="muted">{point ? score(point.evaluation) : ''}</span></strong>
        {ply > 0 && review.points[ply - 1] && point && <p className="muted">{it ? 'Prima' : 'Before'} {score(review.points[ply - 1].evaluation)} → {it ? 'Dopo' : 'After'} {score(point.evaluation)}</p>}
        {point?.classification && <p>{labels[point.classification]?.[it ? 0 : 1] ?? point.classification}{point.loss !== null ? ` · ${point.loss} cp` : ''}</p>}
        {point?.classification && explanations[point.classification] && <p className="muted">{explanations[point.classification][it ? 0 : 1]}</p>}
        {!!point?.bestLine.length && <p className="muted">{it ? 'Variante migliore' : 'Best line'} · {point.bestLine.join(' ')}</p>}
        {bestUci && <button className="quiet-button" onClick={() => tryAlternative(ply - 1, bestUci)}>{it ? 'Prova la prima scelta sulla scacchiera' : 'Try the top move on the board'}</button>}
        <p className="muted">{review.engine} · {it ? 'profondità' : 'depth'} {review.depth}</p>
        <button className="quiet-button" onClick={() => void exportPdf()}>{it ? 'Esporta report PDF' : 'Export PDF report'}</button>
      </div></>}
  </div>
}
