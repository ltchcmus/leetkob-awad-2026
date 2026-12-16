CREATE TABLE published_deduction_details (
  lab_id INTEGER NOT NULL,
  submission_id TEXT NOT NULL,
  constraint_id TEXT NOT NULL,
  constraint_text TEXT NOT NULL,
  evidence TEXT NOT NULL CHECK (json_valid(evidence)),
  reason TEXT NOT NULL,
  PRIMARY KEY (lab_id, submission_id, constraint_id),
  FOREIGN KEY (lab_id, submission_id) REFERENCES published_results(lab_id, submission_id)
) STRICT;

CREATE TABLE appeals (
  id TEXT PRIMARY KEY,
  lab_id INTEGER NOT NULL,
  submission_id TEXT NOT NULL,
  constraint_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (lab_id, submission_id, constraint_id),
  FOREIGN KEY (lab_id, submission_id) REFERENCES published_results(lab_id, submission_id)
) STRICT;

CREATE TABLE appeal_decisions (
  appeal_id TEXT PRIMARY KEY REFERENCES appeals(id),
  decision TEXT NOT NULL CHECK (decision IN ('accepted', 'rejected')),
  actor_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  decided_at INTEGER NOT NULL
) STRICT;
