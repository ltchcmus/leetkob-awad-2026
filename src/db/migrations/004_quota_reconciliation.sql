CREATE TABLE quota_reconciliation_audit (
  reservation_id TEXT PRIMARY KEY REFERENCES quota_reservations(id),
  operator TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence_ref TEXT NOT NULL,
  reconciled_at INTEGER NOT NULL,
  tokens INTEGER NOT NULL CHECK(tokens >= 0)
) STRICT;
