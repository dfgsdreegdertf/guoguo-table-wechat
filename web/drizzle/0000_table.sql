CREATE TABLE entries (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('order', 'task', 'dish')),
  data TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL
);
