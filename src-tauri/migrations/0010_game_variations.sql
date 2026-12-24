CREATE TABLE game_variations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    owner_key TEXT NOT NULL,
    start_ply INTEGER NOT NULL CHECK (start_ply >= 0),
    moves_json TEXT NOT NULL,
    annotation TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (game_id, owner_key, start_ply, moves_json)
) STRICT;

CREATE INDEX game_variations_owner_idx ON game_variations(owner_key, game_id, start_ply);
