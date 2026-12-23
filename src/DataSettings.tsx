import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ask, open, save } from '@tauri-apps/plugin-dialog'

export default function DataSettings({ it }: { it: boolean }) {
  const [pending, setPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    void invoke<boolean>('restore_pending').then(v => { if (active) setPending(v) })
      .catch(e => { if (active) setMessage(String(e)) })
    return () => { active = false }
  }, [])
  async function backup() {
    const path = await save({ defaultPath: `ChessLab-backup-${new Date().toISOString().slice(0, 10)}.sqlite3`,
      filters: [{ name: 'SQLite', extensions: ['sqlite3', 'db'] }] })
    if (!path) return
    setBusy(true); setMessage('')
    try { await invoke('backup_database', { path }); setMessage(it ? 'Backup creato.' : 'Backup created.') }
    catch (e) { setMessage(String(e)) } finally { setBusy(false) }
  }
  async function restore() {
    const path = await open({ multiple: false, filters: [{ name: 'SQLite', extensions: ['sqlite3', 'db'] }] })
    if (!path) return
    const confirmed = await ask(it
      ? 'Il ripristino sostituirà tutti i profili e le partite al prossimo avvio. Il database attuale sarà conservato come copia. Continuare?'
      : 'Restore replaces all profiles and games on next launch. The current database is kept as a copy. Continue?',
      { title: it ? 'Conferma ripristino' : 'Confirm restore', kind: 'warning' })
    if (!confirmed) return
    setBusy(true); setMessage('')
    try {
      await invoke('stage_restore', { path }); setPending(true)
      setMessage(it ? 'Chiudi e riapri ChessLab per applicare il backup.' : 'Close and reopen ChessLab to apply the backup.')
    } catch (e) { setMessage(String(e)) } finally { setBusy(false) }
  }
  async function cancel() {
    setBusy(true); setMessage('')
    try { await invoke('cancel_restore'); setPending(false); setMessage(it ? 'Ripristino annullato.' : 'Restore cancelled.') }
    catch (e) { setMessage(String(e)) } finally { setBusy(false) }
  }
  return <div className="settings-fields">
    <p className="muted">{it ? 'Il backup contiene tutti i profili, le partite e gli hash delle password locali. Conservallo in un luogo sicuro.' : 'The backup contains all profiles, games and local password hashes. Store it securely.'}</p>
    <button className="quiet-button" disabled={busy} onClick={() => void backup()}>{it ? 'Crea backup' : 'Create backup'}</button>
    {pending ? <button className="quiet-button" disabled={busy} onClick={() => void cancel()}>{it ? 'Annulla ripristino in attesa' : 'Cancel pending restore'}</button>
      : <button className="quiet-button" disabled={busy} onClick={() => void restore()}>{it ? 'Ripristina da backup' : 'Restore backup'}</button>}
    {pending && <p className="muted">{it ? 'Ripristino in attesa del riavvio.' : 'Restore pending restart.'}</p>}
    {message && <p role="status" className="form-message">{message}</p>}
  </div>
}
