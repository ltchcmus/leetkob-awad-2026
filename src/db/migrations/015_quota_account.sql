ALTER TABLE quota_reservations ADD COLUMN quota_account TEXT NOT NULL DEFAULT 'default';
CREATE INDEX quota_account_window ON quota_reservations(provider, quota_account, created_at);
ALTER TABLE jobs ADD COLUMN deferred_groq_account TEXT;
ALTER TABLE jobs ADD COLUMN manual_retry_at INTEGER;
ALTER TABLE jobs ADD COLUMN manual_retry_by TEXT;
