# Game Review

## Contratto

Il motore è un processo UCI separato. ChessLab conserva il percorso del motore
in SQLite e propone release ufficiali verificabili di Stockfish per Windows x64.
Il pacchetto viene verificato tramite il digest SHA-256 pubblicato da GitHub.
La licenza e il collegamento al codice sorgente accompagnano il motore.

La revisione riceve ID partita, profondità e limiti di risorse. Il backend
verifica la proprietà della partita, analizza le posizioni in ordine e salva
valutazioni dalla prospettiva del bianco, variante principale e perdita in
centipawn dalla prospettiva di chi ha giocato. La cancellazione interrompe il
processo. Una revisione incompleta non viene pubblicata come completa.

La schermata Analisi mostra installazione/configurazione, avvio e annullamento,
stato di avanzamento, grafico e dettagli della mossa selezionata. Stati previsti
sono motore assente, caricamento, errore, revisione disponibile e completata.
Il grafico permette di raggiungere una posizione.

## Classificazione

Le soglie indicano perdita rispetto alla valutazione prima della mossa,
normalizzata per il giocatore al tratto. Sono euristiche ChessLab e non una
replica delle classificazioni di altri servizi. I punteggi di matto sono
conservati separatamente e non convertiti in centipawn arbitrari. Per i casi
senza due valutazioni confrontabili la classificazione rimane indeterminata.

## Accettazione

Verificare il protocollo UCI con Stockfish reale, la prospettiva dei punteggi,
la persistenza, l'annullamento, la navigazione e la gestione del motore assente.
Il riconoscimento di teoria, brillante e unica richiede criteri aggiuntivi
rispetto alla sola perdita di centipawn.

Le categorie applicate sono migliore quando coincide con la prima variante
del motore, ottima fino a 10 cp, eccellente fino a 25, buona fino a 50,
imprecisione fino a 100, errore fino a 200 e blunder oltre 200. I confronti
con punteggi di matto senza una mossa migliore identificabile restano senza
classificazione.

La teoria riconosce le posizioni del repertorio CC0 di
[Lichess](https://github.com/lichess-org/chess-openings), versione
`48a8c0e733facfdc9a3723fe882e51ec28014074`, incluse le trasposizioni.
Il repertorio è conservato in `src-tauri/data/openings` con la licenza.
La categoria unica richiede che la prima scelta superi la seconda di almeno
150 centipawn. Brillante è una stima restrittiva. La prima scelta offre
almeno due pedoni netti in materiale a una cattura legale e conserva una
valutazione di almeno -50 centipawn per chi gioca. Queste categorie restano
euristiche e dipendono dalla profondità del motore.

La precisione stimata per ciascun colore è la media delle sole mosse con una
perdita confrontabile: `100 * exp(-perdita_cp / 100)`. Occasione mancata usa
una perdita superiore a 100 cp quando la prima linea precede la seconda di
almeno 150 cp. Mossa insidiosa indica una mossa migliore del giocatore dopo
la quale l'avversario ha una sola linea che precede la seconda di almeno 150
cp. Queste etichette sono euristiche ChessLab, influenzate dalla profondità
MultiPV e dal motore; non dichiarano equivalenza con Chess.com.

Durante una revisione vengono salvati punti di ripresa ogni otto semimosse.
Una ricerca UCI interrotta riparte dalla posizione salvata. Quando la finestra
perde il focus, il motore viene riavviato con priorità ridotta e limiti di
risorse inferiori al successivo controllo tra posizioni. In caso di pressione
critica della memoria il lavoro viene sospeso e può essere riavviato.

## Statistiche

Le statistiche di precisione delle partite usano la stessa formula: la media
pesa ogni mossa allo stesso modo. È una misura locale orientativa. Le mosse
senza perdita confrontabile sono escluse dalla media. Le statistiche per
colore riguardano il colore della mossa. Le aperture assenti nel PGN rimangono
sconosciute. Le partite già importate prima della migrazione possono non avere
un'apertura registrata.

## Allenamento dalle revisioni

La vista Allenamento genera esercizi offline dalle posizioni prima di mosse
classificate come occasione mancata, errore o blunder. La soluzione deriva
dalla prima linea migliore salvata nella revisione; non viene effettuata una
nuova ricerca del motore. Sono proposti fino a 100 esercizi delle partite
revisionate più recenti. I tentativi e i progressi non sono persistenti.
