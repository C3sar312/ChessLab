# Avvisi sui componenti di terze parti

## Dipendenze Rust scacchistiche

ChessLab usa `shakmaty 0.30.3` e `pgn-reader 0.29.2`, entrambi distribuiti con licenza GPL-3.0-or-later. I metadati delle versioni e gli hash sono fissati in `src-tauri/Cargo.lock`; i sorgenti delle dipendenze si scaricano dal registry crates.io durante la compilazione. Il testo completo della licenza applicata a ChessLab è in `LICENSE`.

- [shakmaty su crates.io](https://crates.io/crates/shakmaty/0.30.3)
- [pgn-reader su crates.io](https://crates.io/crates/pgn-reader/0.29.2)

## Dati di apertura

I file TSV in `src-tauri/data/openings` provengono dal repository [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), revisione `48a8c0e733facfdc9a3723fe882e51ec28014074`, con licenza CC0 1.0. Una copia della licenza è conservata accanto ai dati in `src-tauri/data/openings/COPYING.txt`.

## Stockfish

Stockfish non è incluso nei file di ChessLab. L'app propone il download su richiesta dalle release ufficiali e verifica il digest SHA-256. Stockfish è GPLv3; il codice sorgente e gli avvisi sono forniti dal progetto Stockfish insieme alle proprie release.

## Altre dipendenze

Le dipendenze Rust e JavaScript aggiuntive, con le versioni risolte, sono elencate rispettivamente in `src-tauri/Cargo.lock` e `package-lock.json`. Consultare i metadati di licenza pubblicati dai relativi progetti per gli avvisi specifici.

## Riproduzione delle release Windows

Dal tag della release installare i prerequisiti documentati nel README, eseguire `npm.cmd ci` e quindi `npm.cmd run tauri -- build --bundles nsis`. Il sorgente del tag e gli script di compilazione costituiscono il riferimento per i binari allegati alla stessa release.
