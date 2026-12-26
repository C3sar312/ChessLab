import {
  BOT_PROFILES,
  TIME_CONTROLS,
  formatClock,
  type BotColorChoice,
  type BotProfile,
  type TimeControl,
} from './boardThemes'

interface BotPanelProps {
  it: boolean
  selectedBot: BotProfile
  colorChoice: BotColorChoice
  timeControl: TimeControl
  active: boolean
  thinking: boolean
  premove: string | null
  whiteClock: number
  blackClock: number
  onSelectBot: (bot: BotProfile) => void
  onSelectColor: (color: BotColorChoice) => void
  onSelectTime: (tc: TimeControl) => void
  onStart: () => void
  onResign: () => void
  onClearPremove: () => void
}

export function BotPanel({
  it,
  selectedBot,
  colorChoice,
  timeControl,
  active,
  thinking,
  premove,
  whiteClock,
  blackClock,
  onSelectBot,
  onSelectColor,
  onSelectTime,
  onStart,
  onResign,
  onClearPremove,
}: BotPanelProps) {
  return (
    <section className="bot-panel" aria-label={it ? 'Sfida Bot' : 'Play Bot'}>
      {active && timeControl.initialSeconds > 0 && (
        <div className="bot-clocks">
          <div>
            <span>{it ? 'Bianco' : 'White'}</span>
            <strong>{formatClock(whiteClock)}</strong>
          </div>
          <div>
            <span>{it ? 'Nero' : 'Black'}</span>
            <strong>{formatClock(blackClock)}</strong>
          </div>
        </div>
      )}

      {active && premove && (
        <div className="bot-premove">
          <span>{it ? `Premove: ${premove}` : `Premove: ${premove}`}</span>
          <button type="button" onClick={onClearPremove}>×</button>
        </div>
      )}

      <div className="bot-grid">
        {BOT_PROFILES.map(bot => (
          <button
            key={bot.id}
            type="button"
            className={`bot-card ${selectedBot.id === bot.id ? 'selected' : ''}`}
            disabled={active}
            onClick={() => onSelectBot(bot)}
          >
            <span className="bot-avatar" aria-hidden="true">{bot.avatar}</span>
            <span className="bot-info">
              <strong>{bot.name} ({bot.elo}{bot.elo >= 2500 ? '+' : ''})</strong>
              <small>{it ? bot.style.it : bot.style.en}</small>
            </span>
          </button>
        ))}
      </div>

      <div className="bot-options">
        <div className="bot-color-row">
          {(['white', 'random', 'black'] as BotColorChoice[]).map(choice => (
            <button
              key={choice}
              type="button"
              className={colorChoice === choice ? 'active' : ''}
              disabled={active}
              onClick={() => onSelectColor(choice)}
            >
              {choice === 'white' ? (it ? 'Bianco' : 'White')
                : choice === 'black' ? (it ? 'Nero' : 'Black')
                  : (it ? 'Casuale' : 'Random')}
            </button>
          ))}
        </div>
        <select
          value={timeControl.id}
          disabled={active}
          onChange={e => {
            const next = TIME_CONTROLS.find(tc => tc.id === e.target.value)
            if (next) onSelectTime(next)
          }}
        >
          {TIME_CONTROLS.map(tc => (
            <option key={tc.id} value={tc.id}>{it ? tc.label.it : tc.label.en}</option>
          ))}
        </select>
      </div>

      <div className="bot-actions">
        {!active ? (
          <button type="button" className="primary" onClick={onStart}>
            {it ? `Gioca contro ${selectedBot.name}` : `Play vs ${selectedBot.name}`}
          </button>
        ) : (
          <button type="button" onClick={onResign}>
            {thinking ? (it ? 'Bot sta pensando… (Abbandona)' : 'Bot thinking… (Resign)') : (it ? 'Abbandona' : 'Resign')}
          </button>
        )}
      </div>
    </section>
  )
}
