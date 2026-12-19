import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { DurableLedger } from "../src/db/durable-ledger.ts";
import type { QuotaPolicy } from "../src/db/durable-ledger.ts";
import { workflowFixture } from "./helpers/workflow.ts";

const base = {
  maxCalls: 50,
  maxTokens: 10000,
  maxCostMicrousd: 0,
  verifiedFree: true,
  requestsPerMinute: 10,
  requestsPerDay: 30,
  tokensPerMinute: 2000,
  tokensPerDay: 5000,
  concurrency: 3,
};

function fixture(t: TestContext) {
  const f = workflowFixture(t);
  const ledger = new DurableLedger(f.repo.db);
  function configure(
    labId = f.labId,
    provider = "fixture",
    caps: Partial<QuotaPolicy> = {},
  ) {
    ledger.configure({ ...base, labId, provider, ...caps });
  }
  const reserve = (
    attemptId = randomUUID(),
    reservedTokens = 100,
    now = f.now,
    labId = f.labId,
    provider = "fixture",
  ) =>
    ledger.reserveAttempt({ attemptId, reservedTokens, now, labId, provider });
  const secondLab = () =>
    Number(
      f.repo.db
        .prepare(
          "INSERT INTO labs (class_id,deadline) SELECT class_id,deadline FROM labs WHERE id=?",
        )
        .run(f.labId).lastInsertRowid,
    );
  configure();
  return { ...f, ledger, configure, reserve, secondLab };
}

test("fallback providers share a single lab call budget", (t) => {
  const f = fixture(t);
  f.configure(f.labId, "fixture", { maxCalls: 1 });
  f.configure(f.labId, "fallback", { maxCalls: 2 });
  assert.ok(f.reserve().allowed);
  assert.deepEqual(f.reserve(randomUUID(), 100, f.now, f.labId, "fallback"), {
    allowed: false,
    reason: "lab_budget",
  });
});

test("Groq quota follows the approved account while lab budget and old unsettled usage survive a switch", (t) => {
  const f = fixture(t);
  f.configure(f.labId, "groq", {
    maxCalls: 2,
    requestsPerDay: 1,
    concurrency: 1,
  });
  const reserve = (quotaAccount?: string) =>
    f.ledger.reserveAttempt({
      labId: f.labId,
      provider: "groq",
      attemptId: randomUUID(),
      reservedTokens: 100,
      now: f.now,
      schedule: true,
      ...(quotaAccount && { quotaAccount }),
    });
  const old = reserve();
  assert.ok(old.allowed);
  assert.deepEqual(reserve("default"), {
    allowed: false,
    reason: "provider_quota",
    limit: "daily_requests",
  });
  assert.ok(reserve("verified-other").allowed);
  assert.deepEqual(reserve("verified-third"), {
    allowed: false,
    reason: "lab_budget",
  });
  assert.equal(
    f.repo.db
      .prepare("SELECT state FROM quota_reservations WHERE id=?")
      .get(old.reservationId)?.state,
    "reserved",
  );
});

test("a six-hour Groq Retry-After applies only to the account that received it", (t) => {
  const f = fixture(t);
  f.configure(f.labId, "groq");
  f.enqueue();
  const claim = f.repo.claimJob("lane", { now: f.now, leaseMs: 30_000 });
  assert.ok(claim);
  const reserve = (attemptId: string, quotaAccount: string, now = f.now) =>
    f.ledger.reserveAttempt({
      provider: "groq",
      labId: f.labId,
      attemptId,
      quotaAccount,
      now,
      reservedTokens: 100,
      schedule: true,
    });
  const dispatched = reserve(claim.attemptId, "default");
  assert.ok(
    dispatched.allowed &&
      f.ledger.beginDispatch(dispatched.reservationId, "fixture", f.now),
  );
  const until = f.now + 6 * 60 * 60_000;
  f.ledger.settleAttempt({
    reservationId: dispatched.reservationId,
    outcome: "uncertain",
    transportOutcome: "rate_limit",
    httpStatus: 429,
    transportLog: JSON.stringify({ httpStatus: 429, providerRetryAt: until }),
  });
  assert.deepEqual(reserve(randomUUID(), "default"), {
    allowed: false,
    reason: "provider_quota",
    limit: "provider_cooldown",
    retryAt: until,
  });
  assert.ok(reserve(randomUUID(), "verified-other").allowed);
  assert.ok(reserve(randomUUID(), "default", until).allowed);
});

test("a second configured provider cannot spend the same lab token budget again", (t) => {
  const f = fixture(t);
  f.configure(f.labId, "fixture", { maxTokens: 250 });
  f.configure(f.labId, "fallback", { maxTokens: 400 });
  assert.ok(f.reserve(randomUUID(), 220).allowed);
  assert.deepEqual(f.reserve(randomUUID(), 31, f.now, f.labId, "fallback"), {
    allowed: false,
    reason: "lab_budget",
  });
});

test("provider RPM is shared by distinct labs and reopens exactly when the minute expires", (t) => {
  const f = fixture(t);
  const other = f.secondLab();
  f.configure(f.labId, "fixture", { requestsPerMinute: 1 });
  f.configure(other);
  const first = f.reserve();
  assert.ok(first.allowed);
  f.ledger.settleAttempt({
    reservationId: first.reservationId,
    usage: { tokens: 50, costMicrousd: 0 },
    outcome: "success",
  });
  assert.deepEqual(f.reserve(randomUUID(), 100, f.now + 59999, other), {
    allowed: false,
    reason: "provider_quota",
  });
  assert.ok(f.reserve(randomUUID(), 100, f.now + 60000, other).allowed);
});

test("provider request-per-day limits survive new labs and a fresh minute", (t) => {
  const f = fixture(t);
  const other = f.secondLab();
  f.configure(f.labId, "fixture", { requestsPerDay: 1 });
  f.configure(other);
  const first = f.reserve();
  assert.ok(first.allowed);
  f.ledger.settleAttempt({
    reservationId: first.reservationId,
    usage: { tokens: 10, costMicrousd: 0 },
    outcome: "success",
  });
  assert.deepEqual(f.reserve(randomUUID(), 100, f.now + 3600000, other), {
    allowed: false,
    reason: "provider_quota",
  });
  assert.ok(f.reserve(randomUUID(), 100, f.now + 86400000, other).allowed);
});

test("a reservation handle cannot be replayed from a different lab", (t) => {
  const f = fixture(t);
  const other = f.secondLab();
  f.configure(other);
  const attemptId = randomUUID();
  assert.ok(f.reserve(attemptId).allowed);
  assert.deepEqual(f.reserve(attemptId, 100, f.now, other), {
    allowed: false,
    reason: "reservation_conflict",
  });
});

test("failed settlement with unknown usage keeps the original token charge", (t) => {
  const f = fixture(t);
  f.configure(f.labId, "fixture", { maxTokens: 200 });
  const first = f.reserve(randomUUID(), 180);
  assert.ok(first.allowed);
  f.ledger.settleAttempt({
    reservationId: first.reservationId,
    outcome: "failure",
  });
  const record = f.repo.db
    .prepare(
      "SELECT state,reserved_tokens,usage_tokens FROM quota_reservations WHERE id=?",
    )
    .get(first.reservationId);
  assert.equal(record?.state, "uncertain");
  assert.equal(record?.reserved_tokens, 180);
  assert.equal(record?.usage_tokens, null);
  assert.deepEqual(f.reserve(randomUUID(), 21), {
    allowed: false,
    reason: "lab_budget",
  });
});

test("measured consumption exceeding a reservation is charged in full", (t) => {
  const f = fixture(t);
  f.configure(f.labId, "fixture", { maxTokens: 200 });
  const first = f.reserve(randomUUID(), 40);
  assert.ok(first.allowed);
  f.ledger.settleAttempt({
    reservationId: first.reservationId,
    usage: { tokens: 197, costMicrousd: 0 },
    outcome: "success",
  });
  assert.deepEqual(f.reserve(randomUUID(), 4), {
    allowed: false,
    reason: "lab_budget",
  });
});

test("a tightened policy keeps prior charges while blocking subsequent admissions", (t) => {
  const f = fixture(t);
  const first = f.reserve();
  assert.ok(first.allowed);
  f.ledger.settleAttempt({
    reservationId: first.reservationId,
    usage: { tokens: 100, costMicrousd: 0 },
    outcome: "success",
  });
  f.configure(f.labId, "fixture", { maxTokens: 99 });
  assert.deepEqual(f.reserve(randomUUID(), 1), {
    allowed: false,
    reason: "lab_budget",
  });
  assert.equal(
    f.repo.db
      .prepare("SELECT usage_tokens FROM quota_reservations WHERE id=?")
      .get(first.reservationId)?.usage_tokens,
    100,
  );
});

test("rejected accounting data does not change a reservation", (t) => {
  const f = fixture(t);
  const first = f.reserve();
  assert.ok(first.allowed);
  assert.throws(
    () =>
      f.ledger.settleAttempt({
        reservationId: first.reservationId,
        usage: { tokens: -1, costMicrousd: 0 },
        outcome: "success",
      }),
    /invalid_usage/,
  );
  assert.equal(
    f.repo.db
      .prepare("SELECT state FROM quota_reservations WHERE id=?")
      .get(first.reservationId)?.state,
    "reserved",
  );
});

test("separate processes racing for the last reservation produce one authorization", async (t) => {
  const f = fixture(t);
  f.configure(f.labId, "fixture", { maxCalls: 1 });
  const ledgerUrl = new URL("../src/db/durable-ledger.ts", import.meta.url)
    .href;
  function worker(): Promise<{ allowed: boolean }> {
    const script = `import { DatabaseSync } from 'node:sqlite'; import { DurableLedger } from ${JSON.stringify(ledgerUrl)}; const [path,labId,now,id]=process.argv.slice(1);const db=new DatabaseSync(path);db.exec('PRAGMA busy_timeout=3000');console.log(JSON.stringify(new DurableLedger(db).reserveAttempt({labId:Number(labId),provider:'fixture',attemptId:id,reservedTokens:100,now:Number(now)})));db.close();`;
    const child = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        script,
        f.path,
        String(f.labId),
        String(f.now),
        randomUUID(),
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    return new Promise((resolve, reject) => {
      let stdout = "",
        stderr = "";
      child.stdout.on("data", (chunk) => {
        stdout += String(chunk);
      });
      child.stderr.on("data", (chunk) => {
        stderr += String(chunk);
      });
      child.once("error", reject);
      child.once("close", (code) => {
        if (code !== 0) return reject(new Error(stderr));
        try {
          resolve(JSON.parse(stdout) as { allowed: boolean });
        } catch (error) {
          reject(error);
        }
      });
    });
  }
  const results = await Promise.all([worker(), worker()]);
  assert.equal(results.filter((row) => row.allowed).length, 1);
  assert.equal(
    f.repo.db.prepare("SELECT COUNT(*) AS n FROM quota_reservations").get()?.n,
    1,
  );
});
