ALTER TABLE quota_policies ADD COLUMN tpd INTEGER CHECK (tpd IS NULL OR tpd >= 0);
