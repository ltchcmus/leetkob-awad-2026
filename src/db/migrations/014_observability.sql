CREATE TABLE operational_events (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  service TEXT NOT NULL,
  stage TEXT NOT NULL,
  submission_id TEXT,
  attempt_id TEXT,
  duration_ms INTEGER NOT NULL,
  http_status INTEGER
) STRICT;
CREATE INDEX operational_events_submission ON operational_events(submission_id, at);
CREATE INDEX operational_events_window ON operational_events(at);

CREATE TABLE judge_slo_transitions (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('firing','recovered')),
  eligible INTEGER NOT NULL,
  within_target INTEGER NOT NULL
) STRICT;
