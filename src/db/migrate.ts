import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";

export function applyMigrations(db: DatabaseSync): void {
  for (const [version, file] of [
    [1, "001_pa3.sql"],
    [2, "002_persistence.sql"],
    [3, "003_model_dispatch.sql"],
    [4, "004_quota_reconciliation.sql"],
    [5, "005_quota_daily_tokens.sql"],
    [6, "006_human_gate_foundation.sql"],
    [7, "007_human_gate_sampling.sql"],
    [8, "008_human_gate_sample_integrity.sql"],
    [9, "009_publication_policy.sql"],
    [10, "010_published_results.sql"],
    [11, "011_auth.sql"],
    [13, "013_appeals.sql"],
    [14, "014_observability.sql"],
    [15, "015_quota_account.sql"],
  ] as const)
    applyMigration(db, version, file);
}

function applyMigration(db: DatabaseSync, version: number, file: string): void {
  const sql = readFileSync(
    new URL(`./migrations/${file}`, import.meta.url),
    "utf8",
  );
  const checksum = createHash("sha256").update(sql).digest("hex");
  const hasTracking = db
    .prepare(
      "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='schema_migrations'",
    )
    .get();
  const readApplied = () =>
    db
      .prepare("SELECT checksum FROM schema_migrations WHERE version = ?")
      .get(version);
  const assertChecksum = (checksumInDb: unknown) => {
    if (checksumInDb !== checksum)
      throw new Error(
        "Migration checksum changed; add a new migration instead.",
      );
  };
  const alreadyApplied = hasTracking && readApplied();
  if (alreadyApplied) {
    assertChecksum(alreadyApplied.checksum);
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL) STRICT",
    );
    const applied = readApplied();
    if (applied) assertChecksum(applied.checksum);
    if (!applied) {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(
        version,
        checksum,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}
