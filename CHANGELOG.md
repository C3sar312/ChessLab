# Changelog

Tutte le modifiche rilevanti di **ChessLab** sono documentate in questo file.

## [0.3.0] - 2026-12-26

### Correzioni strutturali (Fase 1)
- Abilitati SQLite **WAL mode** e `busy_timeout` (5s) in `src-tauri/src/lib.rs` per prevenire conflitti `SQLITE_BUSY` durante analisi in background.
- Sincronizzato aggiornamento/rimozione NNUE tra `engine_config` e `engine_registry` in `src-tauri/src/engine.rs`.
- Aggiunto invio esplicito di `stop` UCI su cancellazione o timeout della ricerca.
- Sostituito `User-Agent` hardcoded con `env!("CARGO_PKG_VERSION")`.
- Corretto salvataggio PGN per importazioni multi-partita in `src-tauri/src/commands/games.rs` (ora salva la singola partita anziché l’intero blob).
- Esposti i flag di fine partita (`isCheck`, `isCheckmate`, `isStalemate`, `isInsufficientMaterial`, `isGameOver`) da `shakmaty` in `src-tauri/src/chess/position.rs`.

### Modalità Bot e Orologi (Fase 2)
- Supporto a `UCI_LimitStrength` e `UCI_Elo` (con clamp automatico al range dichiarato dal motore) in `UciEngine`.
- Nuovo modulo `src-tauri/src/bot.rs` con comando `bot_move(fen, elo)` e selezione pesata via `MultiPV` + profondità ridotta per gli Elo bassi (400–1200).
- Nuovo componente `src/BotPanel.tsx` con card bot (400–2500+), scelta colore, controlli tempo (Senza tempo, Rapid 10 min, Blitz 5+3, Blitz 3+2, Bullet 1+0) e indicatore premove.

### UI/UX, Temi e Feedback (Fase 3)
- Nuova barra di valutazione verticale animata `src/EvalBar.tsx`.
- Nuovi temi scacchiera (`classic-green`, `wood`, `ocean-blue`, `slate-dark`) e costanti condivise in `src/boardThemes.ts`.
- Nuovi stili responsive Vanilla CSS in `src/themes-v3.css` (evidenziazione ultima mossa e re sotto scacco).

### Aperture e Coach (Fase 4)
- Rilevamento offline delle aperture ECO comuni in `src/openings.ts`.
- Helper badge classificazione mosse, salto all’errore più grande e suggerimenti bilingue in `src/coachHints.ts`.

### Puzzle Tattici offline e Release (Fase 5)
- Pacchetto iniziale di puzzle tattici offline e verificatore mosse in `src/puzzles.ts`.
- Aggiornata versione a `0.3.0` in `package.json`, `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json`.
