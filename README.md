<div align="center">

# ChessLab

**Analisi scacchistica desktop nativa per Windows x64 con motore Stockfish locale.**

[![Latest Release](https://img.shields.io/github/v/release/C3sar312/ChessLab?label=Release&color=blue)](https://github.com/C3sar312/ChessLab/releases/latest)
[![Windows CI](https://github.com/C3sar312/ChessLab/actions/workflows/windows.yml/badge.svg)](https://github.com/C3sar312/ChessLab/actions/workflows/windows.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/Platform-Windows%20x64-0078D6?logo=windows&logoColor=white)
![Stack](https://img.shields.io/badge/Stack-Tauri%202%20%7C%20React%20%7C%20Rust-orange)

[📥 **Scarica l'ultima release**](https://github.com/C3sar312/ChessLab/releases/latest) · [📖 Documentazione](docs/) · [🐛 Segnala un bug](https://github.com/C3sar312/ChessLab/issues)

</div>

> **Download rapido:** la release **ChessLab 0.1.0** è disponibile nella sezione [Releases](https://github.com/C3sar312/ChessLab/releases/latest) su GitHub (creata manualmente; il workflow `.github/workflows/windows.yml` verifica il codice e genera l'artefatto NSIS senza pubblicare automaticamente una release).

<!-- Sostituisci questa riga con uno screenshot della scacchiera/Game Review:
![ChessLab Preview](docs/images/preview.png)
-->

---

### Perché ChessLab?
- **Motore locale con verifica SHA-256:** scarica e gestisci Stockfish direttamente dalle release ufficiali o aggiungi altri motori UCI.
- **Game Review trasparente:** navigazione per mosse chiave, badge sulla scacchiera e precisioni basate su euristiche documentate.
- **Dati sempre tuoi:** salvataggio locale in SQLite (separato dalla cartella di installazione), importazione PGN e backup/ripristino.
- **Interfaccia bilingue e moderna:** italiano/inglese, 4 temi inclusi (*Obsidian, Snow, Midnight, Liquid Glass*) e layout adattivo.

> **Download rapido:** la release **ChessLab 0.1.0** è disponibile nella sezione **Releases** su GitHub (creata manualmente; il workflow `.github/workflows/windows.yml` genera l'artefatto NSIS senza pubblicare automaticamente una release).

# ChessLab

Applicazione desktop scacchistica per Windows x64, con interfaccia italiana e inglese. Tauri 2 ospita l’interfaccia React e il backend Rust con SQLite.

## Avvio e distribuzione Windows

Per lo sviluppo eseguire `npm.cmd ci` e `npm.cmd run tauri dev`. Per una build ottimizzata eseguire `npm.cmd run tauri build`. L’eseguibile è in `src-tauri/target/release/chesslab.exe` e gli installer vengono creati sotto `src-tauri/target/release/bundle/`. I file frontend compilati finiscono in `target/frontend-dist`.

La build Windows usa il sottosistema grafico anche in debug. Le build ottimizzate conservano i dati in AppData. Al primo avvio diretto da `src-tauri/target/release`, se il database di produzione non esiste, viene copiata e verificata una fotografia del database di sviluppo in `target/dev-data`. Il database originale rimane intatto. Per trasferire dati tra computer usare backup e ripristino nelle impostazioni.

Il workflow `.github/workflows/windows.yml` verifica il codice e produce un installer NSIS come artefatto di GitHub Actions. Il workflow non pubblica release. Prima della distribuzione pubblica verificare le licenze delle dipendenze, preparare gli avvisi e il codice sorgente richiesti dalla GPL e valutare la firma del programma. I motori Stockfish sono scaricati su richiesta dalle release ufficiali con verifica SHA-256.

## Scacchiera e revisione

Selezionare un pezzo e premere una casella evidenziata oppure trascinarlo. Le frecce sinistra e destra navigano la cronologia, Home ed End raggiungono gli estremi. Le mosse già analizzate mostrano il badge della classificazione in alto a destra sulla casella di arrivo. Game Review offre anche navigazione per mosse chiave e la possibilità di provare la prima scelta del motore. Le classificazioni sono quelle documentate da ChessLab in `docs/` e possono differire da Chess.com.

In Impostazioni → Aspetto si scelgono tema, pezzi, animazioni e suono. In Game Review → Motore e risorse si possono cercare le versioni Stockfish per Windows con checksum disponibile e registrare altri eseguibili UCI locali.

## Stato della prima fase

Il flusso account, le viste desktop e le impostazioni sono descritti in [docs/account-workflow.md](docs/account-workflow.md). L’accesso Lichess richiede il consenso nel browser. Il collegamento Chess.com usa il profilo pubblico, in attesa dell’approvazione OAuth del servizio.

- [x] Progetto React e TypeScript con Vite.
- [x] Shell desktop Tauri 2 e logging Rust.
- [x] Tokio e SQLx con SQLite, directory dati separata dall'installazione e migrazioni versionate.
- [x] Interfaccia bilingue con scacchiera, libreria e pannello di analisi.
- [x] Importazione PGN standard con verifica legale SAN, FEN iniziale, metadati e posizioni dopo ogni mossa.
- [x] Deduplicazione SHA-256 e salvataggio transazionale di partite e mosse in SQLite.
- [x] Navigazione della cronologia, mosse legali sulla scacchiera, promozione e variazioni locali temporanee.
- [x] Importazione incollando direttamente il testo PGN (anche piu partite) o leggendo gli appunti tramite il pulsante dedicato.
- [x] Temi Obsidian, Snow, Midnight e Liquid Glass con scelta persistente e layout adattivo per finestre piccole e grandi.
- [x] Game Review con navigazione per tasti, badge sulla scacchiera, precisione stimata per colore, momenti chiave, occasioni mancate e mosse insidiose.
- [x] Verificati lint e build frontend, formattazione Rust e test Rust disponibili.
- [ ] Verifica manuale del flusso di incolla/import nella finestra desktop.

La mappa delle funzioni Chess.com confronta i flussi documentati con quelli disponibili in ChessLab e indica le fasi successive: [docs/chess-com-features.md](docs/chess-com-features.md).

In modalità sviluppo il database è in `target/dev-data/chesslab.sqlite3`. Le build di produzione usano la directory dati Tauri dell’utente.

## Funzionalità previste e stato

1. **Account locali**: profili, password Argon2id, recupero tramite codice di backup, preferenze e statistiche per account.
2. **Scacchiera e partite**: importazione PGN, cronologia e navigazione posizioni sono disponibili. Le variazioni create sulla scacchiera sono temporanee; salvataggio varianti e analisi restano da realizzare con Shakmaty.
3. **Stockfish e motori UCI**: installazione/aggiornamento Stockfish, motori personalizzati e versioni, file NNUE con verifica d'integrità, configurazione Threads/Hash/MultiPV/profondità/tempo, estendibilità ad altri motori. Rispettare GPLv3 e obblighi di distribuzione.
4. **Game Review**: analisi automatica configurabile, navigazione con frecce, grafico, varianti, badge, precisione stimata per colore, momenti chiave, errori, occasioni mancate e risposte insidiose. Le classificazioni sono euristiche ChessLab documentate; non equivalgono ai punteggi o alle categorie proprietarie Chess.com.
5. **Lichess**: API ufficiali, OAuth2 con PKCE, importazione e sincronizzazione configurabile, filtri per data/modalità/colore/risultato, deduplicazione e analisi automatica delle nuove partite. Rispettare limiti API e User-Agent identificativo; vietato scraping.
6. **Statistiche**: precisione media, errori/blunder, colore, apertura, periodi giornalieri/mensili/annuali, grafici di valutazione ECharts, confronti e filtri interattivi.
7. **Resource Manager**: rilevamento CPU/core/thread/RAM, gestione automatica di thread Stockfish, Hash, concorrenza e priorità, riduzione delle risorse in background, sospensione nuovi lavori sotto pressione critica. I lavori salvati ripartono dalla posizione: non promettere la ripresa esatta della ricerca interrotta.
8. **Temi e interfaccia**: i temi Obsidian, Snow, Midnight e Liquid Glass e il layout adattivo sono disponibili; personalizzazione dettagliata di colori, animazioni, scacchiera e pezzi, grafico e dashboard restano da realizzare. Italiano e inglese.
9. **Dati e report**: SQLite/SQLx con migrazioni, partite e analisi persistenti, backup/ripristino ed esportazione PDF. Dati utente fuori dalla cartella d'installazione.

## Architettura prevista

- `src-tauri/src/`: `commands`, `chess`, `engine`, `lichess`, `database`, `analysis`, `statistics`, `backup`, `accounts`, `settings`.
- `src/`: `components`, `pages`, `chessboard`, `charts`, `themes`, `localization`, `hooks`, `styles`.
- `src-tauri/migrations/`: migrazioni SQLite SQLx.
- `public/`: risorse statiche; `tests/`: test delle funzioni importanti.

## Sviluppo

Prerequisiti Windows Tauri: Rust stable `x86_64-pc-windows-msvc`, Visual Studio C++ Build Tools, Node.js e WebView2. Comandi frontend: `npm.cmd run dev`, `npm.cmd run build`; desktop: `npm.cmd run tauri dev`. Per creare portable e installer release con i percorsi locali rimappati usare `npm.cmd run build:windows`.

## Licenza e componenti di terze parti

ChessLab è distribuita secondo GPL-3.0-or-later; il testo completo è in [LICENSE](LICENSE). Gli avvisi dei componenti terzi, la provenienza dei dati di apertura e le istruzioni per ricostruire i binari sono in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Le release pubblicano gli installer insieme al codice sorgente corrispondente nel tag GitHub.

Stockfish non è incluso nell'installer: l'app lo scarica su richiesta dalle release ufficiali verificando SHA-256. Stockfish resta GPLv3 e conserva i propri avvisi e obblighi; il relativo sorgente è disponibile dal progetto ufficiale indicato nell'app.
