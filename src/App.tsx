import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { AccessScreen, Mark, type Profile } from './AccessScreen'
import { ChessPiece, type PieceStyle } from './ChessPiece'
import { MoveBadge } from './MoveBadge'
import { playMoveSound, type MoveSound } from './moveSound'
import './App.css'

const ReviewPanel = lazy(() => import('./ReviewPanel').then(module => ({ default: module.ReviewPanel })))
const Statistics = lazy(() => import('./Statistics'))
const Training = lazy(() => import('./Training'))
const OpeningExplorer = lazy(() => import('./OpeningExplorer'))
const DataSettings = lazy(() => import('./DataSettings'))

type Language = 'it' | 'en'
type Theme = 'obsidian' | 'snow' | 'midnight' | 'glass' | 'geometry' | 'ocean' | 'sunset' | 'forest' | 'aurora' | 'copper' | 'lavender'
interface PositionState { fen: string; turn: 'white' | 'black'; legalMoves: string[] }
interface GameSummary { id: number; event: string | null; gameDate: string | null; white: string; black: string; result: string; moveCount: number }
interface GameMove { ply: number; san: string; fenAfter: string }
interface GameDetail extends Omit<GameSummary, 'moveCount'> { startingFen: string; moves: GameMove[] }
interface VariationMove extends GameMove { uci: string }
interface GameVariation { id: number; startPly: number; moves: VariationMove[]; annotation: string }
interface ImportResult { imported: number; duplicates: number; gameIds: number[] }
interface PlayedMove { san: string; position: PositionState }
interface ReviewMarks { gameId: number; points: { ply: number; san: string | null; classification: string | null }[] }
interface LichessGame { id: string; createdAt: number; speed: string; white: string; black: string; result: string; pgn: string }
interface SyncPreferences { enabled: boolean; autoReview: boolean; minutes: number }
interface SyncResources { recommendedThreads: number; recommendedHash: number; critical: boolean }
const defaultSync: SyncPreferences = { enabled: false, autoReview: false, minutes: 30 }
interface AppearancePrefs { colors: { accent: string; light: string; dark: string } | null; motion: boolean; pieces: PieceStyle; sound: MoveSound }
const defaultAppearance: AppearancePrefs = { colors: null, motion: true, pieces: 'staunton', sound: 'wood' }

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const themes: [Theme, string][] = [['obsidian','Obsidian'],['snow','Snow'],['midnight','Midnight'],['glass','Liquid Glass'],['geometry','Geometry Dash'],['ocean','Ocean'],['sunset','Sunset'],['forest','Forest'],['aurora','Aurora'],['copper','Copper'],['lavender','Lavender']]
function parseFen(fen: string) {
  return fen.split(' ')[0].split('/').flatMap(row => [...row].flatMap(c => /\d/.test(c) ? Array<string | null>(Number(c)).fill(null) : [c]))
}
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file) })
}

export default function App() {
  const [language, setLanguage] = useState<Language>('it')
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('chesslab-theme') as Theme) || 'obsidian')
  const [appearance, setAppearance] = useState<AppearancePrefs>(defaultAppearance)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [view, setView] = useState<'board' | 'library' | 'lichess' | 'statistics' | 'training' | 'openings'>('board')
  const [panel, setPanel] = useState<'moves' | 'review'>('moves')
  const [modal, setModal] = useState<'import' | 'settings' | 'profile' | null>(null)
  const [settingsTab, setSettingsTab] = useState<'appearance' | 'general' | 'account' | 'sync' | 'data'>('appearance')
  const [games, setGames] = useState<GameSummary[]>([])
  const [lichessGames, setLichessGames] = useState<LichessGame[]>([])
  const [lichessError, setLichessError] = useState('')
  const [lichessLoaded, setLichessLoaded] = useState(false)
  const [syncPrefs, setSyncPrefs] = useState<SyncPreferences>(defaultSync)
  const [syncStatus, setSyncStatus] = useState('')
  const [syncing, setSyncing] = useState(false)
  const syncLock = useRef(false)
  const syncReview = useRef(false)
  const syncGeneration = useRef(0)
  const [remoteColor, setRemoteColor] = useState<'all' | 'white' | 'black'>('all')
  const [remoteSpeed, setRemoteSpeed] = useState('all')
  const [remoteResult, setRemoteResult] = useState('all')
  const [remoteFrom, setRemoteFrom] = useState('')
  const [game, setGame] = useState<GameDetail | null>(null)
  const [reviewMarks, setReviewMarks] = useState<ReviewMarks | null>(null)
  const [ply, setPly] = useState(0)
  const [line, setLine] = useState<Array<{ san: string; fen: string; uci: string }>>([])
  const [lineCursor, setLineCursor] = useState(0)
  const [variations, setVariations] = useState<GameVariation[]>([])
  const [selectedVariation, setSelectedVariation] = useState<number | null>(null)
  const [variationAnnotation, setVariationAnnotation] = useState('')
  const [flipped, setFlipped] = useState(false)
  const [ghost, setGhost] = useState<{ piece: string; x: number; y: number; size: number } | null>(null)
  const ghostElement = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; from: string; piece: string; x: number; y: number; size: number; dragging: boolean } | null>(null)
  const suppressClick = useRef(false)
  const playLock = useRef(false)
  const [legalState, setLegalState] = useState<{ fen: string; moves: string[] } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [promotions, setPromotions] = useState<string[]>([])
  const [pgn, setPgn] = useState('')
  const [sourceName, setSourceName] = useState('clipboard.pgn')
  const [months, setMonths] = useState<string[]>([])
  const [month, setMonth] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [profileAvatar, setProfileAvatar] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const it = language === 'it'
  const ownerKey = profile ? (profile.provider === 'guest' ? 'guest' : profile.provider + ':' + profile.id) : 'guest'
  const anchor = game ? (ply ? game.moves[ply - 1]?.fenAfter ?? game.startingFen : game.startingFen) : START
  const fen = lineCursor > 0 ? line[lineCursor - 1]?.fen ?? anchor : anchor
  const legal = legalState?.fen === fen ? legalState.moves : []
  const squares = useMemo(() => parseFen(fen), [fen])
  const moves = line.length
    ? [...(game?.moves.slice(0, ply) ?? []), ...line.map((m, i) => ({ ply: ply + i + 1, san: m.san, fenAfter: m.fen }))]
    : game?.moves ?? []
  useEffect(() => {
    let active = true
    if (game && profile) void invoke<ReviewMarks | null>('load_review', { gameId: game.id })
      .then(result => { if (active) setReviewMarks(result) })
      .catch(e => { if (active) setNotice(String(e)) })
    return () => { active = false }
  }, [game, profile])
  const reviewPly = ply + lineCursor
  const reviewedMove = game && reviewMarks?.gameId === game.id && reviewPly > 0
    && game.moves[reviewPly - 1]?.fenAfter === fen ? reviewMarks.points[reviewPly] : null
  const badgeSquare = reviewedMove?.san
    ? /^O-O-O/.test(reviewedMove.san) ? 'c' + (fen.split(' ')[1] === 'w' ? '8' : '1')
      : /^O-O/.test(reviewedMove.san) ? 'g' + (fen.split(' ')[1] === 'w' ? '8' : '1')
        : reviewedMove.san.match(/([a-h][1-8])(?:=[QRBN])?[+#]?[!?]*$/)?.[1] ?? null
    : null
  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('chesslab-theme', theme) }, [theme])
  useEffect(() => {
    const root = document.documentElement
    root.dataset.motion = appearance.motion ? 'on' : 'off'
    for (const key of ['accent', 'light', 'dark'] as const) {
      if (appearance.colors) root.style.setProperty('--' + key, appearance.colors[key])
      else root.style.removeProperty('--' + key)
    }
  }, [appearance])
  useEffect(() => {
    if (!profile) return
    let active = true
    void invoke<GameSummary[]>('list_games').then(list => { if (active) setGames(list) }).catch(e => { if (active) setNotice(String(e)) })
    return () => { active = false }
  }, [profile, ownerKey])
  useEffect(() => {
    let active = true
    if (profile) void invoke<PositionState>('position_state', { fen }).then(p => { if (active) setLegalState({ fen, moves: p.legalMoves }) }).catch(e => { if (active) setNotice(String(e)) })
    return () => { active = false }
  }, [fen, profile])
  async function syncLichess() {
    if (!profile || profile.provider !== 'lichess' || syncLock.current) return
    const generation = syncGeneration.current
    syncLock.current = true; setSyncing(true); setSyncStatus('')
    let imported = 0, skipped = 0, reviewed = 0
    try {
      const recent = await invoke<LichessGame[]>('lichess_games', { username: profile.username })
      const newIds: number[] = []
      for (const remote of recent) {
        if (generation !== syncGeneration.current) return
        try {
          const result = await invoke<ImportResult>('import_pgn', { sourceName: `lichess-${remote.id}.pgn`, pgn: remote.pgn })
          imported += result.imported
          if (result.imported) newIds.push(...result.gameIds)
        } catch { skipped++ }
      }
      if (generation !== syncGeneration.current) return
      setGames(await invoke<GameSummary[]>('list_games'))
      const queueKey = 'chesslab-review-queue-' + ownerKey
      let pending: number[] = []
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(queueKey) || '[]')
        if (Array.isArray(saved)) pending = saved.filter((id): id is number => Number.isSafeInteger(id) && id > 0)
      } catch { /* An invalid local queue can be rebuilt from future imports. */ }
      if (syncPrefs.autoReview) {
        pending = [...new Set([...pending, ...newIds])]
        localStorage.setItem(queueKey, JSON.stringify(pending))
      }
      if (syncPrefs.autoReview && pending.length) {
        const [engine, resources] = await Promise.all([
          invoke<{ name: string } | null>('engine_config'), invoke<SyncResources>('resource_status'),
        ])
        if (!engine || resources.critical) {
          setSyncStatus(it ? 'Partite importate. Revisione automatica sospesa per motore o memoria.' : 'Games imported. Automatic review paused due to engine or memory.')
          return
        }
        for (const gameId of [...pending]) {
          if (generation !== syncGeneration.current) return
          try {
            syncReview.current = true
            await invoke('run_review', { gameId, depth: 12, threads: resources.recommendedThreads, hash: resources.recommendedHash })
            reviewed++
            pending = pending.filter(id => id !== gameId)
            localStorage.setItem(queueKey, JSON.stringify(pending))
          } catch { skipped++; break } finally { syncReview.current = false }
        }
      }
      if (generation === syncGeneration.current) setSyncStatus(it ? `${imported} nuove, ${reviewed} revisionate, ${skipped} saltate.` : `${imported} new, ${reviewed} reviewed, ${skipped} skipped.`)
    } catch (e) { if (generation === syncGeneration.current) setSyncStatus(String(e)) }
    finally { syncLock.current = false; setSyncing(false) }
  }
  const scheduledSync = useEffectEvent(() => { void syncLichess() })
  useEffect(() => {
    if (profile?.provider !== 'lichess' || !syncPrefs.enabled) return
    const timer = window.setInterval(() => scheduledSync(), syncPrefs.minutes * 60_000)
    return () => window.clearInterval(timer)
  }, [profile, syncPrefs])
  async function refresh() { setGames(await invoke<GameSummary[]>('list_games')) }
  async function browseLichess() {
    if (!profile || profile.provider !== 'lichess' || busy) return
    setModal(null); setView('lichess'); setNotice(''); setLichessError(''); setBusy(true)
    try { setLichessGames(await invoke<LichessGame[]>('lichess_games', { username: profile.username })); setLichessLoaded(true) }
    catch (e) { setLichessError(String(e)); setLichessLoaded(false) }
    finally { setBusy(false) }
  }
  async function openLichessGame(remote: LichessGame) {
    if (busy) return
    setBusy(true); setNotice('')
    try {
      const result = await invoke<ImportResult>('import_pgn', { sourceName: `lichess-${remote.id}.pgn`, pgn: remote.pgn })
      await refresh()
      if (result.gameIds.length) await openGame(result.gameIds[0])
      else setNotice(it ? 'Partita già presente nella libreria.' : 'Game already in your library.')
    } catch (e) { setNotice(String(e)) } finally { setBusy(false) }
  }
  async function openGame(id: number) {
    try {
      const loaded = await invoke<GameDetail>('load_game', { id })
      const savedVariations = await invoke<GameVariation[]>('list_variations', { gameId: id })
      setGame(loaded); setVariations(savedVariations); setSelectedVariation(null); setVariationAnnotation('')
      setPly(0); setLine([]); setLineCursor(0); setSelected(null); setView('board'); setModal(null); setNotice('')
    }
    catch (e) { setNotice(String(e)) }
  }
  async function importPgn() {
    if (!pgn.trim()) return
    setBusy(true); setNotice('')
    try {
      const result = await invoke<ImportResult>('import_pgn', { sourceName, pgn: pgn.trim() })
      await refresh()
      if (result.gameIds.length) await openGame(result.gameIds[0])
      setModal(null); setPgn(''); setNotice(it ? `${result.imported} importate, ${result.duplicates} duplicati.` : `${result.imported} imported, ${result.duplicates} duplicates.`)
    } catch (e) { setNotice(String(e)) } finally { setBusy(false) }
  }
  async function loadFile(file?: File) {
    if (!file) return
    if (file.size > 20 * 1024 * 1024) { setNotice(it ? 'Il PGN supera 20 MB.' : 'PGN exceeds 20 MB.'); return }
    try { setPgn(await file.text()); setSourceName(file.name); setNotice('') } catch (e) { setNotice(String(e)) }
  }
  async function remoteImport() {
    if (!profile) return
    setBusy(true); setNotice('')
    try {
      const text = await invoke<string>('online_pgn', { provider: profile.provider, username: profile.username, month: month || null })
      setPgn(text); setSourceName(profile.provider + '.pgn')
      if (!text.trim()) setNotice(it ? 'Nessuna partita trovata.' : 'No games found.')
    } catch (e) { setNotice(String(e)) } finally { setBusy(false) }
  }
  async function showImport() {
    setNotice(''); setModal('import')
    if (profile?.provider === 'chesscom-public') {
      try { const list = await invoke<string[]>('chesscom_months', { username: profile.username }); setMonths(list); setMonth(list[0] || '') }
      catch (e) { setNotice(String(e)) }
    }
  }
  async function play(uci: string) {
    if (playLock.current) return
    playLock.current = true
    try {
      const p = await invoke<PlayedMove>('play_uci_move', { fen, uci })
      setLine(l => [...l.slice(0, lineCursor), { san: p.san, fen: p.position.fen, uci }])
      setLineCursor(lineCursor + 1); setSelected(null); setPromotions([])
      setSelectedVariation(null); setVariationAnnotation('')
      playMoveSound(appearance.sound)
    }
    catch (e) { setNotice(String(e)) }
    finally { playLock.current = false }
  }
  async function tryAlternative(beforePly: number, uci: string) {
    if (!game || playLock.current || beforePly < 0 || beforePly >= game.moves.length) return
    const beforeFen = beforePly ? game.moves[beforePly - 1].fenAfter : game.startingFen
    playLock.current = true
    try {
      const p = await invoke<PlayedMove>('play_uci_move', { fen: beforeFen, uci })
      setPly(beforePly); setLine([{ san: p.san, fen: p.position.fen, uci }]); setLineCursor(1)
      setSelectedVariation(null); setVariationAnnotation('')
      setSelected(null); setPromotions([]); playMoveSound(appearance.sound)
    } catch (e) { setNotice(String(e)) }
    finally { playLock.current = false }
  }
  function moveBetween(from: string, to: string) {
    const matches = legal.filter(m => m.slice(0, 2) === from && m.slice(2, 4) === to)
    if (matches.length > 1) setPromotions(matches)
    else if (matches.length === 1) void play(matches[0])
  }
  function clickSquare(s: string) {
    const from = legal.some(m => m.slice(0, 2) === s)
    if (!selected || selected === s) { setSelected(from && selected !== s ? s : null); return }
    if (legal.some(m => m.slice(0, 2) === selected && m.slice(2, 4) === s)) moveBetween(selected, s)
    else setSelected(from ? s : null)
  }
  function jump(n: number) {
    if (line.length && n >= ply && n <= ply + line.length) setLineCursor(n - ply)
    else {
      setPly(Math.max(0, Math.min(game?.moves.length ?? 0, n))); setLine([]); setLineCursor(0)
      setSelectedVariation(null); setVariationAnnotation('')
    }
    setSelected(null); setPromotions([])
  }
  function returnToGame() {
    setLine([]); setLineCursor(0); setSelected(null); setPromotions([])
    setSelectedVariation(null); setVariationAnnotation('')
  }
  function newBoard() {
    setGame(null); setVariations([]); setPly(0); returnToGame(); setPanel('moves')
  }
  function openVariation(variation: GameVariation) {
    setPly(variation.startPly)
    setLine(variation.moves.map(move => ({ san: move.san, fen: move.fenAfter, uci: move.uci })))
    setLineCursor(variation.moves.length)
    setSelectedVariation(variation.id)
    setVariationAnnotation(variation.annotation)
    setSelected(null); setPromotions([])
  }
  async function saveVariation() {
    if (!game || !line.length) return
    try {
      const variation = await invoke<GameVariation>('save_variation', {
        gameId: game.id, startPly: ply, moves: line.map(move => move.uci), annotation: variationAnnotation,
      })
      setVariations(current => [...current.filter(item => item.id !== variation.id), variation])
      setSelectedVariation(variation.id); setVariationAnnotation(variation.annotation)
      setNotice(it ? 'Variante salvata.' : 'Variation saved.')
    } catch (e) { setNotice(String(e)) }
  }
  async function saveVariationAnnotation() {
    if (selectedVariation === null) return
    try {
      await invoke('update_variation_annotation', { variationId: selectedVariation, annotation: variationAnnotation })
      setVariations(current => current.map(item => item.id === selectedVariation ? { ...item, annotation: variationAnnotation } : item))
      setNotice(it ? 'Annotazione salvata.' : 'Annotation saved.')
    } catch (e) { setNotice(String(e)) }
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target
      if (!profile || view !== 'board' || modal || e.altKey || e.ctrlKey || e.metaKey || (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]'))) return
      const current = ply + lineCursor
      const end = line.length ? ply + line.length : game?.moves.length ?? 0
      const next = e.key === 'ArrowLeft' ? current - 1 : e.key === 'ArrowRight' ? current + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? end : null
      if (next !== null) { e.preventDefault(); jump(Math.max(0, Math.min(end, next))) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  function pointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const square = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-square]')
    const from = square?.dataset.square, piece = square?.dataset.piece
    if (!square || !from || !piece || !legal.some(m => m.slice(0, 2) === from)) return
    drag.current = { id: e.pointerId, from, piece, x: e.clientX, y: e.clientY, size: square.getBoundingClientRect().width, dragging: false }
    square.setPointerCapture(e.pointerId)
  }
  function pointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.dragging && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      d.dragging = true; setSelected(d.from); setGhost({ piece: d.piece, x: e.clientX, y: e.clientY, size: d.size })
    }
    if (d.dragging && ghostElement.current) {
      ghostElement.current.style.left = e.clientX + 'px'; ghostElement.current.style.top = e.clientY + 'px'
    }
  }
  function pointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (d.dragging) {
      suppressClick.current = true
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-square]')?.dataset.square
      if (to) moveBetween(d.from, to)
      setTimeout(() => { suppressClick.current = false }, 0)
    }
    drag.current = null; setGhost(null)
  }
  async function changeAvatar(file?: File) {
    if (!file || !profile) return
    if (!file.type.startsWith('image/') || file.size > 1024 * 1024) { setNotice(it ? 'Scegli un’immagine fino a 1 MB.' : 'Choose an image up to 1 MB.'); return }
    try { const data = await readImage(file); localStorage.setItem('chesslab-avatar-' + profile.provider + '-' + profile.id, data); setProfileAvatar(data) }
    catch (e) { setNotice(String(e)) }
  }
  async function signOut() {
    syncGeneration.current++
    try { await invoke('cancel_review') } catch { /* sign-out still clears the session */ }
    try { await invoke('clear_online_session') } catch (e) { setNotice(String(e)); return }
    setProfile(null); setGame(null); setVariations([]); setSelectedVariation(null); setVariationAnnotation(''); setPly(0); setLine([]); setLineCursor(0); setGames([]); setLichessGames([]); setLichessLoaded(false); setLichessError(''); setModal(null); setView('board'); setNotice(''); setSyncStatus('')
  }
  function changeAppearance(value: AppearancePrefs) {
    setAppearance(value); localStorage.setItem('chesslab-appearance-' + ownerKey, JSON.stringify(value))
  }
  function defaultColors() {
    const css = getComputedStyle(document.documentElement)
    return { accent: css.getPropertyValue('--accent').trim(), light: css.getPropertyValue('--light').trim(), dark: css.getPropertyValue('--dark').trim() }
  }
  function changeTheme(value: Theme) {
    setTheme(value); localStorage.setItem('chesslab-theme-' + ownerKey, value)
    if (appearance.colors) changeAppearance({ ...appearance, colors: null })
  }
  function changeLanguage(value: Language) { setLanguage(value); localStorage.setItem('chesslab-language-' + ownerKey, value) }
  function changeSync(value: SyncPreferences) {
    setSyncPrefs(value)
    localStorage.setItem('chesslab-sync-' + ownerKey, JSON.stringify(value))
  }
  async function stopSync() {
    syncGeneration.current++
    if (syncPrefs.enabled) changeSync({ ...syncPrefs, enabled: false })
    if (syncReview.current) { try { await invoke('cancel_review') } catch (e) { setSyncStatus(String(e)) } }
    setSyncStatus(it ? 'Arresto della sincronizzazione richiesto.' : 'Synchronization stop requested.')
  }
  function enterProfile(next: Profile) {
    const key = next.provider === 'guest' ? 'guest' : next.provider + ':' + next.id
    try {
      const saved = JSON.parse(localStorage.getItem('chesslab-appearance-' + key) || 'null') as AppearancePrefs | null
      const validColors = saved?.colors && Object.values(saved.colors).every(c => /^#[0-9a-f]{6}$/i.test(c))
      setAppearance(saved ? { colors: validColors ? saved.colors : null, motion: saved.motion !== false, pieces: ['neo','merida','wood','minimal','glass','classic','solid','staunton','geometric'].includes(saved.pieces) ? saved.pieces : 'neo', sound: ['wood','soft','digital','off'].includes(saved.sound) ? saved.sound : 'wood' } : defaultAppearance)
    } catch { setAppearance(defaultAppearance) }
    syncGeneration.current++
    try {
      const savedSync = JSON.parse(localStorage.getItem('chesslab-sync-' + key) || 'null') as SyncPreferences | null
      setSyncPrefs(savedSync && [15, 30, 60].includes(savedSync.minutes)
        ? { enabled: savedSync.enabled === true, autoReview: savedSync.autoReview === true, minutes: savedSync.minutes } : defaultSync)
    } catch { setSyncPrefs(defaultSync) }
    const saved = localStorage.getItem('chesslab-theme-' + key) as Theme | null
    setTheme(saved && themes.some(([id]) => id === saved) ? saved : 'obsidian')
    const savedLanguage = localStorage.getItem('chesslab-language-' + key)
    if (savedLanguage === 'it' || savedLanguage === 'en') setLanguage(savedLanguage)
    setProfileAvatar(localStorage.getItem('chesslab-avatar-' + next.provider + '-' + next.id) || next.avatar)
    setProfile(next)
  }
  const visibleLichess = lichessGames.filter(g => {
    const white = g.white.toLowerCase() === profile?.username.toLowerCase()
    const result = g.result === '1/2-1/2' ? 'draw' : g.result === '*' ? 'other'
      : (g.result === '1-0') === white ? 'win' : 'loss'
    return (remoteColor === 'all' || (remoteColor === 'white') === white)
      && (remoteSpeed === 'all' || g.speed === remoteSpeed)
      && (remoteResult === 'all' || result === remoteResult)
      && (!remoteFrom || g.createdAt >= Date.parse(remoteFrom))
  })
  if (!profile) return <AccessScreen language={language} onEnter={enterProfile}/>
  return <main className="app-shell">
    <header className="topbar"><div className="brand"><span className="brand-icon"><Mark/></span><span className="brand-wordmark"><strong>ChessLab</strong><small>{it ? 'STUDIO SCACCHI LOCALE' : 'LOCAL CHESS STUDIO'}</small></span></div>
      <nav className="tabs" aria-label={it ? 'Sezioni principali' : 'Main sections'}><button aria-current={view === 'board' ? 'page' : undefined} className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}>{it ? 'Analisi' : 'Analysis'}</button><button aria-current={view === 'library' || view === 'lichess' ? 'page' : undefined} className={view === 'library' || view === 'lichess' ? 'active' : ''} onClick={() => setView('library')}>{it ? 'Libreria' : 'Library'}</button><button aria-current={view === 'training' ? 'page' : undefined} className={view === 'training' ? 'active' : ''} onClick={() => setView('training')}>{it ? 'Allenamento' : 'Training'}</button><button aria-current={view === 'openings' ? 'page' : undefined} className={view === 'openings' ? 'active' : ''} onClick={() => setView('openings')}>{it ? 'Aperture' : 'Openings'}</button><button aria-current={view === 'statistics' ? 'page' : undefined} className={view === 'statistics' ? 'active' : ''} onClick={() => setView('statistics')}>{it ? 'Statistiche' : 'Statistics'}</button></nav>
      <div className="top-actions"><button className="primary-button" onClick={() => void showImport()}>+ {it ? 'Importa PGN' : 'Import PGN'}</button></div>
    </header>
    <section className="desktop-workspace">
      {view === 'board' ? <div className="analysis-layout">
        <article className="board-area"><div className="board-frame"><div className="board" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { drag.current = null; setGhost(null) }}>{Array.from({ length: 64 }, (_, displayIndex) => {
          const i = flipped ? 63 - displayIndex : displayIndex
          const piece = squares[i]
          const s = String.fromCharCode(97 + i % 8) + (8 - Math.floor(i / 8))
          const target = selected && legal.some(m => m.slice(0, 2) === selected && m.slice(2, 4) === s)
          return <button key={s} data-square={s} data-piece={piece ?? undefined} aria-label={s + (piece ? ' ' + piece : '')} className={`square ${(i % 8 + Math.floor(i / 8)) % 2 ? 'dark' : 'light'} ${selected === s ? 'selected' : ''} ${target ? 'target' : ''}`} onClick={() => { if (!suppressClick.current) clickSquare(s) }}>
            {piece && <ChessPiece piece={piece} style={appearance.pieces}/ >}{s === badgeSquare && reviewedMove?.classification && <MoveBadge classification={reviewedMove.classification} it={it}/ >}{displayIndex >= 56 && <small className="file-label">{s[0]}</small>}{displayIndex % 8 === 0 && <small className="rank-label">{s[1]}</small>}
          </button>
        })}</div>{promotions.length > 0 && <div className="promotion">{promotions.map(m => <button key={m} onClick={() => void play(m)}><ChessPiece piece={fen.split(' ')[1] === 'w' ? m.slice(-1).toUpperCase() : m.slice(-1)} style={appearance.pieces}/></button>)}</div>}</div>
          {ghost && <div ref={ghostElement} className="drag-piece" style={{ left: ghost.x, top: ghost.y, width: ghost.size, height: ghost.size }}><ChessPiece piece={ghost.piece} style={appearance.pieces}/></div>}
        </article>
        <aside className="analysis-panel"><div className="panel-title"><p className="eyebrow">{it ? 'Posizione' : 'Position'}</p><h1>{game ? `${game.white} — ${game.black}` : (it ? 'Scacchiera libera' : 'Free board')}</h1><p className="muted">{fen.split(' ')[1] === 'w' ? (it ? 'Tocca al bianco' : 'White to move') : (it ? 'Tocca al nero' : 'Black to move')}</p></div>
          <div className="analysis-tabs"><button className={panel === 'moves' ? 'active' : ''} onClick={() => setPanel('moves')}>{it ? 'Mosse' : 'Moves'}</button><button className={panel === 'review' ? 'active' : ''} onClick={() => setPanel('review')}>Game Review</button></div>
          {panel === 'review' ? <Suspense fallback={<p className="muted">{it ? 'Caricamento…' : 'Loading…'}</p>}><ReviewPanel key={game?.id ?? 'free'} gameId={game?.id ?? null} fen={fen} ply={ply} onReviewed={setReviewMarks} jump={n => { setPly(Math.max(0, Math.min(game?.moves.length ?? 0, n))); setLine([]); setLineCursor(0); setSelected(null); setPromotions([]) }} tryAlternative={(n, uci) => void tryAlternative(n, uci)} it={it}/></Suspense> :
          <div className="history"><div className="history-head"><strong>{it ? 'Cronologia' : 'Move history'}</strong><span>{moves.length}</span></div>
            <div className="move-list">{moves.length ? moves.map((m, i) => <button key={i} className={m.ply === ply + lineCursor ? 'current' : ''} onClick={() => jump(m.ply)}>{Math.ceil(m.ply / 2)}{m.ply % 2 ? '.' : '…'} {m.san}</button>) : <p className="muted">{it ? 'Seleziona un pezzo o apri una partita dalla libreria.' : 'Select a piece or open a game from the library.'}</p>}</div>
              {game && <section className="variation-panel">
                <strong>{it ? 'Varianti salvate' : 'Saved variations'}</strong>
                {variations.map(variation => <button key={variation.id} className={selectedVariation === variation.id ? 'selected-variation' : ''} onClick={() => openVariation(variation)}>
                  {Math.ceil((variation.startPly + 1) / 2)}{(variation.startPly + 1) % 2 ? '.' : '…'} {variation.moves.map(move => move.san).join(' ')}
                </button>)}
                {line.length > 0 && <button className="quiet-button" onClick={() => void saveVariation()}>{it ? 'Salva variante' : 'Save variation'}</button>}
                {(line.length > 0 || selectedVariation !== null) && <label>
                  {it ? 'Annotazione' : 'Annotation'}
                  <textarea value={variationAnnotation} maxLength={2000} onChange={event => setVariationAnnotation(event.target.value)} rows={2}/>
                </label>}
                {selectedVariation !== null && <button className="quiet-button" onClick={() => void saveVariationAnnotation()}>{it ? 'Salva annotazione' : 'Save annotation'}</button>}
              </section>}
            <div className="move-controls"><button onClick={() => jump(0)} aria-label="First">|◀</button><button onClick={() => jump(ply + lineCursor - 1)} aria-label="Previous">◀</button><button onClick={() => jump(ply + lineCursor + 1)} aria-label="Next">▶</button><button onClick={() => jump(moves.length)} aria-label="Last">▶|</button></div>
          </div>}
          <div className="panel-foot">
            {game && line.length > 0 && <button className="quiet-button" onClick={returnToGame}>{it ? 'Torna alla partita' : 'Return to game'}</button>}
            <button className="quiet-button" onClick={() => setView('library')}>{it ? 'Scegli partita' : 'Choose game'}</button>
            <button className="quiet-button" onClick={newBoard}>{it ? 'Nuova scacchiera' : 'New board'}</button>
            <button className="quiet-button" onClick={() => setFlipped(v => !v)}>{it ? 'Gira scacchiera' : 'Flip board'}</button>
          </div>
        </aside>
      </div> : view === 'training' ? <Suspense fallback={<p className="muted">{it ? 'Caricamento…' : 'Loading…'}</p>}><Training it={it} openGame={id => void openGame(id)}/></Suspense> : view === 'openings' ? <Suspense fallback={<p className="muted">{it ? 'Caricamento…' : 'Loading…'}</p>}><OpeningExplorer it={it}/></Suspense> : view === 'statistics' ? <Suspense fallback={<p className="muted">{it ? 'Caricamento…' : 'Loading…'}</p>}><Statistics it={it} openGame={id => void openGame(id)}/></Suspense> : view === 'lichess' ? <div className="library-view">
        <div className="library-head"><div><p className="eyebrow">Lichess · {profile.username}</p><h1>{it ? 'Le tue partite' : 'Your games'}</h1></div>
          <div className="dialog-actions"><button className="quiet-button" onClick={() => setView('library')}>{it ? 'Libreria' : 'Library'}</button><button className="quiet-button" disabled={busy} onClick={() => void browseLichess()}>{it ? 'Aggiorna' : 'Refresh'}</button></div></div>
        <div className="stats-filters">
          <label>{it ? 'Colore' : 'Color'}<select value={remoteColor} onChange={e => setRemoteColor(e.target.value as typeof remoteColor)}><option value="all">{it ? 'Tutti' : 'All'}</option><option value="white">{it ? 'Bianco' : 'White'}</option><option value="black">{it ? 'Nero' : 'Black'}</option></select></label>
          <label>{it ? 'Modalità' : 'Speed'}<select value={remoteSpeed} onChange={e => setRemoteSpeed(e.target.value)}><option value="all">{it ? 'Tutte' : 'All'}</option>{['ultraBullet','bullet','blitz','rapid','classical','correspondence'].map(s => <option key={s}>{s}</option>)}</select></label>
          <label>{it ? 'Risultato' : 'Result'}<select value={remoteResult} onChange={e => setRemoteResult(e.target.value)}><option value="all">{it ? 'Tutti' : 'All'}</option><option value="win">{it ? 'Vittoria' : 'Win'}</option><option value="loss">{it ? 'Sconfitta' : 'Loss'}</option><option value="draw">{it ? 'Patta' : 'Draw'}</option><option value="other">{it ? 'Altro' : 'Other'}</option></select></label>
          <label>{it ? 'Dal (UTC)' : 'From (UTC)'}<input type="date" value={remoteFrom} onChange={e => setRemoteFrom(e.target.value)}/></label>
        </div>
        <div className="library-list">{busy ? <p className="muted" role="status">{it ? 'Caricamento…' : 'Loading…'}</p> : lichessError ? <p className="form-message" role="alert">{lichessError}</p> : lichessLoaded && !visibleLichess.length ? <p className="muted">{it ? 'Nessuna partita corrisponde ai filtri.' : 'No games match the filters.'}</p> : visibleLichess.map(g => <button className="game-row" key={g.id} onClick={() => void openLichessGame(g)}>
          <span><strong>{g.white} — {g.black}</strong><small>{new Date(g.createdAt).toLocaleDateString(it ? 'it-IT' : 'en-US')} · {g.speed}</small></span><b>{g.result}</b><span>›</span></button>)}</div>
        <p className="muted">{it ? 'Ultime 50 partite. Selezionane una per aprirla sulla scacchiera.' : 'Latest 50 games. Select one to open it on the board.'}</p>
      </div> : <div className="library-view"><div className="library-head"><div><p className="eyebrow">{it ? 'Archivio locale' : 'Local archive'}</p><h1>{it ? 'Libreria partite' : 'Game library'}</h1></div><span className="muted">{games.length} {it ? 'partite' : 'games'}</span></div>
        {profile.provider === 'lichess' && <button className="quiet-button" disabled={busy} onClick={() => void browseLichess()}>{it ? 'Sfoglia le tue partite Lichess' : 'Browse your Lichess games'}</button>}
        <div className="library-list">{games.length ? games.map(g => <button className="game-row" key={g.id} onClick={() => void openGame(g.id)}><span><strong>{g.white} — {g.black}</strong><small>{g.event || (it ? 'Partita' : 'Game')} · {g.gameDate || '—'} · {g.moveCount} {it ? 'semimosse' : 'plies'}</small></span><b>{g.result}</b><span>›</span></button>) : <p className="muted">{it ? 'Importa una partita per iniziare.' : 'Import a game to begin.'}</p>}</div></div>}
    </section>
    {notice && !modal && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
    <div className="account-dock">
      <button className="account-summary" onClick={() => { setNotice(''); setModal('profile') }}>
        <span className={`avatar ${profile.provider === 'guest' ? 'guest-avatar' : ''}`}>{profileAvatar ? <img src={profileAvatar} alt=""/> : profile.username.slice(0, 1).toUpperCase()}</span>
        <span className="account-name"><strong>{profile.provider === 'guest' ? (it ? 'Ospite' : 'Guest') : profile.username}</strong><small>{profile.provider === 'guest' ? (it ? 'Sessione ospite' : 'Guest session') : (it ? 'Connesso' : 'Connected')}</small></span>
      </button>
      <button className="gear-button" aria-label={it ? 'Impostazioni utente' : 'User settings'} title={it ? 'Impostazioni utente' : 'User settings'} onClick={() => { setNotice(''); setSettingsTab('appearance'); setModal('settings') }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M9.5 3h5l.6 2.4 2 .9 2.1-1.3 2.5 4.3-1.8 1.7v2l1.8 1.7-2.5 4.3-2.1-1.3-2 .9-.6 2.4h-5l-.6-2.4-2-.9-2.1 1.3-2.5-4.3 1.8-1.7v-2L2.3 9.3 4.8 5l2.1 1.3 2-.9z"/><circle cx="12" cy="12" r="3"/></svg>
      </button>
    </div>
    {modal && <div className="modal-backdrop" onMouseDown={e => { if (!busy && e.target === e.currentTarget) { setModal(null); setNotice('') } }}><section className="dialog" role="dialog" aria-modal="true">
      <div className="dialog-head"><h2>{modal === 'import' ? (it ? 'Importa partita' : 'Import game') : modal === 'settings' ? (it ? 'Impostazioni' : 'Settings') : (it ? 'Profilo' : 'Profile')}</h2><button className="close" disabled={busy} onClick={() => { setModal(null); setNotice('') }} aria-label="Close">×</button></div>
      {modal === 'import' && <><p className="muted">{it ? 'Incolla il testo PGN o carica un file.' : 'Paste PGN text or load a file.'}</p>
        <textarea value={pgn} onChange={e => { setPgn(e.target.value); setSourceName('clipboard.pgn') }} placeholder='[Event "Game"]' spellCheck={false} aria-label="PGN"/>
        <input ref={fileInput} type="file" accept=".pgn,.txt,text/plain" hidden onChange={e => { void loadFile(e.target.files?.[0]); e.target.value = '' }}/>
        <div className="dialog-actions"><button className="quiet-button" onClick={() => fileInput.current?.click()}>{it ? 'Carica file' : 'Load file'}</button><button className="quiet-button" onClick={() => setPgn('')}>{it ? 'Svuota' : 'Clear'}</button></div>
        {profile.provider === 'lichess' || profile.provider === 'chesscom-public' ? <div className="remote-import"><strong>{profile.provider === 'lichess' ? 'Lichess' : 'Chess.com'}</strong>
          {profile.provider === 'chesscom-public' && <select value={month} onChange={e => setMonth(e.target.value)}>{months.map(m => <option key={m}>{m}</option>)}</select>}
          <button className="quiet-button" onClick={() => profile.provider === 'lichess' ? void browseLichess() : void remoteImport()} disabled={busy || (profile.provider === 'chesscom-public' && !month)}>{profile.provider === 'lichess' ? (it ? 'Sfoglia partite' : 'Browse games') : (it ? 'Scarica PGN' : 'Fetch PGN')}</button></div> : null}
        <div className="dialog-actions end"><button className="primary-button" disabled={busy || !pgn.trim()} onClick={() => void importPgn()}>{busy ? '…' : (it ? 'Importa e analizza' : 'Import and open')}</button></div></>}
      {modal === 'settings' && <><div className="settings-tabs">
        <button className={settingsTab === 'appearance' ? 'active' : ''} onClick={() => setSettingsTab('appearance')}>{it ? 'Aspetto' : 'Appearance'}</button>
        <button className={settingsTab === 'general' ? 'active' : ''} onClick={() => setSettingsTab('general')}>{it ? 'Generali' : 'General'}</button>
        <button className={settingsTab === 'account' ? 'active' : ''} onClick={() => setSettingsTab('account')}>{it ? 'Account' : 'Account'}</button>
        {profile.provider === 'lichess' && <button className={settingsTab === 'sync' ? 'active' : ''} onClick={() => setSettingsTab('sync')}>Lichess</button>}
        <button className={settingsTab === 'data' ? 'active' : ''} onClick={() => setSettingsTab('data')}>{it ? 'Dati' : 'Data'}</button>
      </div><div className="settings-fields">
        {settingsTab === 'appearance' && <>
          <label>{it ? 'Tema dell’app' : 'App theme'}<select value={theme} onChange={e => changeTheme(e.target.value as Theme)}>{themes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label className="check-label"><input type="checkbox" checked={!!appearance.colors} onChange={e => changeAppearance({ ...appearance, colors: e.target.checked ? defaultColors() : null })}/>{it ? 'Personalizza colori' : 'Customize colors'}</label>
          {appearance.colors && (['accent','light','dark'] as const).map(key => <label key={key}>{key === 'accent' ? (it ? 'Accento' : 'Accent') : key === 'light' ? (it ? 'Caselle chiare' : 'Light squares') : (it ? 'Caselle scure' : 'Dark squares')}
            <input type="color" value={appearance.colors![key]} onChange={e => changeAppearance({ ...appearance, colors: { ...appearance.colors!, [key]: e.target.value } })}/></label>)}
          <label>{it ? 'Stile pezzi' : 'Piece style'}<select value={appearance.pieces} onChange={e => changeAppearance({ ...appearance, pieces: e.target.value as AppearancePrefs['pieces'] })}><option value="neo">Neo (Chess.com)</option><option value="merida">Classic / Merida</option><option value="wood">Wood / Vintage</option><option value="minimal">Minimal / Flat</option><option value="glass">Glass / Dark</option><option value="staunton">Staunton</option><option value="geometric">{it ? 'Geometrico' : 'Geometric'}</option><option value="classic">{it ? 'Classico' : 'Classic'}</option><option value="solid">{it ? 'Pieno' : 'Solid'}</option></select></label>
          <label>{it ? 'Suono delle mosse' : 'Move sound'}<select value={appearance.sound} onChange={e => { const sound = e.target.value as MoveSound; changeAppearance({ ...appearance, sound }); playMoveSound(sound) }}><option value="wood">{it ? 'Legno' : 'Wood'}</option><option value="soft">{it ? 'Delicato' : 'Soft'}</option><option value="digital">Digital</option><option value="off">{it ? 'Nessuno' : 'Off'}</option></select></label>
          <button className="quiet-button" onClick={() => playMoveSound(appearance.sound)}>{it ? 'Ascolta suono' : 'Preview sound'}</button>
          <label className="check-label"><input type="checkbox" checked={appearance.motion} onChange={e => changeAppearance({ ...appearance, motion: e.target.checked })}/>{it ? 'Animazioni' : 'Animations'}</label>
        </>}
        {settingsTab === 'general' && <label>{it ? 'Lingua' : 'Language'}<select value={language} onChange={e => changeLanguage(e.target.value as Language)}><option value="it">Italiano</option><option value="en">English</option></select></label>}
        {settingsTab === 'account' && <><strong>{profile.username}</strong><label>{it ? 'Immagine profilo' : 'Profile image'}<input type="file" accept="image/*" onChange={e => void changeAvatar(e.target.files?.[0])}/></label>
          <button className="quiet-button" onClick={() => void signOut()}>{it ? 'Esci dal profilo' : 'Sign out'}</button></>}
        {settingsTab === 'sync' && <>
          <label className="check-label"><input type="checkbox" checked={syncPrefs.enabled} disabled={syncing} onChange={e => changeSync({ ...syncPrefs, enabled: e.target.checked })}/>{it ? 'Sincronizzazione automatica con app aperta' : 'Automatic sync while app is open'}</label>
          <label>{it ? 'Intervallo' : 'Interval'}<select disabled={syncing} value={syncPrefs.minutes} onChange={e => changeSync({ ...syncPrefs, minutes: Number(e.target.value) })}>{[15,30,60].map(n => <option key={n} value={n}>{n} min</option>)}</select></label>
          <label className="check-label"><input type="checkbox" checked={syncPrefs.autoReview} disabled={syncing} onChange={e => changeSync({ ...syncPrefs, autoReview: e.target.checked })}/>{it ? 'Revisiona automaticamente le nuove partite' : 'Automatically review new games'}</label>
          <p className="muted">{it ? 'La sincronizzazione controlla le ultime 50 partite. Le revisioni in attesa vengono riprovate alla sincronizzazione successiva.' : 'Sync checks the latest 50 games. Pending reviews are retried at the next sync.'}</p>
          {syncing ? <button className="quiet-button" onClick={() => void stopSync()}>{it ? 'Ferma sincronizzazione' : 'Stop sync'}</button>
            : <button className="quiet-button" onClick={() => void syncLichess()}>{it ? 'Sincronizza ora' : 'Sync now'}</button>}
          {syncStatus && <p role="status" className="muted">{syncStatus}</p>}
        </>}
        {settingsTab === 'data' && <Suspense fallback={<p>{it ? 'Caricamento…' : 'Loading…'}</p>}><DataSettings it={it}/></Suspense>}
      </div></>}
      {modal === 'profile' && <div className="settings-fields"><strong>{profile.username}</strong><span className="muted">{profile.provider}</span><label>{it ? 'Immagine profilo' : 'Profile image'}<input type="file" accept="image/*" onChange={e => void changeAvatar(e.target.files?.[0])}/></label>
        <button className="quiet-button" onClick={() => void signOut()}>{it ? 'Esci dal profilo' : 'Sign out'}</button></div>}
      {notice && <p className="form-message" role="status">{notice}</p>}
    </section></div>}
  </main>
}
