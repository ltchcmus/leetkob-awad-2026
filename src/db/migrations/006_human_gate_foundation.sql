CREATE TABLE human_gate_labs (
  lab_id INTEGER PRIMARY KEY REFERENCES labs(id),
  state TEXT NOT NULL CHECK(state IN ('open','freezing','frozen','published')),
  policy_version TEXT NOT NULL,
  eligible_pass_count INTEGER CHECK(eligible_pass_count IS NULL OR eligible_pass_count >= 0),
  required_sample_count INTEGER CHECK(required_sample_count IS NULL OR required_sample_count >= 0),
  verdict_set_fingerprint TEXT,
  sample_seed_digest TEXT,
  frozen_at INTEGER,
  CHECK(required_sample_count IS NULL OR eligible_pass_count IS NOT NULL),
  CHECK(frozen_at IS NULL OR state IN ('frozen','published'))
) STRICT;

CREATE TABLE human_gate_samples (
  lab_id INTEGER NOT NULL REFERENCES human_gate_labs(lab_id),
  counted_id INTEGER NOT NULL REFERENCES counted_submissions(id),
  submission_id TEXT NOT NULL,
  constraint_id TEXT NOT NULL,
  selected_at INTEGER NOT NULL,
  PRIMARY KEY(lab_id, submission_id, constraint_id),
  UNIQUE(lab_id, counted_id, constraint_id),
  FOREIGN KEY(submission_id, constraint_id) REFERENCES verdicts(submission_id, constraint_id)
) STRICT;
CREATE INDEX human_gate_samples_counted ON human_gate_samples(lab_id, counted_id);

CREATE TABLE review_obligations (
  review_id TEXT PRIMARY KEY REFERENCES reviews(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,
  counted_id INTEGER NOT NULL REFERENCES counted_submissions(id),
  constraint_id TEXT NOT NULL,
  classification TEXT NOT NULL CHECK(classification IN ('legacy_all','mandatory_violation','mandatory_unsure','sampled_pass')),
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','invalidated')),
  created_at INTEGER,
  invalidated_at INTEGER,
  UNIQUE(submission_id, constraint_id),
  FOREIGN KEY(submission_id, constraint_id) REFERENCES verdicts(submission_id, constraint_id),
  CHECK((state = 'active' AND invalidated_at IS NULL) OR (state = 'invalidated' AND invalidated_at IS NOT NULL))
) STRICT;
CREATE INDEX review_obligations_counted ON review_obligations(counted_id, state);

INSERT INTO review_obligations(review_id, submission_id, counted_id, constraint_id, classification, created_at)
SELECT r.id, r.submission_id, s.counted_id, r.constraint_id,
  CASE v.verdict
    WHEN 'violation' THEN 'mandatory_violation'
    WHEN 'unsure' THEN 'mandatory_unsure'
    ELSE 'legacy_all'
  END,
  r.reviewed_at
FROM reviews r
JOIN submissions s ON s.id = r.submission_id
JOIN verdicts v ON v.submission_id = r.submission_id AND v.constraint_id = r.constraint_id;
