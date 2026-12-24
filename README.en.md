<div align="center">



# ChessLab



**Native Windows x64 desktop chess analysis app powered by a local Stockfish engine.**



[![Latest Release](https://img.shields.io/github/v/release/C3sar312/ChessLab?label=Release&color=blue)](https://github.com/C3sar312/ChessLab/releases/latest)

[![Windows CI](https://github.com/C3sar312/ChessLab/actions/workflows/windows.yml/badge.svg)](https://github.com/C3sar312/ChessLab/actions/workflows/windows.yml)

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

![Platform](https://img.shields.io/badge/Platform-Windows%20x64-0078D6?logo=windows&logoColor=white)

![Stack](https://img.shields.io/badge/Stack-Tauri%202%20%7C%20React%20%7C%20Rust-orange)



[📥 **Download latest release**](https://github.com/C3sar312/ChessLab/releases/latest) · [📖 Documentation](docs/) · [🐛 Report a bug](https://github.com/C3sar312/ChessLab/issues) · [🇮🇹 Leggi in Italiano](README.md)



![ChessLab Preview](docs/images/preview-en.png)



</div>



---



### Why ChessLab?

- **Local engine with SHA-256 verification:** download and manage Stockfish directly from official releases or add custom UCI engines.

- **Transparent Game Review:** key-move navigation, on-board move badges, and accuracy estimates based on documented heuristics.

- **Your data stays yours:** local SQLite storage (separate from the installation folder), PGN import, and backup/restore.

- **Bilingual & modern UI:** English/Italian interface, 11 built-in themes, and adaptive layout.



## Windows Setup and Distribution



For development, run `npm.cmd ci` and `npm.cmd run tauri dev`. For a release build, run `npm.cmd run tauri build`. The executable is placed in `src-tauri/target/release/chesslab.exe` and installers are generated under `src-tauri/target/release/bundle/`. Compiled frontend assets go to `target/frontend-dist`.



The Windows build uses the GUI subsystem even in debug mode. Release builds store data in AppData. On the first direct launch from `src-tauri/target/release`, if the production database does not exist, a snapshot of the dev database in `target/dev-data` is copied and verified while leaving the original intact. To move data between computers, use backup and restore in Settings.



The `.github/workflows/windows.yml` workflow verifies the code and builds an NSIS installer as a GitHub Actions artifact without automatically publishing a release. Before public distribution, check dependency licenses, provide the notices and source code required by the GPL, and consider code signing. Stockfish engines are downloaded on demand from official releases with SHA-256 verification.



## Board and Game Review



Select a piece and click a highlighted square, or drag and drop it. Left/Right arrow keys navigate history, and Home/End jump to the start or end. Analyzed moves display their classification badge in the top-right corner of the destination square. Game Review also offers key-move navigation and the option to try the engine's top choice. Classifications are documented by ChessLab in `docs/` and may differ from Chess.com.



Under Settings → Appearance you can choose theme, piece set, animations, and sound. Under Game Review → Engine and Resources you can browse Stockfish builds for Windows with available checksums and register other local UCI executables. NNUE networks bundled with the selected version are installed and verified automatically; the largest is selected when multiple networks are available, and you can switch to a smaller one. Each network size is shown in MiB.



## Phase 1 Status



The account workflow, desktop views, and settings are described in [docs/account-workflow.md](docs/account-workflow.md). Lichess login requires browser consent. Chess.com linking uses the public profile while awaiting OAuth approval.



- [x] React and TypeScript project with Vite.

- [x] Tauri 2 desktop shell and Rust logging.

- [x] Tokio and SQLx with SQLite, data directory separate from installation, and versioned migrations.

- [x] Bilingual interface with chessboard, library, and analysis panel.

- [x] Standard PGN import with legal SAN validation, starting FEN, metadata, and per-move positions.

- [x] SHA-256 deduplication and transactional saving of games and moves in SQLite.

- [x] History navigation, legal moves on the board, promotion, and temporary local variations.

- [x] Import by pasting PGN text directly (including multiple games) or reading from the clipboard.

- [x] Obsidian, Snow, Midnight, and Liquid Glass themes with persistent selection and adaptive layout.

- [x] Game Review with keyboard navigation, on-board badges, estimated accuracy per color, key moments, missed opportunities, and tricky moves.

- [x] Verified frontend lint/build, Rust formatting, and available Rust tests.

- [ ] Manual verification of the paste/import flow in the desktop window.



The Chess.com feature map compares documented workflows with what is available in ChessLab and outlines upcoming phases: [docs/chess-com-features.md](docs/chess-com-features.md).



In development mode, the database is stored in `target/dev-data/chesslab.sqlite3`. Production builds use the user's Tauri data directory.



## Planned Features and Status



1. **Local accounts:** profiles, Argon2id passwords, backup-code recovery, preferences, and per-account statistics.

2. **Board and games:** PGN import, history, position navigation, and persistent annotated alternative variations are available.
3. **Study:** local opening-line exploration from the bundled CC0 repertoire, plus offline exercises generated from saved review mistakes. Repertoire counts are line counts, not game statistics.
4. **Stockfish and UCI engines:** Stockfish installation/updates, custom engines and versions, NNUE files with integrity checks, Threads/Hash/MultiPV/depth/time configuration, and extensibility to other engines while complying with GPLv3 obligations.
5. **Game Review:** configurable automatic analysis, arrow navigation, eval graph, variations, badges, estimated accuracy per color, key moments, mistakes, missed opportunities, and tricky replies. Classifications are documented ChessLab heuristics, not Chess.com proprietary scores.
6. **Lichess:** official APIs, OAuth2 with PKCE, configurable import/sync, filters by date/mode/color/result, deduplication, and automatic analysis of new games (respecting API limits and User-Agent; no scraping).
7. **Statistics:** average accuracy, mistakes/blunders, color, opening, daily/monthly/yearly periods, ECharts evaluation graphs, comparisons, and interactive filters are available.
8. **Resource Manager:** CPU/core/thread/RAM detection, automatic management of Stockfish threads, Hash, concurrency, and priority, background throttling, and pausing new jobs under critical pressure. Saved jobs restart from the position rather than promising exact mid-search resumption.
9. **Themes and UI:** 11 themes and adaptive layout are available; granular customization of colors, animations, board/pieces, graphs, and dashboard are still planned. Italian and English.
10\. **Data and reports:** SQLite/SQLx with migrations, persistent games/analysis, backup/restore, and PDF export. User data stored outside the installation folder.



## Planned Architecture



- `src-tauri/src/`: `commands`, `chess`, `engine`, `lichess`, `database`, `analysis`, `statistics`, `backup`, `accounts`, `settings`.

- `src/`: `components`, `pages`, `chessboard`, `charts`, `themes`, `localization`, `hooks`, `styles`.

- `src-tauri/migrations/`: SQLx SQLite migrations.

- `public/`: static assets; `tests/`: tests for key features.



## Development



Windows Tauri prerequisites: Rust stable `x86_64-pc-windows-msvc`, Visual Studio C++ Build Tools, Node.js, and WebView2. Frontend commands: `npm.cmd run dev`, `npm.cmd run build`; desktop: `npm.cmd run tauri dev`. To create portable and release installers with remapped local paths, run `npm.cmd run build:windows`.



## License and Third-Party Components



ChessLab is distributed under GPL-3.0-or-later; the full text is in [LICENSE](LICENSE). Third-party notices, opening data provenance, and instructions to rebuild the binaries are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Releases publish installers alongside the corresponding source code in the GitHub tag.



Stockfish is not bundled in the installer: the app downloads it on demand from official releases with SHA-256 verification. Stockfish remains GPLv3 and retains its own notices and obligations; its source code is available from the official project linked inside the app.



