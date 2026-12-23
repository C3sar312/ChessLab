CREATE TABLE review_checkpoints (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    checkpoint_json TEXT NOT NULL
) STRICT;
