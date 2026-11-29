import { existsSync } from "node:fs";
import { WorkflowRepository } from "../db/workflow-repository.ts";
import { DurableLedger } from "../db/durable-ledger.ts";

const path = process.env.DATABASE_PATH;
if (!path || !existsSync(path))
  throw new Error("An existing database is required");
const repo = new WorkflowRepository(path);
try {
  const [reservationId, operator, tokens, evidenceRef, reason] =
    process.argv.slice(2);
  if (reservationId === "--list") {
    console.info(
      JSON.stringify(
        repo.db
          .prepare(
            "SELECT id,attempt_id,lab_id,provider,created_at,state FROM quota_reservations WHERE state IN ('reserved','uncertain') ORDER BY created_at",
          )
          .all(),
      ),
    );
  } else {
    if (
      !reservationId ||
      !operator ||
      !tokens ||
      !/^\d+$/u.test(tokens) ||
      !evidenceRef ||
      !reason
    )
      throw new Error(
        "Usage: --list or <reservation-id> <operator> <verified-tokens> <evidence-ref> <reason>",
      );
    const outcome = new DurableLedger(repo.db).reconcileVerifiedUsage({
      reservationId,
      operator,
      tokens: Number(tokens),
      evidenceRef,
      reason,
      now: Date.now(),
    });
    console.info(JSON.stringify({ reservationId, outcome }));
  }
} finally {
  repo.close();
}
