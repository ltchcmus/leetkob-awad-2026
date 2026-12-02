CREATE TABLE published_results (
  lab_id INTEGER NOT NULL REFERENCES publications(lab_id),
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  student_id TEXT NOT NULL,
  judge_status TEXT NOT NULL,
  score_tenths INTEGER NOT NULL CHECK (score_tenths BETWEEN 0 AND 100),
  deductions TEXT NOT NULL CHECK (json_valid(deductions)),
  published_at TEXT NOT NULL,
  PRIMARY KEY (lab_id, submission_id)
) STRICT;

CREATE INDEX published_results_student_submission
  ON published_results(student_id, submission_id);
