-- ZedPath D1 migration 0015: "Sign in with Google" on the website (product owner's decisions 2026-11-30: accounts stay
-- optional; a Google sign-up asks only for a username and consent; Google users get a recovery code too; never link
-- accounts by email; store only Google's subject id). Design: ZP-DOC-05 Section "Google sign-in".
--
-- A second way of signing in, exactly as 0003 planned: GOOGLE_LOGIN is a weak entity of ACCOUNT (1:1, its key is the
-- owner's account_id), beside password_login. Only Google's stable subject id ("sub") is stored: no email, no name, no
-- picture, no token. The username stays in password_login: a Google-only account gets a password_login row with an
-- unusable random verifier (as CR-007 demo accounts do), so sessions, /me and groups need no change, the username stays
-- unique in one place, and a recovery code can still set a password later. Deleted with the account (ON DELETE CASCADE).
-- google_sub is UNIQUE: one Google account reaches at most one NowWhat account. Printable ASCII only, 1 to 255 chars
-- (Google documents the subject as at most 255 case-sensitive ASCII characters).
CREATE TABLE google_login (
  account_id  INTEGER PRIMARY KEY REFERENCES account(account_id) ON DELETE CASCADE,
  google_sub  TEXT NOT NULL UNIQUE CHECK (length(google_sub) BETWEEN 1 AND 255 AND google_sub NOT GLOB '*[^!-~]*'),
  linked_at   TEXT NOT NULL
) STRICT;
