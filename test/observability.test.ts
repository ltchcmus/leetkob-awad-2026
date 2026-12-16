import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { Operations } from "../src/observability.ts";
import { workflowFixture } from "./helpers/workflow.ts";

test("read-only observer links submission events and records an observed SLO breach", async (t) => {
  const fixture = workflowFixture(t);
  const { submissionId } = fixture.enqueue();
  const operations = new Operations(fixture.repo.db);
  operations.record({
    service: "api",
    stage: "http.response",
    at: fixture.now,
    submissionId,
    durationMs: 8,
    httpStatus: 202,
  });
  operations.updateSlo(fixture.now + 61_000);
  operations.updateSlo(fixture.now + 62_000);
  const snapshot = operations.snapshot(fixture.now + 62_000, fixture.labId);
  assert.equal(snapshot.slo.transitions.length, 1);
  assert.equal(snapshot.slo.transitions[0]?.state, "firing");
  assert.equal(snapshot.slo.transitions[0]?.eligible, 1);
  assert.equal(snapshot.slo.transitions[0]?.withinTarget, 0);
  assert.equal(snapshot.queue?.depth, 1);

  const secret = "synthetic-read-only-test-token-1234567890";
  const server = createApp({
    repository: fixture.repo,
    authenticate: () => undefined,
    operations,
    observerToken: secret,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const url = `http://127.0.0.1:${address.port}/v1/ops/traces/${submissionId}`;
    assert.equal((await fetch(url)).status, 401);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.ok(
      !body.includes(secret) &&
        !body.includes("studentId") &&
        !body.includes("source"),
    );
    const trace = JSON.parse(body);
    assert.equal(trace.traceId, submissionId);
    assert.equal(trace.events[0].stage, "http.response");
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${secret}` },
        })
      ).status,
      405,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
