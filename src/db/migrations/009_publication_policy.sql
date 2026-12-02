ALTER TABLE labs ADD COLUMN publication_policy TEXT NOT NULL DEFAULT 'human_gate_v1'
  CHECK (publication_policy IN ('legacy_all_review', 'human_gate_v1'));

UPDATE labs
SET publication_policy = 'legacy_all_review'
WHERE id IN (SELECT lab_id FROM publications)
  AND id NOT IN (SELECT lab_id FROM human_gate_labs);
