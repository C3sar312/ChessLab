import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

export interface Profile { id: string; username: string; provider: string; avatar: string | null }

export function Mark({ size = 36 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path d="M7 32h26v-4h-3l-2-9-6-5 2-8-8 5-6 10 5 2 5-4-1 6-7 3H7z" fill="currentColor"/>
    <path d="M19 14l3-2-1 4z" fill="var(--logo-cut, #202b28)"/>
    <path d="M5 35h30" stroke="currentColor" strokeWidth="2"/>
  </svg>
}

export function AccessScreen({ language, onEnter }: { language: 'it' | 'en'; onEnter: (profile: Profile) => void }) {
  const it = language === 'it'
  const [mode, setMode] = useState<'local' | 'create' | 'recover' | 'chesscom' | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [recovery, setRecovery] = useState('')
  const [pendingProfile, setPendingProfile] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  function choose(next: typeof mode) { setMode(next); setMessage(''); setPassword(''); setCode('') }
  async function submit() {
    setBusy(true); setMessage('')
    try {
      if (mode === 'create') {
        const result = await invoke<{ profile: Profile; recoveryCode: string }>('create_profile', { username: name, password })
        setRecovery(result.recoveryCode); setPendingProfile(result.profile)
      } else if (mode === 'local') onEnter(await invoke<Profile>('login_profile', { username: name, password }))
      else if (mode === 'recover') {
        await invoke('recover_profile', { username: name, code, password })
        choose('local'); setMessage(it ? 'Password aggiornata.' : 'Password updated.')
      } else if (mode === 'chesscom') onEnter(await invoke<Profile>('chesscom_profile', { username: name }))
    } catch (error) { setMessage(String(error)) } finally { setBusy(false) }
  }
  async function lichess() {
    setBusy(true); setMessage(it ? 'Completa l’accesso nel browser.' : 'Complete sign in in your browser.')
    try { onEnter(await invoke<Profile>('login_lichess')) }
    catch (error) { setMessage(String(error)) } finally { setBusy(false) }
  }
  return <div className="access-screen">
    <div className="access-art"><div className="access-brand"><Mark size={52}/><strong>ChessLab</strong></div>
      <div className="art-board" aria-hidden="true"><Mark size={150}/></div>
      <div className="access-caption">{it ? 'Studio e analisi scacchistica' : 'Chess study and analysis'}</div>
    </div>
    <div className="access-content"><div className="access-inner">
      <h1>{it ? 'Accedi a ChessLab' : 'Sign in to ChessLab'}</h1>
      {!mode && !recovery && <div className="access-options">
        <button className="access-option" onClick={() => void lichess()} disabled={busy}><strong>Lichess</strong><small>{it ? 'Accesso sicuro con OAuth' : 'Secure OAuth sign in'}</small><span>›</span></button>
        <button className="access-option" disabled={busy} onClick={() => choose('chesscom')}><strong>Chess.com</strong><small>{it ? 'Collega un profilo pubblico' : 'Connect a public profile'}</small><span>›</span></button>
        <button className="access-option" disabled={busy} onClick={() => choose('local')}><strong>{it ? 'Account locale' : 'Local account'}</strong><small>{it ? 'Accedi con nome e password' : 'Sign in with name and password'}</small><span>›</span></button>
        <button className="text-button" disabled={busy} onClick={() => { setBusy(true); void invoke<Profile>('guest_profile').then(onEnter).catch(e => setMessage(String(e))).finally(() => setBusy(false)) }}>{it ? 'Continua come ospite' : 'Continue as guest'}</button>
      </div>}
      {mode && !recovery && <form className="access-form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <h2>{mode === 'create' ? (it ? 'Crea profilo' : 'Create profile') : mode === 'recover' ? (it ? 'Recupera password' : 'Recover password') : mode === 'chesscom' ? 'Chess.com' : (it ? 'Account locale' : 'Local account')}</h2>
        {mode === 'chesscom' && <p>{it ? 'Inserisci il nome pubblico. Chess.com richiede approvazione separata per OAuth.' : 'Enter a public username. Chess.com requires separate approval for OAuth.'}</p>}
        <label>{it ? 'Nome utente' : 'Username'}<input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="username"/></label>
        {mode === 'recover' && <label>{it ? 'Codice di recupero' : 'Recovery code'}<input value={code} onChange={(e) => setCode(e.target.value)} required/></label>}
        {mode !== 'chesscom' && <label>{it ? 'Password' : 'Password'}<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === 'local' ? 'current-password' : 'new-password'}/></label>}
        <button className="primary-button" disabled={busy}>{mode === 'create' ? (it ? 'Crea profilo' : 'Create profile') : mode === 'recover' ? (it ? 'Aggiorna password' : 'Update password') : mode === 'chesscom' ? (it ? 'Collega profilo' : 'Connect profile') : (it ? 'Accedi' : 'Sign in')}</button>
        {mode === 'local' && <div className="form-links"><button type="button" className="text-button" onClick={() => choose('create')}>{it ? 'Crea profilo' : 'Create profile'}</button><button type="button" className="text-button" onClick={() => choose('recover')}>{it ? 'Password dimenticata' : 'Forgot password'}</button></div>}
        <button type="button" className="text-button" onClick={() => choose(null)}>{it ? 'Indietro' : 'Back'}</button>
      </form>}
      {recovery && pendingProfile && <div className="access-form"><p>{it ? 'Conserva questo codice per recuperare la password.' : 'Keep this code to recover your password.'}</p><code className="recovery-code">{recovery}</code><button className="primary-button" onClick={() => onEnter(pendingProfile)}>{it ? 'Ho salvato il codice' : 'I saved the code'}</button></div>}
      {message && <p className="form-message" role="status">{message}</p>}
    </div></div>
  </div>
}
