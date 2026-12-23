ALTER TABLE games ADD COLUMN owner_key TEXT NOT NULL DEFAULT 'guest';
CREATE INDEX games_owner_date_idx ON games(owner_key, imported_at DESC);
