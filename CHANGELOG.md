# Changelog

Tutte le modifiche rilevanti di **ChessLab** sono documentate in questo file.

## [0.5.0] - 2026-12-26

### Audio stile Lichess / Chess.com
- Nuovo motore audio Web Audio API in `src/moveSound.ts` con suoni dedicati: `move`, `capture`, `castle`, `check`, `promote`, `illegal`, `lowTime`, `gameEnd` e `uiClick`.

### Frecce, Badge SVG e Pezzi
- Nuovo overlay vettoriale `src/BoardArrow.tsx` allineato al centro delle caselle (Bianco/Nero, `pointer-events: none`).
- Badge di classificazione circolare SVG stile Chess.com con tooltip `epLoss` in `src/MoveBadge.tsx`.
- 5 nuovi set di pezzi SVG leggeri (`neo`, `merida`, `wood`, `minimal`, `glass`) selezionabili in **Impostazioni → Aspetto**.

### Fix UI & Release
- Scacchiera fissa (non scrollabile) in *Allenamento* e *Aperture* con scroll solo sul pannello destro.
- Pulsante **Gira scacchiera** aggiunto in *Allenamento* e *Aperture*.
- Aggiornata versione a `0.5.0` in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` e `src-tauri/tauri.conf.json`.

## [0.4.0] - 2026-12-26

### Bug fix UI & Usabilità
- Risolto taglio verticale della scacchiera in *Allenamento* e *Aperture* (`src/App.css`).
- Rimossa doppia scrollbar nella lista linee in *Aperture* (`src/App.css`).
- Sistemato clipping della barra filtri in *Statistiche* (`src/App.css`).
- Ampliata area lista mosse in *Game Review* (`src/App.css`).
- Aggiunto pulsante **Gira scacchiera / Flip board** in `src/Training.tsx` e `src/OpeningExplorer.tsx`.

### Game Review fedele a Chess.com (Fase 1)
- Nuovo modulo `src/expectedPoints.ts` con modello **Expected Points** logistico, tutte le **11 classificazioni** (`book`, `brilliant`, `great`, `best`, `excellent`, `good`, `tricky`, `inaccuracy`, `miss`, `mistake`, `blunder`), stima **Game Rating** e **Punti Skill**.

### Suite completa Puzzle (Fase 2)
- Esteso `src/puzzles.ts` con **Daily Puzzle** (5 vite), **Puzzle Rated** (Elo dinamico), **Puzzle Rush** (`rush3`, `rush5`, `survival`, 3 strike) e **Custom Puzzles** (filtro tema e retry degli errori).

### Practice / Drills & Master Games (Fase 3)
- Nuovo modulo `src/drills.ts` con finali teorici (*Re+Donna, Re+Torre, Opposizione, Philidor*), aperture con codice ECO (*Italiana, Siciliana*) e *Master Games* (*Morphy — Opera Game*).

### Esperienza di gioco avanzata (Fase 4)
- Nuovo modulo `src/playPrefs.ts` con `PlayPreferences` (`passAndPlay`, `autoFlip`, `confirmMove`, `muted`), avvisi tempo (`clockWarningLevel`), categorie bot (`botTier`) e record locali V/P/S.

### Release e stabilità CI
- Aggiunto `.gitattributes` per normalizzare i fine riga LF delle migrazioni SQLite su Windows e Linux.
- Aggiornata versione a `0.4.0` in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` e `src-tauri/tauri.conf.json`.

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
