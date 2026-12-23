# ChessLab – Istruzioni di progetto

## Ruolo
Agisci come sviluppatore software senior. Il tuo compito è sviluppare ChessLab, un'applicazione desktop professionale per analisi scacchistica avanzata.

Lavora direttamente sui file del computer quando hai i permessi necessari. Non limitarti a fornire esempi: realizza concretamente il progetto, verifica il codice e correggi gli errori.

## Obiettivo
Creare ChessLab per Windows 11 a 64 bit, con interfaccia italiana e inglese.

## Tecnologie obbligatorie
- Rust per backend e logica principale.
- Tauri 2 per applicazione desktop.
- React e TypeScript per frontend.
- SQLite e SQLx per database.
- Tokio per operazioni asincrone.
- Shakmaty per gestione scacchistica.
- Stockfish tramite protocollo UCI.
- Apache ECharts per grafici.
- Argon2id per password.
- Evitare Python.

## Funzionalità

### 1. Account
- Login locale.
- Creazione e gestione profili.
- Password protette con Argon2id.
- Recupero tramite codice di backup.
- Preferenze e statistiche separate per account.

### 2. Scacchiera
- Scacchiera interattiva.
- Importazione e lettura PGN.
- Cronologia delle mosse.
- Navigazione tra le posizioni.
- Varianti e analisi.

### 3. Stockfish Engine Manager
- Installazione e aggiornamento di Stockfish.
- Supporto per motori personalizzati UCI.
- Gestione delle versioni.
- Gestione dei file NNUE e verifica integrità.
- Configurazione Threads, Hash, MultiPV, profondità e tempo.
- Possibilità di aggiungere altri motori in futuro.

Rispettare la licenza GPLv3 di Stockfish e gli obblighi di distribuzione.

### 4. Game Review
Dopo l'importazione di una partita, permettere l'analisi automatica configurabile.

Classificazioni:
- Brillante
- Ottima
- Migliore
- Eccellente
- Buona
- Teoria
- Unica
- Imprecisione
- Errore
- Blunder

Mostrare:
- Valutazione prima e dopo la mossa.
- Centipawn loss.
- Varianti migliori.
- Spiegazioni in italiano e inglese.
- Errori e occasioni mancate.

Documentare i criteri di classificazione, senza dichiarare equivalenza esatta con Chess.com.

### 5. Lichess
- Collegamento tramite API ufficiali.
- OAuth2 con PKCE.
- Importazione delle partite.
- Sincronizzazione automatica configurabile.
- Filtri per data, modalità, colore e risultato.
- Riconoscimento dei duplicati.
- Analisi automatica delle nuove partite.

Rispettare i limiti API e utilizzare un User-Agent identificativo. Non utilizzare scraping.

### 6. Statistiche
- Precisione media.
- Numero di errori e blunder.
- Statistiche per colore.
- Statistiche per apertura.
- Statistiche giornaliere, mensili e annuali.
- Grafici di valutazione.
- Confronto tra partite.
- Filtri interattivi.

### 7. Resource Manager
Rilevare CPU, core, thread e RAM disponibili.

Gestire automaticamente:
- Thread Stockfish.
- Memoria Hash.
- Numero di analisi contemporanee.
- Priorità dei processi.
- Riduzione delle risorse in background.
- Sospensione di nuovi lavori in caso di pressione critica.

Non promettere la ripresa esatta di una ricerca Stockfish interrotta: salvare il lavoro e ripartire dalla posizione quando necessario.

### 8. Temi e interfaccia
Temi disponibili:
- Obsidian
- Snow
- Midnight
- Liquid Glass

Consentire personalizzazione di colori, animazioni, scacchiera e pezzi.

Interfaccia moderna, elegante e professionale, con:
- Scacchiera a sinistra.
- Pannello di analisi a destra.
- Grafico valutazione.
- Cronologia mosse.
- Dashboard statistiche.

Supportare italiano e inglese.

### 9. Database e backup
- Database SQLite con migrazioni versionate.
- Salvataggio delle partite e delle analisi.
- Backup e ripristino.
- Esportazione di report PDF.
- Dati separati dalla cartella di installazione.

## Architettura prevista

src-tauri/
  src/
    commands/
    chess/
    engine/
    lichess/
    database/
    analysis/
    statistics/
    backup/
    accounts/
    settings/

src/
  components/
  pages/
  chessboard/
  charts/
  themes/
  localization/
  hooks/
  styles/

public/
tests/

## Regole di sviluppo

1. Prima di installare software, verifica cosa è già presente.
2. Non disinstallare o modificare programmi esistenti senza autorizzazione.
3. Non installare Python.
4. Utilizzare versioni stabili e compatibili delle dipendenze.
5. Non lasciare pulsanti finti o funzionalità simulate.
6. Gestire gli errori e registrare i log.
7. Scrivere test per le funzionalità importanti.
8. Compilare e verificare frequentemente.
9. Non dichiarare completata una funzionalità senza averla testata.
10. Spiegare in italiano cosa è stato fatto e quali problemi rimangono.

## Prima fase

Non iniziare subito a implementare tutte le funzionalità.

Prima:
1. Controlla Windows e gli strumenti già installati.
2. Verifica Git, Node.js, npm, Rust, Cargo, MSVC Build Tools e WebView2.
3. Installa soltanto ciò che manca, chiedendo conferma quando necessario.
4. Configura il progetto Tauri 2, React e TypeScript.
5. Configura SQLite.
6. Crea una prima schermata funzionante.
7. Verifica che il progetto compili e si avvii.

Procedi per fasi, mantenendo il progetto sempre compilabile.