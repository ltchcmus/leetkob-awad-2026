import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { syntheticAuthenticator } from "../src/auth.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";

const tokens = [
  { token: "admin", principal: people.admin },
  { token: "ta", principal: people.ta },
  { token: "foreign", principal: people.foreign },
  { token: "student", principal: people.student },
  { token: "other", principal: people.other },
];

test("G3: scoped product APIs keep class, source, and Human Gate data private", async (t) => {
  const { repo, now, labId } = workflowFixture(t);
  const server = createApp({
    repository: repo,
    authenticate: syntheticAuthenticator(tokens),
    clock: () => new Date(now),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const request = (
    route: string,
    token: string,
    method = "GET",
    body?: object,
  ) =>
    fetch(`http://127.0.0.1:${port}${route}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  const studentLabs = await request("/v1/labs", "student");
  assert.equal(studentLabs.status, 200);
  assert.equal(
    ((await studentLabs.json()) as { items: unknown[] }).items.length,
    1,
  );
  const foreignLabs = await request("/v1/labs", "foreign");
  assert.equal(
    ((await foreignLabs.json()) as { items: unknown[] }).items.length,
    0,
  );

  const submitted = await request(
    `/v1/labs/${labId}/submissions`,
    "student",
    "POST",
    { source: "int main() {}" },
  );
  assert.equal(submitted.status, 202);
  const receipt = (await submitted.json()) as { submissionId: string };
  const list = await request(
    `/v1/labs/${labId}/submissions?limit=1&offset=0`,
    "ta",
  );
  assert.equal(list.status, 200);
  assert.equal(((await list.json()) as { items: unknown[] }).items.length, 1);
  assert.equal(
    (await request(`/v1/labs/${labId}/submissions?limit=101`, "ta")).status,
    400,
  );
  assert.equal(
    (await request(`/v1/submissions/${receipt.submissionId}/detail`, "foreign"))
      .status,
    404,
  );
  for (const route of [
    `/v1/labs/${labId}`,
    `/v1/labs/${labId}/reviews`,
    `/v1/labs/${labId}/verdicts`,
    `/v1/labs/${labId}/quota`,
  ]) {
    const denied = await request(route, "foreign");
    assert.equal(denied.status, 404);
    assert.equal((await denied.text()).includes("int main"), false);
  }
  const ownerDetail = await request(
    `/v1/submissions/${receipt.submissionId}/detail`,
    "ta",
  );
  assert.equal(ownerDetail.status, 200);
  assert.equal(Object.hasOwn(await ownerDetail.json(), "source"), true);
  assert.equal(
    (await request(`/v1/submissions/${receipt.submissionId}/detail`, "other"))
      .status,
    403,
  );
  assert.equal(
    (await request(`/v1/labs/${labId}/verdicts`, "student")).status,
    403,
  );

  const summary = await request(`/v1/labs/${labId}/human-gate`, "ta");
  assert.equal(summary.status, 200);
  assert.equal(
    (await request(`/v1/labs/${labId}/human-gate`, "student")).status,
    403,
  );
  assert.equal(
    (await request(`/v1/labs/${labId}/verdicts`, "foreign")).status,
    404,
  );
  const accounts = await request("/v1/accounts", "admin");
  assert.equal(accounts.status, 200);
  assert.equal(
    JSON.stringify(await accounts.json()).includes("password_hash"),
    false,
  );
  assert.equal((await request("/v1/accounts", "ta")).status, 403);
  assert.equal(
    (await request("/v1/classes", "ta", "POST", { name: "Denied" })).status,
    403,
  );
});

test("quota visibility charges unresolved reservations and accepts an unused free-only cost cap", async (t) => {
  const { DurableLedger } = await import("../src/db/durable-ledger.ts");
  const { repo, labId, now } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "groq",
    maxCalls: 10,
    maxTokens: 1000,
    maxCostMicrousd: 0,
    requestsPerMinute: 10,
    requestsPerDay: 10,
    tokensPerMinute: 1000,
    tokensPerDay: 1000,
    concurrency: 1,
    verifiedFree: true,
  });
  const initial = repo.quotaSummary(people.ta, labId).items[0];
  assert.ok(initial);
  assert.equal(initial.exhausted, false);
  assert.equal(
    ledger.reserveAttempt({
      labId,
      provider: "groq",
      attemptId: "visibility",
      reservedTokens: 1000,
      now,
    }).allowed,
    true,
  );
  const summary = repo.quotaSummary(people.ta, labId).items[0];
  assert.ok(summary);
  assert.equal(summary.tokens, 1000);
  assert.equal(summary.exhausted, true);
});
