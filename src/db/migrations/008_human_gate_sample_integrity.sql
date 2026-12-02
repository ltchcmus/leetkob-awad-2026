CREATE TRIGGER human_gate_samples_require_local_pass
BEFORE INSERT ON human_gate_samples
FOR EACH ROW WHEN NOT EXISTS (
  SELECT 1
  FROM submissions s
  JOIN verdicts v ON v.submission_id = s.id
  WHERE s.id = NEW.submission_id
    AND s.lab_id = NEW.lab_id
    AND s.counted_id = NEW.counted_id
    AND v.constraint_id = NEW.constraint_id
    AND v.verdict = 'pass'
)
BEGIN
  SELECT RAISE(ABORT, 'human gate sample must reference a local pass verdict');
END;
