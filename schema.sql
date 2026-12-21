-- One row per day. Paste this into the D1 console once (see README).
CREATE TABLE IF NOT EXISTS days (
  date TEXT PRIMARY KEY,        -- YYYY-MM-DD
  data TEXT NOT NULL,           -- the day as JSON: sets, erg splits, ticks, food, notes
  updated_at INTEGER NOT NULL,  -- when the phone or laptop last changed it (ms)
  server_ts INTEGER NOT NULL    -- when the server stored it (ms), used to pull changes
);
CREATE INDEX IF NOT EXISTS days_server_ts ON days (server_ts);
