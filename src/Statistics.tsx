import { useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import * as echarts from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([BarChart, GridComponent, TooltipComponent, CanvasRenderer])

interface ColorStats { moves: number; scored: number; accuracySum: number; lossSum: number; mistakes: number; blunders: number }
interface GameStats { id: number; white: string; black: string; date: string | null; opening: string | null; whiteStats: ColorStats; blackStats: ColorStats }
type Color = 'all' | 'white' | 'black'
type Period = 'day' | 'month' | 'year'
const empty = (): ColorStats => ({ moves: 0, scored: 0, accuracySum: 0, lossSum: 0, mistakes: 0, blunders: 0 })
function combine(values: ColorStats[]): ColorStats {
  return values.reduce((a, b) => ({
    moves: a.moves + b.moves, scored: a.scored + b.scored, accuracySum: a.accuracySum + b.accuracySum,
    lossSum: a.lossSum + b.lossSum, mistakes: a.mistakes + b.mistakes, blunders: a.blunders + b.blunders,
  }), empty())
}
function forColor(game: GameStats, color: Color) {
  return color === 'white' ? game.whiteStats : color === 'black' ? game.blackStats : combine([game.whiteStats, game.blackStats])
}
function dateKey(date: string | null) {
  const m = date?.match(/^(\d{4})[.-](\d{2})[.-](\d{2})/)
  return m && m[2] !== '00' && m[3] !== '00' ? `${m[1]}-${m[2]}-${m[3]}` : ''
}
function accuracy(s: ColorStats) { return s.scored ? `${(s.accuracySum / s.scored).toFixed(1)}%` : '—' }

function Trend({ data, color, period }: { data: GameStats[]; color: Color; period: Period }) {
  const ref = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  useEffect(() => {
    if (!ref.current) return
    const instance = echarts.init(ref.current)
    chart.current = instance
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(ref.current)
    return () => { observer.disconnect(); instance.dispose(); chart.current = null }
  }, [])
  useEffect(() => {
    const groups = new Map<string, ColorStats[]>()
    for (const game of data) {
      const date = dateKey(game.date)
      if (!date) continue
      const key = date.slice(0, period === 'year' ? 4 : period === 'month' ? 7 : 10)
      groups.set(key, [...(groups.get(key) ?? []), forColor(game, color)])
    }
    const entries = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([key, stats]) => [key, combine(stats)] as const).filter(([, s]) => s.scored > 0)
    chart.current?.setOption({
      animation: false, grid: { left: 40, right: 12, top: 16, bottom: 32 },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: entries.map(([key]) => key), axisLabel: { color: '#89958e' } },
      yAxis: { type: 'value', min: 0, max: 100, axisLabel: { color: '#89958e', formatter: '{value}%' }, splitLine: { lineStyle: { color: '#65736b44' } } },
      series: [{ type: 'bar', data: entries.map(([, s]) => +(s.accuracySum / s.scored).toFixed(1)), itemStyle: { color: '#63bfa2' }, barMaxWidth: 40 }],
    }, true)
  }, [data, color, period])
  return <div className="stats-chart" ref={ref} role="img" aria-label="Grafico della precisione / Accuracy chart"/>
}

export default function Statistics({ it, openGame }: { it: boolean; openGame: (id: number) => void }) {
  const [rows, setRows] = useState<GameStats[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [color, setColor] = useState<Color>('all')
  const [period, setPeriod] = useState<Period>('month')
  const [opening, setOpening] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  useEffect(() => {
    let active = true
    void invoke<GameStats[]>('statistics').then(r => { if (active) setRows(r) })
      .catch(e => { if (active) setError(String(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const openings = useMemo(() => [...new Set(rows.flatMap(r => r.opening ? [r.opening] : []))].sort(), [rows])
  const filtered = useMemo(() => rows.filter(r => {
    const date = dateKey(r.date)
    return (!opening || r.opening === opening) && (!from || (date && date >= from)) && (!to || (date && date <= to))
  }), [rows, opening, from, to])
  const total = combine(filtered.map(r => forColor(r, color)))
  const compare = [first, second].map(id => filtered.find(r => String(r.id) === id))
  function metrics(s: ColorStats) {
    return <><span>{it ? 'Precisione stimata' : 'Estimated accuracy'} <b>{accuracy(s)}</b></span>
      <span>{it ? 'Errori' : 'Mistakes'} <b>{s.mistakes}</b></span><span>Blunder <b>{s.blunders}</b></span></>
  }
  return <section className="library-view stats-view">
    <div className="library-head"><div><p className="eyebrow">{it ? 'Revisioni salvate' : 'Saved reviews'}</p><h1>{it ? 'Statistiche' : 'Statistics'}</h1></div><span className="muted">{filtered.length} {it ? 'partite' : 'games'}</span></div>
    <div className="stats-scroll">
      {loading ? <p role="status">{it ? 'Caricamento…' : 'Loading…'}</p> : error ? <p role="alert" className="form-message">{error}</p> : !rows.length
        ? <p className="muted">{it ? 'Avvia una Game Review per popolare le statistiche.' : 'Run a Game Review to populate statistics.'}</p> : <>
        <div className="stats-filters">
          <label>{it ? 'Colore delle mosse' : 'Move color'}<select value={color} onChange={e => setColor(e.target.value as Color)}><option value="all">{it ? 'Entrambi' : 'Both'}</option><option value="white">{it ? 'Bianco' : 'White'}</option><option value="black">{it ? 'Nero' : 'Black'}</option></select></label>
          <label>{it ? 'Apertura' : 'Opening'}<select value={opening} onChange={e => setOpening(e.target.value)}><option value="">{it ? 'Tutte' : 'All'}</option>{openings.map(o => <option key={o}>{o}</option>)}</select></label>
          <label>{it ? 'Dal' : 'From'}<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label>
          <label>{it ? 'Al' : 'To'}<input type="date" value={to} onChange={e => setTo(e.target.value)}/></label>
        </div>
        <div className="stats-metrics">{metrics(total)}</div>
        <div className="history-head"><strong>{it ? 'Andamento' : 'Trend'}</strong><select value={period} onChange={e => setPeriod(e.target.value as Period)}>
          <option value="day">{it ? 'Giornaliero' : 'Daily'}</option><option value="month">{it ? 'Mensile' : 'Monthly'}</option><option value="year">{it ? 'Annuale' : 'Yearly'}</option>
        </select></div>
        <Trend data={filtered} color={color} period={period}/>
        <p className="muted">{it ? 'Stima dalla perdita in centipawn delle mosse confrontabili. Le date mancanti sono escluse dal grafico.' : 'Estimate from comparable moves’ centipawn loss. Games without dates are excluded from the chart.'}</p>
        <h2>{it ? 'Confronta partite' : 'Compare games'}</h2>
        <div className="stats-compare">{[first, second].map((id, i) => <div key={i}>
          <select aria-label={it ? `Partita ${i + 1}` : `Game ${i + 1}`} value={id} onChange={e => i ? setSecond(e.target.value) : setFirst(e.target.value)}>
            <option value="">{it ? 'Seleziona partita' : 'Select game'}</option>
            {filtered.map(g => <option key={g.id} value={g.id}>{g.white} — {g.black} ({g.id})</option>)}
          </select>
          {compare[i] && <><div className="stats-metrics">{metrics(forColor(compare[i], color))}</div><button className="quiet-button" onClick={() => openGame(compare[i]!.id)}>{it ? 'Apri partita' : 'Open game'}</button></>}
        </div>)}</div>
      </>}
    </div>
  </section>
}
