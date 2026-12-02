/* global process, fetch, AbortSignal, console */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.BASE_URL ?? "https://lethanhcong.click";
assert.match(base, /^https:\/\//);
const accounts = JSON.parse(
  readFileSync(process.env.E2E_ACCOUNTS_PATH, "utf8"),
);
const actors = Object.fromEntries(
  ["admin", "ta", "foreign", "student", "other"].map((name, index) => [
    name,
    accounts[index],
  ]),
);
const report = {
  base,
  startedAt: new Date().toISOString(),
  events: [],
  submissions: [],
  status: "RUNNING",
};
const dir = process.env.E2E_OUTPUT ?? "output/f5/public-e2e";
mkdirSync(dir, { recursive: true });
const save = () =>
  writeFileSync(dir + "/report.json", JSON.stringify(report, null, 2) + "\n");
async function request(route, actor, status, body) {
  const response = await fetch(base + route, {
    signal: AbortSignal.timeout(20000),
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + actors[actor].token,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    value = {};
  }
  report.events.push({
    route,
    actor,
    status: response.status,
    expected: status,
  });
  save();
  assert.equal(response.status, status, actor + " " + route);
  return value;
}
const read = (path) => readFileSync(path, "utf8");
const root = "datasets/official-dev/problems/sort-merge";
try {
  const version = await fetch(base + "/version", {
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(version.status, 200);
  report.deployment = await version.json();
  for (const actor of Object.keys(actors))
    await request(
      "/v1/labs/999999",
      actor,
      ["ta", "foreign"].includes(actor) ? 404 : 403,
    );
  const deadline = Date.now() + 210000;
  const { labId } = await request("/v1/labs", "ta", 201, {
    classId: 1,
    statement: read(root + "/statement.md"),
    deadline: new Date(deadline).toISOString(),
    constraints: JSON.parse(read(root + "/constraints.json")).map((c) => ({
      id: c.id,
      text: c.text,
      deductionTenths: c.deduction * 10,
    })),
    tests: readdirSync(root + "/tests")
      .filter((n) => n.endsWith(".in"))
      .sort((a, b) => a.localeCompare(b))
      .map((n) => ({
        input: read(root + "/tests/" + n),
        expectedOutput: read(root + "/tests/" + n.replace(/\.in$/, ".out")),
      })),
  });
  report.labId = labId;
  await request("/v1/labs/" + labId + "/reviews", "foreign", 404);
  await request("/v1/labs/" + labId + "/reviews", "student", 403);
  const originals = new Map();
  for (const [caseId, actor] of [
    ["s01", "student"],
    ["s04", "other"],
    ["s09", "student"],
  ]) {
    const source = read(
      "datasets/official-dev/solutions/sort-merge/" + caseId + ".cpp",
    );
    const { submissionId } = await request(
      "/v1/labs/" + labId + "/submissions",
      actor,
      202,
      { source },
    );
    originals.set(submissionId, { source, caseId });
    if (caseId === "s01" && process.env.E2E_QUEUE_RECOVERY === "1") {
      assert.equal(
        (await request("/v1/submissions/" + submissionId, actor, 200)).status,
        "queued",
      );
      report.queuedForRestart = submissionId;
      save();
      console.log("QUEUED_FOR_RESTART");
    }
    const timeout = Date.now() + 90000;
    let visible;
    do {
      visible = await request("/v1/submissions/" + submissionId, actor, 200);
      if (visible.judgeVerdict) break;
      await delay(1000);
    } while (Date.now() < timeout);
    assert.equal(visible.judgeVerdict, "AC", caseId);
    assert.deepEqual(visible.testVerdicts, Array(7).fill("AC"));
    for (const name of [
      "evidence",
      "constraintVerdicts",
      "deduction",
      "deductionTenths",
    ])
      assert.ok(!Object.hasOwn(visible, name));
    await request(
      "/v1/submissions/" + submissionId,
      actor === "student" ? "other" : "student",
      404,
    );
    const reviewDeadline = Date.now() + 90000;
    let items = [];

    do {
      const queue = await request("/v1/labs/" + labId + "/verdicts", "ta", 200);
      items = queue.items.filter((r) => r.submissionId === submissionId);

      if (items.length >= 2) break;

      await delay(1000);
    } while (Date.now() < reviewDeadline);

    assert.equal(items.length, 2, caseId + " constraint results");
    const expected =
      caseId === "s01"
        ? { C1: "pass", C2: "pass" }
        : caseId === "s04"
          ? { C1: "violation", C2: "violation" }
          : { C1: "pass", C2: "violation" };
    for (const row of items) {
      assert.equal(
        row.verdict,
        expected[row.constraintId],
        caseId + " " + row.constraintId,
      );
      for (const e of row.evidence)
        assert.equal(source.split(/\r?\n/)[e.line - 1], e.text);
    }
    report.submissions.push({
      caseId,
      submissionId,
      judge: visible.judgeVerdict,
      tests: visible.testVerdicts,
      items,
    });
    save();
    console.log(
      caseId,
      "AC 7/7",
      items.map((i) => i.constraintId + "=" + i.verdict).join(","),
    );
    if (caseId !== "s09") await delay(61000);
  }
  while (Date.now() < deadline)
    await delay(Math.min(1000, deadline - Date.now()));
  await request("/v1/labs/" + labId + "/publish", "ta", 409, {});
  await request("/v1/labs/" + labId + "/publish", "student", 403, {});
  await request("/v1/labs/" + labId + "/publish", "foreign", 404, {});
  const all = await request("/v1/labs/" + labId + "/verdicts", "ta", 200);
  const latest = report.submissions.filter((s) => s.caseId !== "s01");
  assert.equal(all.items.length, latest.length * 2);
  assert.deepEqual(
    [...new Set(all.items.map((v) => v.submissionId))].sort((a, b) =>
      a.localeCompare(b),
    ),
    latest.map((s) => s.submissionId).sort((a, b) => a.localeCompare(b)),
  );
  await request("/v1/labs/" + labId + "/verdicts", "student", 403);
  await request("/v1/labs/" + labId + "/verdicts", "foreign", 404);
  await request("/v1/labs/" + labId + "/human-gate", "student", 403, {});
  await request("/v1/labs/" + labId + "/human-gate", "foreign", 404, {});
  for (const s of latest) {
    await request(
      "/v1/submissions/" + s.submissionId + "/result",
      s.caseId === "s04" ? "other" : "student",
      404,
    );
  }
  const gate = await request(
    "/v1/labs/" + labId + "/human-gate",
    "ta",
    200,
    {},
  );
  assert.equal(gate.frozen, true);
  const passes = all.items.filter((v) => v.verdict === "pass");
  const mandatory = all.items.filter((v) => v.verdict !== "pass");
  assert.equal(gate.sampledPassCount, Math.ceil(passes.length / 10));
  assert.equal(
    gate.requiredReviewCount,
    mandatory.length + Math.ceil(passes.length / 10),
  );
  const queue = await request("/v1/labs/" + labId + "/reviews", "ta", 200);
  const key = (r) => r.submissionId + ":" + r.constraintId;
  const keys = queue.items.map(key).sort((a, b) => a.localeCompare(b));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys.length, gate.requiredReviewCount);
  for (const row of mandatory) assert.ok(keys.includes(key(row)));
  const sampled = queue.items.filter((r) => r.verdict === "pass");
  assert.equal(sampled.length, Math.ceil(passes.length / 10));
  for (const row of sampled) assert.ok(passes.some((v) => key(v) === key(row)));
  assert.deepEqual(
    await request("/v1/labs/" + labId + "/human-gate", "ta", 200, {}),
    gate,
  );
  assert.deepEqual(
    (await request("/v1/labs/" + labId + "/reviews", "ta", 200)).items
      .map(key)
      .sort((a, b) => a.localeCompare(b)),
    keys,
  );
  report.humanGate = gate;

  for (const row of queue.items) {
    const { source } = originals.get(row.submissionId);
    const lines = source.split(/\r?\n/);
    const line = lines.findIndex(
      (l) =>
        l.includes("sort(a.begin(), a.end())") || l.includes("int key = a[i]"),
    );
    const decision = row.verdict === "violation" ? "violation" : "pass";
    await request("/v1/reviews/" + row.reviewId + "/decision", "student", 403, {
      decision: "pass",
      evidence: [],
      reason: "Unauthorized",
      expectedVersion: row.reviewVersion,
    });
    await request("/v1/reviews/" + row.reviewId + "/decision", "ta", 204, {
      decision,
      evidence:
        decision === "violation" ? [{ line: line + 1, text: lines[line] }] : [],
      reason: "TA reviewed original source",
      expectedVersion: row.reviewVersion,
    });
  }
  const ready = await request("/v1/labs/" + labId + "/human-gate", "ta", 200);
  assert.equal(ready.pendingReviewCount, 0);
  assert.equal(ready.publicationReady, true);
  const receipt = await request(
    "/v1/labs/" + labId + "/publish",
    "ta",
    200,
    {},
  );
  assert.deepEqual(
    await request("/v1/labs/" + labId + "/publish", "ta", 200, {}),
    receipt,
  );
  report.publish = { receipt, replayEqual: true };
  for (const [id, { caseId }] of originals)
    await request(
      "/v1/submissions/" + id,
      caseId === "s04" ? "other" : "student",
      200,
    );
  for (const s of latest) {
    const actor = s.caseId === "s04" ? "other" : "student";
    const result = await request(
      "/v1/submissions/" + s.submissionId + "/result",
      actor,
      200,
    );
    assert.equal(result.submissionId, s.submissionId);
    assert.equal(result.judgeVerdict, "AC");
    const deductions = queue.items
      .filter(
        (r) => r.submissionId === s.submissionId && r.verdict === "violation",
      )
      .map((r) => ({
        constraintId: r.constraintId,
        deductionTenths: r.deductionTenths,
      }))
      .sort((a, b) => a.constraintId.localeCompare(b.constraintId));
    assert.deepEqual(
      [...result.deductions].sort((a, b) =>
        a.constraintId.localeCompare(b.constraintId),
      ),
      deductions,
    );
    assert.equal(
      result.markTenths,
      Math.max(0, 100 - deductions.reduce((n, r) => n + r.deductionTenths, 0)),
    );
    for (const field of ["evidence", "reason", "verdicts", "sampling"])
      assert.ok(!Object.hasOwn(result, field));
    await request(
      "/v1/submissions/" + s.submissionId + "/result",
      actor === "student" ? "other" : "student",
      404,
    );
    s.publishedResult = result;
  }
  report.status = "PASS";
  console.log("PUBLIC_E2E=PASS");
} catch (error) {
  report.status = "FAIL";
  report.error = { name: error.name, message: error.message?.slice(0, 200) };
  process.exitCode = 1;
  console.error(report.error);
} finally {
  report.finishedAt = new Date().toISOString();
  report.durationMs =
    Date.parse(report.finishedAt) - Date.parse(report.startedAt);
  save();
}
