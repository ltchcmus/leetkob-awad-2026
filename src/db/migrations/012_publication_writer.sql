ALTER TABLE publications
ADD COLUMN writer_contract INTEGER NOT NULL DEFAULT 0
  CHECK (writer_contract IN (0, 1));

CREATE TRIGGER publications_require_current_writer
BEFORE INSERT ON publications
FOR EACH ROW WHEN NEW.writer_contract <> 1
BEGIN
  SELECT RAISE(ABORT, 'unsupported publication writer');
END;
