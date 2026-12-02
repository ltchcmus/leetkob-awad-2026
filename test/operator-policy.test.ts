import assert from "node:assert/strict";
import { test } from "node:test";
import { workflowFixture } from "./helpers/workflow.ts";
import { DurableLedger } from "../src/db/durable-ledger.ts";
import {
  ensureOperatorPolicies,
  validateOperatorPolicies,
} from "../src/worker/operator-policy.ts";
const policy = {
  provider: "groq",
  maxCalls: 10,
  maxTokens: 1000,
  maxCostMicrousd: 0,
  requestsPerMinute: 5,
  requestsPerDay: 10,
  tokensPerMinute: 1000,
  tokensPerDay: 1000,
  concurrency: 1,
  verifiedFree: true,
};
test("operator policy requires an explicit positive daily token bound", () => {
  const { tokensPerDay: unused, ...rest } = policy;
  void unused;
  assert.throws(() => validateOperatorPolicies([rest]));
  assert.throws(() =>
    validateOperatorPolicies([{ ...policy, tokensPerDay: 0 }]),
  );
  assert.throws(() =>
    validateOperatorPolicies([{ ...policy, verifiedFree: false }]),
  );
});
test("adding daily limits preserves uncertain reservations and existing lower caps", (t) => {
  const { repo, labId, now } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  const { tokensPerDay: unused, ...legacy } = policy;
  void unused;
  ledger.configure({ ...legacy, labId });
  const reservation = ledger.reserveAttempt({
    labId,
    provider: "groq",
    attemptId: "preserve",
    reservedTokens: 500,
    now,
  });
  assert.ok(reservation.allowed);
  ledger.settleAttempt({
    reservationId: reservation.reservationId,
    outcome: "uncertain",
  });
  const before = repo.db.prepare("SELECT * FROM quota_reservations").all();
  ensureOperatorPolicies(repo, labId, validateOperatorPolicies([policy]));
  assert.deepEqual(
    repo.db.prepare("SELECT * FROM quota_reservations").all(),
    before,
  );
  assert.equal(
    repo.db.prepare("SELECT tpd FROM quota_policies").get()?.tpd,
    1000,
  );
  ensureOperatorPolicies(repo, labId, [{ ...policy, tokensPerDay: 500 }]);
  ensureOperatorPolicies(repo, labId, [policy]);
  assert.equal(
    repo.db.prepare("SELECT tpd FROM quota_policies").get()?.tpd,
    500,
  );
  assert.deepEqual(
    repo.db.prepare("SELECT * FROM quota_reservations").all(),
    before,
  );
});
