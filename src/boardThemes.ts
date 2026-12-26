export type BoardThemeId = 'classic-green' | 'wood' | 'ocean-blue' | 'slate-dark'

export interface BoardTheme {
  id: BoardThemeId
  label: { it: string; en: string }
  light: string
  dark: string
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'classic-green', label: { it: 'Verde classico', en: 'Classic Green' }, light: '#eeeed2', dark: '#769656' },
  { id: 'wood', label: { it: 'Legno', en: 'Wood' }, light: '#f0d9b5', dark: '#b58863' },
  { id: 'ocean-blue', label: { it: 'Blu oceano', en: 'Ocean Blue' }, light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'slate-dark', label: { it: 'Scuro / Ardesia', en: 'Slate Dark' }, light: '#8b95a5', dark: '#3e4756' },
]

export type BotColorChoice = 'white' | 'black' | 'random'
export type TimeControlId = 'none' | 'rapid10' | 'blitz5_3' | 'blitz3_2' | 'bullet1_0'

export interface BotProfile {
  id: string
  name: string
  elo: number
  avatar: string
  style: { it: string; en: string }
}

export interface TimeControl {
  id: TimeControlId
  label: { it: string; en: string }
  initialSeconds: number
  incrementSeconds: number
}

export const BOT_PROFILES: BotProfile[] = [
  { id: 'pino', name: 'Pino', elo: 400, avatar: '♟', style: { it: 'Principiante curioso', en: 'Curious beginner' } },
  { id: 'marta', name: 'Marta', elo: 800, avatar: '♞', style: { it: 'Amichevole e diretta', en: 'Friendly and direct' } },
  { id: 'luca', name: 'Luca', elo: 1200, avatar: '♝', style: { it: 'Solido da circolo', en: 'Solid club player' } },
  { id: 'sofia', name: 'Sofia', elo: 1600, avatar: '♜', style: { it: 'Tattica e precisa', en: 'Tactical and sharp' } },
  { id: 'marco', name: 'Marco', elo: 2000, avatar: '♛', style: { it: 'Posizionale esperto', en: 'Experienced positional' } },
  { id: 'atlas', name: 'Atlas', elo: 2500, avatar: '♚', style: { it: 'Forza da maestro', en: 'Master strength' } },
]

export const TIME_CONTROLS: TimeControl[] = [
  { id: 'none', label: { it: 'Senza tempo', en: 'Untimed' }, initialSeconds: 0, incrementSeconds: 0 },
  { id: 'rapid10', label: { it: 'Rapid 10 min', en: 'Rapid 10 min' }, initialSeconds: 600, incrementSeconds: 0 },
  { id: 'blitz5_3', label: { it: 'Blitz 5+3', en: 'Blitz 5+3' }, initialSeconds: 300, incrementSeconds: 3 },
  { id: 'blitz3_2', label: { it: 'Blitz 3+2', en: 'Blitz 3+2' }, initialSeconds: 180, incrementSeconds: 2 },
  { id: 'bullet1_0', label: { it: 'Bullet 1+0', en: 'Bullet 1+0' }, initialSeconds: 60, incrementSeconds: 0 },
]

export function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
