CREATE TABLE engine_registry (
    path TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    release_tag TEXT,
    nnue_path TEXT,
    nnue_sha256 TEXT
);
INSERT INTO engine_registry(path, name, nnue_path, nnue_sha256)
SELECT path, name, nnue_path, nnue_sha256 FROM engine_config;
