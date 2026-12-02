CREATE TABLE account_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE CHECK(length(username) BETWEEN 3 AND 64),
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 120),
  password_hash TEXT NOT NULL,
  password_salt BLOB NOT NULL CHECK(length(password_salt) = 16),
  kdf_n INTEGER NOT NULL CHECK(kdf_n BETWEEN 16384 AND 16384),
  kdf_r INTEGER NOT NULL CHECK(kdf_r BETWEEN 8 AND 8),
  kdf_p INTEGER NOT NULL CHECK(kdf_p BETWEEN 1 AND 1),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0,1)),
  created_at INTEGER NOT NULL,
  changed_at INTEGER NOT NULL
) STRICT;

CREATE TABLE account_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash BLOB NOT NULL UNIQUE CHECK(length(token_hash) = 32),
  csrf_hash BLOB NOT NULL CHECK(length(csrf_hash) = 32),
  created_at INTEGER NOT NULL,
  last_activity_at INTEGER NOT NULL,
  idle_expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK(idle_expires_at <= absolute_expires_at)
) STRICT;
CREATE INDEX account_sessions_active ON account_sessions(user_id, revoked_at, idle_expires_at);

CREATE TABLE authentication_audit (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  event TEXT NOT NULL CHECK(event IN ('login','logout','password_changed','registered','login_rejected')),
  at INTEGER NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}'
) STRICT;

CREATE TABLE login_throttles (
  subject_hash BLOB PRIMARY KEY CHECK(length(subject_hash) = 32),
  failures INTEGER NOT NULL CHECK(failures BETWEEN 1 AND 10),
  blocked_until INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TRIGGER revoke_sessions_on_account_disable
AFTER UPDATE OF status ON account_credentials
WHEN NEW.status <> 'active'
BEGIN
  UPDATE account_sessions
  SET revoked_at = COALESCE(revoked_at, NEW.changed_at)
  WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER revoke_sessions_on_role_change
AFTER UPDATE OF role ON users
WHEN NEW.role <> OLD.role
BEGIN
  UPDATE account_sessions
  SET revoked_at = COALESCE(revoked_at, unixepoch() * 1000)
  WHERE user_id = NEW.id;
END;
