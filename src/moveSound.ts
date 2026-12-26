export type MoveSound = 'wood' | 'soft' | 'digital' | 'off'
export type BoardSoundEvent =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'promote'
  | 'illegal'
  | 'gameEnd'
  | 'lowTime'

let context: AudioContext | null = null

function getAudio(): AudioContext | null {
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') {
      void context.resume().catch(() => {})
    }
    return context
  } catch {
    return null
  }
}

function playTone(
  audio: AudioContext,
  start: number,
  duration: number,
  fromHz: number,
  toHz: number,
  peak: number,
  type: OscillatorType = 'triangle',
) {
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(fromHz, start)
  if (toHz !== fromHz) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), start + duration * 0.8)
  }
  gain.gain.setValueAtTime(0.0008, start)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), start + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.0008, start + duration)
  osc.connect(gain)
  gain.connect(audio.destination)
  osc.start(start)
  osc.stop(start + duration + 0.01)
  osc.onended = () => {
    osc.disconnect()
    gain.disconnect()
  }
}

export function playBoardSound(event: BoardSoundEvent, sound: MoveSound = 'wood', volume = 1) {
  if (sound === 'off' || volume <= 0) return
  const audio = getAudio()
  if (!audio) return
  const t = audio.currentTime
  const v = Math.max(0, Math.min(1, volume))
  const wave: OscillatorType = sound === 'digital' ? 'sine' : 'triangle'
  const scale = sound === 'soft' ? 0.6 : 1

  switch (event) {
    case 'move':
      playTone(audio, t, 0.075, sound === 'digital' ? 880 : 620, 210, 0.1 * scale * v, wave)
      break
    case 'capture':
      playTone(audio, t, 0.06, 420, 130, 0.14 * scale * v, 'triangle')
      playTone(audio, t + 0.018, 0.085, 760, 190, 0.09 * scale * v, wave)
      break
    case 'castle':
      playTone(audio, t, 0.065, 580, 220, 0.095 * scale * v, wave)
      playTone(audio, t + 0.085, 0.075, 500, 180, 0.1 * scale * v, wave)
      break
    case 'check':
      playTone(audio, t, 0.12, 820, 620, 0.095 * scale * v, 'sine')
      playTone(audio, t + 0.055, 0.14, 1080, 880, 0.065 * scale * v, 'sine')
      break
    case 'promote':
      playTone(audio, t, 0.09, 520, 660, 0.085 * scale * v, 'sine')
      playTone(audio, t + 0.07, 0.12, 660, 990, 0.085 * scale * v, 'sine')
      break
    case 'illegal':
      playTone(audio, t, 0.095, 190, 110, 0.09 * scale * v, 'sine')
      break
    case 'lowTime':
      playTone(audio, t, 0.045, 980, 740, 0.05 * scale * v, 'sine')
      break
    case 'gameEnd':
      playTone(audio, t, 0.16, 440, 440, 0.075 * scale * v, 'sine')
      playTone(audio, t + 0.1, 0.18, 554, 554, 0.075 * scale * v, 'sine')
      playTone(audio, t + 0.2, 0.26, 659, 659, 0.08 * scale * v, 'sine')
      break
  }
}

export function playMoveSound(sound: MoveSound) {
  playBoardSound('move', sound)
}

export function playUiClick(enabled = true, volume = 0.6) {
  if (!enabled || volume <= 0) return
  const audio = getAudio()
  if (!audio) return
  playTone(audio, audio.currentTime, 0.032, 740, 420, 0.03 * Math.min(1, volume), 'sine')
}
