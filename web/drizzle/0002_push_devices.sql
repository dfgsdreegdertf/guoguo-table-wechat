CREATE TABLE table_push_devices (
  endpoint TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  tested_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX table_push_devices_account_idx ON table_push_devices (account_id);
