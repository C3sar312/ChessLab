export type BotTier = 'beginner' | 'intermediate' | 'advanced' | 'master'
export type ClockWarningLevel = 'normal' | 'warning' | 'critical'

export interface PlayPreferences {
  passAndPlay: boolean
  autoFlip: boolean
  confirmMove: boolean
  muted: boolean
}

export const DEFAULT_PLAY_PREFERENCES: PlayPreferences = {
  passAndPlay: false,
  autoFlip: true,
  confirmMove: false,
  muted: false,
}

export interface BotRecord {
  wins: number
  draws: number
  losses: number
}

export function botTier(elo: number): BotTier {
  if (elo < 1000) return 'beginner'
  if (elo < 1600) return 'intermediate'
  if (elo < 2200) return 'advanced'
  return 'master'
}

export function clockWarningLevel(seconds: number): ClockWarningLevel {
  if (seconds <= 10) return 'critical'
  if (seconds <= 30) return 'warning'
  return 'normal'
}

export function loadBotRecords(): Record<string, BotRecord> {
  try {
    const raw = localStorage.getItem('chesslab-bot-records')
    return raw ? (JSON.parse(raw) as Record<string, BotRecord>) : {}
  } catch {
    return {}
  }
}

export function saveBotRecord(botId: string, outcome: 'win' | 'draw' | 'loss'): Record<string, BotRecord> {
  const all = loadBotRecords()
  const current = all[botId] ?? { wins: 0, draws: 0, losses: 0 }
  const next: BotRecord = {
    wins: current.wins + (outcome === 'win' ? 1 : 0),
    draws: current.draws + (outcome === 'draw' ? 1 : 0),
    losses: current.losses + (outcome === 'loss' ? 1 : 0),
  }
  const updated = { ...all, [botId]: next }
  try {
    localStorage.setItem('chesslab-bot-records', JSON.stringify(updated))
  } catch {
    // ignore storage quota errors
  }
  return updated
}
