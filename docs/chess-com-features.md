# Mappa delle funzioni Chess.com

Verificata il 23 dicembre 2026 consultando la [guida ufficiale alle funzioni](https://www.chess.com/article/view/chesscom-features), la documentazione di [Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work), [Analisi](https://support.chess.com/en/articles/8583757-how-do-i-use-game-analysis), [Explorer](https://support.chess.com/en/articles/8615183-what-is-the-game-explorer), [Puzzle](https://support.chess.com/en/articles/8608686-how-do-puzzles-work-on-chess-com) e [Lezioni](https://support.chess.com/en/articles/8609703-how-do-lessons-work-on-chess-com).

Questa mappa descrive aree funzionali comparabili. Non implica accesso ai servizi, dati, account o punteggi proprietari di Chess.com.

| Area | Funzioni documentate da Chess.com | ChessLab |
| --- | --- | --- |
| Gioco | Partite online e giornaliere, bot, tornei, varianti, club, leghe e simuls. | Studio locale della scacchiera e varianti. Avversari online e tornei richiedono un servizio separato. |
| Game Review | Precisione, classificazioni, grafico, momenti chiave, spiegazioni, righe suggerite e riprova. | Revisione con Stockfish, grafico e navigazione, badge, precisione stimata per colore, errori, occasioni mancate, mosse insidiose, righe suggerite e prova della prima scelta. Etichette e formula sono euristiche ChessLab. |
| Analisi | Righe del motore, grafico, suggerimenti, varianti e analisi manuale. | Analisi UCI locale, valutazioni e varianti temporanee. Frecce e salvataggio persistente delle varianti sono da completare. |
| Explorer | Mosse e risultati da partite di maestri, proprie partite e giocatori. | Identificazione delle aperture via dati CC0 Lichess; statistiche per mossa e archivio esplorabile sono da completare. |
| Puzzle | Puzzle giornalieri e a tema, rating, Rush, Battle e modalità personalizzate. | Non ancora disponibile. Priorità: esercizi derivati dalle occasioni mancate nelle proprie partite. |
| Lezioni | Corsi, percorsi, esercizi e video. | Non ancora disponibile. I contenuti e i video Chess.com non sono inclusi. |
| Statistiche | Precisione, prestazioni per tempo e apertura, pattern tattici, insight e classifiche. | Statistiche su partite, colori, aperture, periodi, precisione stimata ed errori; filtri e confronti aggiuntivi da completare. |
| Profilo e comunità | Profili, amici, club, chat e attività. | Profili locali e sincronizzazione/importazione Lichess. Comunità e chat richiedono un servizio online. |
| Personalizzazione | Temi per pezzi, scacchiera e sfondo. | Otto temi, colori, quattro set di pezzi e suoni. |

## Criteri Game Review ChessLab

- Precisione per colore: media della precisione stimata delle mosse valutabili, `100 × exp(−perdita_cp / 100)`. Le posizioni senza perdita confrontabile sono escluse.
- Occasione mancata: perdita superiore a 100 cp quando la prima linea precede la seconda di almeno 150 cp.
- Mossa insidiosa: mossa migliore del giocatore che lascia all'avversario una sola linea nettamente superiore secondo lo stesso margine di 150 cp.
- Errori, blunder, teoria, brillante e mossa unica seguono i criteri locali in [game-review.md](game-review.md). La profondità e il motore influenzano le classificazioni.

Queste regole non riproducono il punteggio o le classificazioni proprietarie Chess.com.

## Sequenza di sviluppo

1. Completare l'analisi: frecce, annotazioni e salvataggio delle varianti.
2. Costruire un Explorer usando dati ottenibili lecitamente e documentarne provenienza e limiti.
3. Aggiungere esercizi tattici generati dalle partite personali e poi sessioni di allenamento.
4. Aggiungere gioco locale contro un motore UCI, con orologio e livelli.
5. Estendere filtri e confronti statistici.
6. Valutare servizi online separati per gioco competitivo, tornei e comunità.

Ogni voce diventa disponibile dopo un flusso funzionante, gestione degli errori e verifica. Le API esterne devono rispettare termini, licenze e limiti d'uso; non è previsto scraping.
