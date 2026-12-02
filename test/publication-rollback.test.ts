import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";

test("SQLite rejects the PA3 publication statement on the upgraded database", (t) => {
  const { path, labId, now, repo } = workflowFixture(t);
  const priorReleaseConnection = new DatabaseSync(path);
  const receipt = JSON.stringify({
    labId,
    status: "published",
    publishedAt: new Date(now + 60_000).toISOString(),
    publishedBy: people.ta.id,
    submissionCount: 0,
  });

  try {
    assert.throws(
      () =>
        priorReleaseConnection
          .prepare("INSERT INTO publications (lab_id, receipt) VALUES (?, ?)")
          .run(labId, receipt),
      /unsupported publication writer/,
    );
  } finally {
    priorReleaseConnection.close();
  }
  assert.equal(
    repo.db.prepare("SELECT 1 FROM publications WHERE lab_id=?").get(labId),
    undefined,
  );
});

test("Publish records the current writer after a frozen gate and replays its receipt", async (t) => {
  const { labId, now, repo } = workflowFixture(t);
  const serverNow = now + 60_000;
  const server = createApp({
    repository: repo,
    authenticate: () => people.ta,
    clock: () => new Date(serverNow),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const publish = () =>
    fetch(
      "http://127.0.0.1:" + address.port + "/v1/labs/" + labId + "/publish",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(5000),
      },
    );

  const pending = await publish();
  assert.equal(pending.status, 409);
  assert.match(
    ((await pending.json()) as { type: string }).type,
    /reviews-pending$/,
  );
  repo.finalizeHumanGateSample(labId, serverNow, {
    seed: Buffer.alloc(32, 19),
  });
  const published = await publish();
  assert.equal(published.status, 200);
  const body = await published.text();
  assert.equal(
    repo.db
      .prepare("SELECT writer_contract FROM publications WHERE lab_id=?")
      .get(labId)?.writer_contract,
    1,
  );
  const replay = await publish();
  assert.equal(replay.status, 200);
  assert.equal(replay.headers.get("idempotent-replayed"), "true");
  assert.equal(await replay.text(), body);
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM publication_audit WHERE lab_id=?")
      .get(labId)?.n,
    1,
  );
});
