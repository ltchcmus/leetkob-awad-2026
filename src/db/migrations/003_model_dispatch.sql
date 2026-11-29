CREATE TABLE model_dispatches (
  attempt_id TEXT NOT NULL REFERENCES attempts(id),
  provider TEXT NOT NULL,
  reservation_id TEXT REFERENCES quota_reservations(id),
  started_at INTEGER NOT NULL,
  requested_model TEXT NOT NULL,
  transport_outcome TEXT,
  final_log TEXT CHECK(final_log IS NULL OR json_valid(final_log)),
  PRIMARY KEY(attempt_id, provider)
) STRICT;
