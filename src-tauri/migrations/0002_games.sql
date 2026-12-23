CREATE TABLE games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_hash TEXT NOT NULL UNIQUE,
    source_name TEXT NOT NULL,
    event TEXT,
    site TEXT,
    game_date TEXT,
    round TEXT,
    white TEXT NOT NULL DEFAULT 'White',
    black TEXT NOT NULL DEFAULT 'Black',
    result TEXT NOT NULL DEFAULT '*',
    starting_fen TEXT NOT NULL,
    pgn TEXT NOT NULL,
    imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX games_date_idx ON games(game_date DESC);
CREATE INDEX games_players_idx ON games(white, black);

CREATE TABLE game_moves (
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL CHECK (ply > 0),
    san TEXT NOT NULL,
    fen_after TEXT NOT NULL,
    PRIMARY KEY (game_id, ply)
) STRICT;
