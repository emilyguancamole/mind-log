-- One row per entry. `payload` is opaque to the server (JSON today; could be ciphertext).
CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY,
  updated_at INTEGER NOT NULL,          -- last-writer-wins clock (ms), set by the client
  deleted    INTEGER NOT NULL DEFAULT 0, -- tombstone flag; payload is emptied on delete
  payload    TEXT NOT NULL,
  seq        INTEGER NOT NULL            -- server change counter; clients pull "everything after seq N"
);
CREATE INDEX IF NOT EXISTS entries_seq ON entries (seq);
