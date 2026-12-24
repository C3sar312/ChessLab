# Account e impostazioni

## Contratto

La schermata iniziale offre accesso Lichess tramite OAuth con PKCE, profilo pubblico Chess.com, account locale e modalità ospite. Il backend conserva il profilo attivo in memoria. Le operazioni sulla libreria usano il profilo attivo nel backend per selezionare le partite.

Il profilo locale contiene nome, hash Argon2id della password e hash del codice di recupero. Il codice in chiaro viene mostrato alla creazione. Il token Lichess resta in memoria durante la sessione. Chess.com richiede approvazione separata per OAuth, quindi il collegamento attuale legge soltanto dati pubblici.

## Viste e stati

- Accesso, creazione e recupero mostrano gli errori restituiti dal backend. Durante OAuth il browser esterno gestisce il consenso e il callback locale scade dopo tre minuti.
- Analisi mostra scacchiera, cronologia e varianti temporanee. Le varianti di una partita possono essere salvate con annotazioni e riaperte dalla stessa schermata. Libreria apre una partita del profilo attivo; Allenamento usa le revisioni salvate e Aperture esplora il repertorio locale CC0.
- Importazione accetta testo o file PGN fino a 20 MB. Per i profili online può recuperare PGN dalle API. Chess.com richiede la scelta del mese.
- Il pannello account in basso a destra apre il profilo. L’ingranaggio apre le impostazioni di aspetto, lingua e account.
- Le finestre mantengono fisso il contenitore. Cronologia, libreria e finestre di dialogo possono scorrere internamente.

## Criteri di accettazione

- Un profilo locale deve accedere con la password corretta e recuperarla con il codice.
- Una partita importata deve apparire nella libreria del profilo che l’ha importata.
- Il tema scelto e l’immagine del profilo devono essere recuperati alla successiva apertura dello stesso profilo.
- Il consenso Lichess, il rifiuto del consenso e il recupero dei PGN online richiedono una verifica con servizi reali.
