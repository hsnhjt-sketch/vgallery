CREATE TABLE IF NOT EXISTS votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  work_id INTEGER NOT NULL CHECK (work_id BETWEEN 1 AND 99),
  browser_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (work_id, browser_id)
);

CREATE INDEX IF NOT EXISTS idx_votes_work_id ON votes(work_id);
CREATE INDEX IF NOT EXISTS idx_votes_created_at ON votes(created_at);
