export type MoveSound = 'wood' | 'soft' | 'digital' | 'off'
let context: AudioContext | null = null

export function playMoveSound(sound: MoveSound) {
  if (sound === 'off') return
  try {
    context ??= new AudioContext()
    const audio = context
    if (audio.state === 'suspended') void audio.resume().catch(() => {})
    const start = audio.currentTime
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.type = sound === 'digital' ? 'sine' : 'triangle'
    oscillator.frequency.setValueAtTime(sound === 'wood' ? 650 : sound === 'soft' ? 360 : 900, start)
    oscillator.frequency.exponentialRampToValueAtTime(sound === 'wood' ? 210 : sound === 'soft' ? 220 : 520, start + .055)
    gain.gain.setValueAtTime(.001, start)
    gain.gain.exponentialRampToValueAtTime(sound === 'soft' ? .055 : .10, start + .004)
    gain.gain.exponentialRampToValueAtTime(.001, start + .075)
    oscillator.connect(gain); gain.connect(audio.destination)
    oscillator.start(start); oscillator.stop(start + .08)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  } catch { /* Audio may be unavailable in the host WebView. */ }
}
