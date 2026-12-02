import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { syntheticAuthenticator } from "../src/auth.ts";
import { workflowFixture, people } from "./helpers/workflow.ts";
type Actor = keyof typeof people;
type Scenario = readonly [string, string, Actor, number, object?];
const noSubmission = "00000000-0000-4000-8000-000000000001";
const cases: Scenario[] = [
  ["account inventory", "GET /v1/accounts", "ta", 403],
  ["account inventory student", "GET /v1/accounts", "student", 403],
  ["account inventory foreign TA", "GET /v1/accounts", "foreign", 403],
  ["account detail", "GET /v1/accounts/student-fixture", "ta", 403],
  ["account detail student", "GET /v1/accounts/other-fixture", "student", 403],
  [
    "account role update",
    "PATCH /v1/accounts/student-fixture",
    "ta",
    403,
    { role: "admin" },
  ],
  [
    "student role escalation",
    "PATCH /v1/accounts/student-fixture",
    "student",
    403,
    { role: "admin" },
  ],
  ["TA class creation", "POST /v1/classes", "ta", 403, { name: "blocked" }],
  [
    "student class creation",
    "POST /v1/classes",
    "student",
    403,
    { name: "blocked" },
  ],
  [
    "TA class rename",
    "PATCH /v1/classes/CLASS",
    "ta",
    403,
    { name: "blocked" },
  ],
  [
    "student class rename",
    "PATCH /v1/classes/CLASS",
    "student",
    403,
    { name: "blocked" },
  ],
  ["student member inventory", "GET /v1/classes/CLASS/members", "student", 403],
  [
    "outsider member inventory",
    "GET /v1/classes/CLASS/members",
    "outsider",
    403,
  ],
  [
    "student TA assignment",
    "POST /v1/classes/CLASS/tas",
    "student",
    403,
    { taId: "student-fixture" },
  ],
  [
    "TA self assignment",
    "POST /v1/classes/CLASS/tas",
    "ta",
    403,
    { taId: "ta-fixture" },
  ],
  [
    "student enrollment addition",
    "POST /v1/classes/CLASS/students/outsider-fixture",
    "student",
    403,
    {},
  ],
  [
    "student enrollment removal",
    "DELETE /v1/classes/CLASS/students/other-fixture",
    "student",
    403,
  ],
  [
    "foreign TA enrollment addition",
    "POST /v1/classes/CLASS/students/outsider-fixture",
    "foreign",
    404,
    {},
  ],
  [
    "foreign TA enrollment removal",
    "DELETE /v1/classes/CLASS/students/student-fixture",
    "foreign",
    404,
  ],
  [
    "foreign TA private workspace",
    "GET /v1/labs/LAB/workspace",
    "foreign",
    404,
  ],
  [
    "unenrolled student workspace",
    "GET /v1/labs/LAB/workspace",
    "outsider",
    404,
  ],
  ["student review queue", "GET /v1/labs/LAB/reviews", "student", 403],
  ["admin review queue", "GET /v1/labs/LAB/reviews", "admin", 403],
  ["foreign review queue", "GET /v1/labs/LAB/reviews", "foreign", 404],
  ["student original verdicts", "GET /v1/labs/LAB/verdicts", "student", 403],
  ["admin original verdicts", "GET /v1/labs/LAB/verdicts", "admin", 403],
  ["foreign original verdicts", "GET /v1/labs/LAB/verdicts", "foreign", 404],
  ["student gate summary", "GET /v1/labs/LAB/human-gate", "student", 403],
  ["admin gate summary", "GET /v1/labs/LAB/human-gate", "admin", 403],
  ["foreign gate summary", "GET /v1/labs/LAB/human-gate", "foreign", 404],
  [
    "student sample finalization",
    "POST /v1/labs/LAB/human-gate",
    "student",
    403,
    {},
  ],
  [
    "admin sample finalization",
    "POST /v1/labs/LAB/human-gate",
    "admin",
    403,
    {},
  ],
  [
    "foreign sample finalization",
    "POST /v1/labs/LAB/human-gate",
    "foreign",
    404,
    {},
  ],
  ["student quota state", "GET /v1/labs/LAB/quota", "student", 403],
  ["admin quota state", "GET /v1/labs/LAB/quota", "admin", 403],
  ["foreign quota state", "GET /v1/labs/LAB/quota", "foreign", 404],
  [
    "student TA source detail",
    "GET /v1/submissions/SUB/detail",
    "student",
    403,
  ],
  ["admin TA source detail", "GET /v1/submissions/SUB/detail", "admin", 403],
  [
    "foreign TA source detail",
    "GET /v1/submissions/SUB/detail",
    "foreign",
    404,
  ],
  ["foreign lab submissions", "GET /v1/labs/LAB/submissions", "foreign", 404],
  ["outsider lab submissions", "GET /v1/labs/LAB/submissions", "outsider", 404],
  ["TA private student result", "GET /v1/submissions/SUB/result", "ta", 403],
  [
    "admin private student result",
    "GET /v1/submissions/SUB/result",
    "admin",
    403,
  ],
  [
    "foreign TA private student result",
    "GET /v1/submissions/SUB/result",
    "foreign",
    403,
  ],
  [
    "other student private result",
    "GET /v1/submissions/SUB/result",
    "other",
    404,
  ],
  ["TA student status", "GET /v1/submissions/SUB", "ta", 403],
  ["admin student status", "GET /v1/submissions/SUB", "admin", 403],
  ["other student status", "GET /v1/submissions/SUB", "other", 404],
  ["student Publish", "POST /v1/labs/LAB/publish", "student", 403, {}],
  ["admin Publish", "POST /v1/labs/LAB/publish", "admin", 403, {}],
  ["foreign TA Publish", "POST /v1/labs/LAB/publish", "foreign", 404, {}],
  [
    "unenrolled submission",
    "POST /v1/labs/LAB/submissions",
    "outsider",
    404,
    { source: "int main(){}" },
  ],
  [
    "TA submission",
    "POST /v1/labs/LAB/submissions",
    "ta",
    403,
    { source: "int main(){}" },
  ],
  [
    "admin submission",
    "POST /v1/labs/LAB/submissions",
    "admin",
    403,
    { source: "int main(){}" },
  ],
  ["student lab detail", "GET /v1/labs/LAB", "student", 403],
];
for (const [name, route, actor, expected, body] of cases) {
  test("API authorization matrix: " + name, async (t) => {
    const { repo, labId, now } = workflowFixture(t);
    const classId = repo.db
      .prepare("SELECT class_id FROM labs WHERE id=?")
      .get(labId)?.class_id;
    const server = createApp({
      repository: repo,
      authenticate: syntheticAuthenticator(
        Object.entries(people).map(([token, principal]) => ({
          token,
          principal,
        })),
      ),
      clock: () => new Date(now),
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const [method, path] = route.split(" ");
    assert.ok(path && method);
    const before = repo.db.prepare("SELECT * FROM users ORDER BY id").all();
    const response = await fetch(
      `http://127.0.0.1:${address.port}` +
        path
          .replace("LAB", String(labId))
          .replace("CLASS", String(classId))
          .replace("SUB", noSubmission),
      {
        method,
        headers: {
          Authorization: "Bearer " + actor,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    assert.equal(response.status, expected, name);
    assert.match(
      response.headers.get("content-type") ?? "",
      /application\/problem\+json/,
    );
    const value = (await response.json()) as Record<string, unknown>;
    assert.equal(value.status, expected);
    assert.ok(!("source" in value) && !("evidence" in value));
    assert.deepEqual(
      repo.db.prepare("SELECT * FROM users ORDER BY id").all(),
      before,
    );
  });
}
