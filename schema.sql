-- The API creates this table by itself on first use, so you don't need to run this.
-- It's here for reference: one row per person per day, plus one 'prefs' row each for settings like exercise swaps.
CREATE TABLE IF NOT EXISTS entries (
  user TEXT NOT NULL,           -- the signed-in email
  key TEXT NOT NULL,            -- YYYY-MM-DD, or 'prefs'
  data TEXT NOT NULL,           -- the day as JSON: sets, erg splits, ticks, food, notes
  updated_at INTEGER NOT NULL,  -- when the phone or laptop last changed it (ms)
  server_ts INTEGER NOT NULL,   -- when the server stored it (ms), used to pull changes
  PRIMARY KEY (user, key)
);
CREATE INDEX IF NOT EXISTS entries_user_ts ON entries (user, server_ts);
