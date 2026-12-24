# Codex Handoff — ChessLab

## Cosa è stato aggiornato
- Aggiunto THIRD-PARTY-NOTICES.md nella root per allinearsi agli obblighi informativi della licenza GPL-3.0.
- Chiarito nel README.md il link alle Releases e la presenza della release ChessLab 0.1.0.
- Rimossa/esclusa la dipendenza da AGENTS.md dal tracciamento Git.
- Aggiunta la persistenza delle varianti alternative delle partite, con annotazioni modificabili e isolamento dei dati per profilo.
- Il backend valida le mosse UCI, ricostruisce SAN e FEN e impedisce di salvare varianti illegali.
- Aggiunta la migrazione SQLite 0010 e aggiornato il controllo versione dei backup.
- Registrati i comandi Tauri per elencare, salvare e annotare le varianti.
- Aggiornati README e documentazione del flusso account e della roadmap.
- Aggiunta la vista Allenamento: esercizi offline dalle posizioni prima di occasioni mancate, errori e blunder nelle revisioni salvate.
- La rete NNUE incorporata nel binario ufficiale della versione Stockfish selezionata viene esportata tramite UCI, verificata e installata automaticamente; se sono disponibili più reti, la più grande è pre-selezionata e le alternative mostrano la dimensione in MiB.
- Aggiunto Explorer offline del repertorio di aperture CC0, con conteggi delle linee locali per mossa (non statistiche di partite).
- Verificato che le statistiche già supportano filtri per colore, apertura e date, periodi e confronto; nessuna duplicazione aggiunta.
- Allineati i riferimenti dei temi a undici e aggiornate le descrizioni delle funzioni.
- Le statistiche richieste sono già presenti; eventuali estensioni future dovrebbero aggiungere un filtro realmente nuovo, non replicare quelli esistenti.
- Rifinite le schermate Analisi, Allenamento e Aperture con gerarchia e navigazione coerenti, cornici scacchiera condivise e layout adattivo.
- La direzione visiva usa le variabili dei temi ChessLab e convenzioni di navigazione familiari; non copiare marchio, asset o styling proprietari di Chess.com.

## Note per Codex
- Non ricreare o reintrodurre AGENTS.md a meno che non venga richiesto esplicitamente.
