ALTER TABLE human_gate_labs ADD COLUMN sample_id TEXT;
ALTER TABLE human_gate_labs ADD COLUMN sample_seed BLOB;
ALTER TABLE human_gate_labs ADD COLUMN sampled_at INTEGER;
CREATE UNIQUE INDEX human_gate_labs_sample_id ON human_gate_labs(sample_id) WHERE sample_id IS NOT NULL;
