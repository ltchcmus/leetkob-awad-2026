import assert from "node:assert/strict";
import { once } from "node:events";
import { dirname, join } from "node:path";
import type { IncomingMessage } from "node:http";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { createApp } from "../src/app.ts";
import { PersistentAuthenticator } from "../src/auth.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";
import { Operations } from "../src/observability.ts";
import { readGroqCredential } from "../src/worker/groq-credential.ts";

const password = "correct-horse-battery-staple";
const changedPassword = "changed-horse-battery-staple";

async function fixture(t: TestContext, registrationEnabled = true) {
  const base = workflowFixture(t);
  let now = base.now;
  const auth = new PersistentAuthenticator(base.repo.db, {
    registrationEnabled,
  });
  const groqPath = join(dirname(base.path), "groq.json");
  const server = createApp({
    repository: base.repo,
    authenticate: (request) =>
      request.headers.authorization === "Bearer legacy"
        ? people.ta
        : request.headers.authorization === "Bearer other"
          ? people.other
          : request.headers.authorization === "Bearer student-fixture"
            ? people.student
            : request.headers.authorization === "Bearer admin-fixture"
              ? people.admin
              : undefined,
    sessionAuthenticator: auth,
    operations: new Operations(base.repo.db),
    observerToken: "readonly-test-fixture".repeat(3),
    groqCredential: {
      path: groqPath,
      operatorId: people.admin.id,
      accounts: ["default", "verified-second"],
    },
    clock: () => new Date(now),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const request = (
    path: string,
    options: {
      method?: string;
      body?: Record<string, unknown>;
      cookie?: string;
      csrf?: string;
      authorization?: string;
      origin?: string;
    } = {},
  ) =>
    fetch(`${origin}${path}`, {
      method: options.method ?? "GET",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.cookie ? { Cookie: options.cookie } : {}),
        ...(options.csrf ? { "X-CSRF-Token": options.csrf } : {}),
        ...(options.authorization
          ? { Authorization: options.authorization }
          : {}),
        ...(options.method === "POST"
          ? { Origin: options.origin ?? origin }
          : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  const register = async (username = "student.auth") => {
    const response = await request("/v1/auth/register", {
      method: "POST",
      body: { username, password, displayName: "Auth Student" },
    });
    return { response, body: (await response.json()) as { id: string } };
  };
  const login = async (username = "student.auth", secret = password) => {
    const response = await request("/v1/auth/login", {
      method: "POST",
      body: { username, password: secret },
    });
    return {
      response,
      cookie: response.headers.get("set-cookie")?.split(";", 1)[0] ?? "",
      body: (await response.json()) as { csrfToken: string },
    };
  };
  return {
    ...base,
    groqPath,
    auth,
    request,
    register,
    login,
    origin,
    setNow: (value: number) => {
      now = value;
    },
    now: () => now,
  };
}

test("bearer role lookup returns only the authenticated role", async (t) => {
  const { request, register, login } = await fixture(t);
  const route = "/v1/auth/bearer-role";
  for (const [token, role] of [
    ["legacy", "ta"],
    ["student-fixture", "student"],
    ["admin-fixture", "admin"],
  ]) {
    const response = await request(route, { authorization: `Bearer ${token}` });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { role });
  }
  assert.equal(
    (await request(route, { authorization: "Bearer invalid" })).status,
    401,
  );
  await register();
  const { cookie } = await login();
  assert.equal((await request(route, { cookie })).status, 401);
});

test("Groq settings require an approved admin cookie, same-origin CSRF and a recent login", async (t) => {
  const f = await fixture(t);
  const registered = await f.register("operator.test");
  assert.equal(registered.response.status, 201);
  // The test provisions the operator credential on the designated principal only.
  f.repo.db
    .prepare(`UPDATE account_credentials SET user_id=? WHERE user_id=?`)
    .run(people.admin.id, registered.body.id);
  assert.equal((await f.register()).response.status, 201);
  const student = await f.login();
  const operator = await f.login("operator.test");
  const path = "/v1/operator/groq-credential";
  const apiKey = "gsk_" + "A7".repeat(24);
  const post = (account: string) => ({
    method: "POST",
    cookie: operator.cookie,
    csrf: operator.body.csrfToken,
    body: { apiKey, account },
  });
  assert.equal((await f.request(path, { cookie: student.cookie })).status, 403);
  assert.equal(
    (await f.request(path, { authorization: "Bearer legacy" })).status,
    401,
  );
  assert.equal(
    (await f.request(path, { ...post("default"), csrf: "wrong" })).status,
    403,
  );
  assert.equal((await f.request(path, post("unknown"))).status, 400);
  assert.equal((await f.request(path, post("default"))).status, 204);
  assert.equal(readGroqCredential(f.groqPath, ["default"])?.key, apiKey);
  assert.equal((await f.request(path, post("verified-second"))).status, 400);
  const status = await f.request(path, { cookie: operator.cookie });
  assert.deepEqual(await status.json(), {
    accounts: ["default", "verified-second"],
    currentAccount: "default",
  });
  assert.equal(
    (await f.request("/v1/ops/metrics", { cookie: operator.cookie })).status,
    200,
  );
  assert.equal(
    (await f.request("/v1/ops/metrics", { cookie: student.cookie })).status,
    401,
  );
  f.setNow(f.now() + 11 * 60_000);
  assert.equal((await f.request(path, post("default"))).status, 403);
});

test("registration is controlled and creates only bounded student accounts", async (t) => {
  const disabled = await fixture(t, false);
  const rejected = await disabled.request("/v1/auth/register", {
    method: "POST",
    body: {
      username: "student.auth",
      password,
      displayName: "Auth Student",
    },
  });
  assert.equal(rejected.status, 404);
});

test("credential registration/login uses salted scrypt hashes and safe responses", async (t) => {
  const setup = await fixture(t);
  const firstResponse = await setup.request("/v1/auth/register", {
    method: "POST",
    body: {
      username: "salt.one",
      password,
      displayName: "Salt One",
      role: "admin",
    },
  });
  const first = { response: firstResponse, body: await firstResponse.json() };
  assert.equal(first.response.status, 201);
  assert.equal((first.body as { role: string }).role, "student");
  const second = await setup.register("salt.two");
  assert.equal(second.response.status, 201);
  const hashes = setup.repo.db
    .prepare(
      "SELECT password_hash, password_salt FROM account_credentials ORDER BY username",
    )
    .all() as { password_hash: string; password_salt: Buffer }[];
  assert.equal(hashes.length, 2);
  assert.notEqual(hashes[0]!.password_hash, hashes[1]!.password_hash);
  assert.notEqual(
    hashes[0]!.password_salt.toString("hex"),
    hashes[1]!.password_salt.toString("hex"),
  );
  assert.ok(!JSON.stringify(hashes).includes(password));
  const duplicate = await setup.register("salt.one");
  assert.equal(duplicate.response.status, 400);
  const bad = await setup.login("salt.one", "wrong-password-123");
  const unknown = await setup.login("missing.user", "wrong-password-123");
  assert.equal(bad.response.status, 401);
  assert.equal(unknown.response.status, 401);
  const login = await setup.login("salt.one");
  assert.equal(login.response.status, 200);
  assert.match(login.cookie, /^leetkob_session=/);
  assert.match(
    login.response.headers.get("set-cookie") ?? "",
    /HttpOnly; SameSite=Strict/,
  );
  assert.match(
    new PersistentAuthenticator(setup.repo.db, {
      secureCookies: true,
    }).cookieHeader("opaque"),
    /; Secure$/,
  );
  const text = JSON.stringify(login.body);
  assert.ok(!text.includes("password"));
  assert.ok(!text.includes("hash"));
});

test("sessions persist, expire, logout, and fail closed after account disablement", async (t) => {
  const setup = await fixture(t);
  await setup.register();
  const login = await setup.login();
  const me = await setup.request("/v1/auth/me", { cookie: login.cookie });
  assert.equal(me.status, 200);
  const reopened = new WorkflowRepository(setup.path);
  try {
    const persisted = new PersistentAuthenticator(reopened.db).authenticate(
      { headers: { cookie: login.cookie } } as IncomingMessage,
      setup.now(),
    );
    assert.equal(persisted?.principal.role, "student");
  } finally {
    reopened.close();
  }
  const logout = await setup.request("/v1/auth/logout", {
    method: "POST",
    cookie: login.cookie,
    csrf: login.body.csrfToken,
  });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/);
  assert.equal(
    (await setup.request("/v1/auth/me", { cookie: login.cookie })).status,
    401,
  );
  const again = await setup.login();
  setup.repo.db
    .prepare(
      "UPDATE account_credentials SET status='disabled', changed_at=? WHERE username=?",
    )
    .run(setup.now(), "student.auth");
  assert.equal(
    (await setup.request("/v1/auth/me", { cookie: again.cookie })).status,
    401,
  );
  setup.repo.db
    .prepare(
      "UPDATE account_credentials SET status='active', changed_at=? WHERE username=?",
    )
    .run(setup.now(), "student.auth");
  const idle = await setup.login();
  setup.setNow(setup.now() + 30 * 60 * 1000 + 1);
  assert.equal(
    (await setup.request("/v1/auth/me", { cookie: idle.cookie })).status,
    401,
  );
  const absolute = await setup.login();
  setup.setNow(setup.now() + 8 * 60 * 60 * 1000 + 1);
  assert.equal(
    (await setup.request("/v1/auth/me", { cookie: absolute.cookie })).status,
    401,
  );
});

test("password changes rotate sessions and CSRF protects cookie mutations", async (t) => {
  const setup = await fixture(t);
  await setup.register();
  const login = await setup.login();
  const other = await setup.login();
  for (const options of [
    {
      method: "POST",
      cookie: login.cookie,
      body: { currentPassword: password, newPassword: changedPassword },
    },
    {
      method: "POST",
      cookie: login.cookie,
      csrf: "wrong",
      body: { currentPassword: password, newPassword: changedPassword },
    },
    {
      method: "POST",
      cookie: login.cookie,
      csrf: login.body.csrfToken,
      origin: "http://evil.example",
      body: { currentPassword: password, newPassword: changedPassword },
    },
  ] as const) {
    const response = await setup.request("/v1/auth/change-password", options);
    assert.equal(response.status, 403);
  }
  assert.equal(
    (
      await setup.request("/v1/auth/change-password", {
        method: "POST",
        cookie: login.cookie,
        csrf: other.body.csrfToken,
        body: { currentPassword: password, newPassword: changedPassword },
      })
    ).status,
    403,
  );
  const changed = await setup.request("/v1/auth/change-password", {
    method: "POST",
    cookie: login.cookie,
    csrf: login.body.csrfToken,
    body: { currentPassword: password, newPassword: changedPassword },
  });
  assert.equal(changed.status, 200);
  const changedBody = (await changed.json()) as { csrfToken: string };
  const rotatedCookie =
    changed.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
  assert.notEqual(rotatedCookie, login.cookie);
  assert.equal(
    (await setup.request("/v1/auth/me", { cookie: login.cookie })).status,
    401,
  );
  assert.equal(
    (await setup.login("student.auth", password)).response.status,
    401,
  );
  assert.equal(
    (await setup.login("student.auth", changedPassword)).response.status,
    200,
  );
  assert.ok(changedBody.csrfToken.length > 20);
});

test("cookie mutations require CSRF but legacy bearer requests remain compatible", async (t) => {
  const setup = await fixture(t);
  const registration = await setup.register();
  const classId = setup.repo.db
    .prepare("SELECT class_id FROM labs WHERE id=?")
    .get(setup.labId) as { class_id: number };
  setup.repo.db
    .prepare("INSERT INTO enrollments VALUES (?,?)")
    .run(classId.class_id, registration.body.id);
  const login = await setup.login();
  const path = `/v1/labs/${setup.labId}/submissions`;
  const body = { source: "int main() { return 0; }" };
  assert.equal(
    (await setup.request(path, { method: "POST", cookie: login.cookie, body }))
      .status,
    403,
  );
  assert.equal(
    (
      await setup.request(path, {
        method: "POST",
        cookie: login.cookie,
        csrf: login.body.csrfToken,
        body,
      })
    ).status,
    202,
  );
  assert.equal(
    (
      await setup.request(`/v1/labs/${setup.labId}/publish`, {
        method: "POST",
        authorization: "Bearer legacy",
        body: {},
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await setup.request("/v1/auth/me", {
        cookie: login.cookie,
        authorization: "Bearer other",
      })
    ).status,
    401,
  );
});

test("login throttles repeated failures without storing secrets", async (t) => {
  const setup = await fixture(t);
  await setup.register();
  for (let index = 0; index < 5; index++)
    assert.equal(
      (await setup.login("student.auth", "wrong-password-123")).response.status,
      401,
    );
  assert.equal(
    (await setup.login("student.auth", "wrong-password-123")).response.status,
    403,
  );
  const audits = setup.repo.db
    .prepare("SELECT detail FROM authentication_audit")
    .all() as { detail: string }[];
  assert.ok(
    audits.every((audit) => !audit.detail.includes("wrong-password-123")),
  );
});

test("role changes revoke durable sessions", async (t) => {
  const setup = await fixture(t);
  await setup.register();
  const login = await setup.login();
  setup.repo.db
    .prepare(
      "UPDATE users SET role='ta' WHERE id=(SELECT user_id FROM account_credentials WHERE username=?)",
    )
    .run("student.auth");
  assert.equal(
    (await setup.request("/v1/auth/me", { cookie: login.cookie })).status,
    401,
  );
});
