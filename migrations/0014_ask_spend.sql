-- ZedPath D1 migration 0014: Ask's daily spend cap (Praveen 2026-11-28: "make the daily max spent across all users 3 usd").
-- ask_quota gains a third scope, SPEND: one row per day (client = 64 zeros, the whole service) whose `used` is that day's
-- Claude Haiku cost in micro-US-dollars, added from the token counts Anthropic returns. Reusing ask_quota keeps every daily
-- counter in one place, under the same day key and the same two-day clean-up; a separate table would duplicate both.
-- SQLite cannot change a CHECK in place, so the table is rebuilt and its rows copied.
CREATE TABLE ask_quota_new (
  day     TEXT    NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  scope   TEXT    NOT NULL CHECK (scope IN ('DEVICE','IP','SPEND')),
  client  TEXT    NOT NULL CHECK (length(client) = 64 AND client NOT GLOB '*[^0-9a-f]*'),
  used    INTEGER NOT NULL CHECK (used >= 0),
  CHECK (scope <> 'SPEND' OR client = '0000000000000000000000000000000000000000000000000000000000000000'),
  PRIMARY KEY (day, scope, client)
) STRICT, WITHOUT ROWID;
INSERT INTO ask_quota_new (day, scope, client, used) SELECT day, scope, client, used FROM ask_quota;
DROP TABLE ask_quota;
ALTER TABLE ask_quota_new RENAME TO ask_quota;
