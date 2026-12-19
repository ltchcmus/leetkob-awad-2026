import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../../src/app.ts";
import { loadModelRouter } from "../../src/ai/config.ts";
import { checkSubmission } from "../../src/checker/orchestrator.ts";
import { WorkflowRepository } from "../../src/db/workflow-repository.ts";
import { Operations } from "../../src/observability.ts";
import type { Principal } from "../../src/repository.ts";
import { processOneJob } from "../../src/worker/worker.ts";
import type { PipelineAdapters } from "../../src/worker/types.ts";

const directory = mkdtempSync(join(tmpdir(), "leetkob-demo-"));
const repo = new WorkflowRepository(join(directory, "demo.db"));
const operations = new Operations(repo.db);
const accounts = {
  admin: { id: "admin-demo", role: "admin" },
  ta: { id: "ta-demo", role: "ta" },
  foreign: { id: "foreign-demo", role: "ta" },
  student: { id: "student-demo", role: "student" },
  other: { id: "other-demo", role: "student" },
} satisfies Record<string, Principal>;
type Role = keyof typeof accounts;
const tokens = Object.fromEntries(
  Object.keys(accounts).map((role) => [role, randomUUID()]),
) as Record<Role, string>;
const identities = new Map(
  Object.entries(tokens).map(([role, token]) => [
    token,
    accounts[role as Role],
  ]),
);
const observer = randomUUID() + randomUUID();
let now = Date.now();
const deadline = now + 60_000;
const app = createApp({
  repository: repo,
  operations,
  observerToken: observer,
  clock: () => new Date(now),
  authenticate: (request) =>
    identities.get(request.headers.authorization?.slice(7) ?? ""),
});
const router = loadModelRouter({ MODEL_OFF: "1" });
const pipeline: PipelineAdapters = {
  async runInSandbox() {
    // Demo dùng kết quả Judge mô phỏng, tuyệt đối không thực thi C++ trên máy host.
    return { kind: "judged", judgeStatus: "AC", tests: ["AC"] };
  },
  checkSubmission(input, signal) {
    // Checker thật xử lý hard rule. MODEL_OFF đưa constraint semantic tới TA.
    return checkSubmission(
      { ...input, labId: String(input.labId) },
      router,
      signal,
    );
  },
};

try {
  for (const account of Object.values(accounts)) repo.provisionUser(account);
  const classId = repo.createClass(accounts.admin, "Lớp demo tạm");
  repo.assignTa(accounts.admin, classId, accounts.ta.id);
  repo.enrollStudent(accounts.ta, classId, accounts.student.id);
  repo.enrollStudent(accounts.ta, classId, accounts.other.id);
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = app.address();
  assert.ok(address && typeof address === "object");
  console.log(
    "DEMO OFFLINE: HTTP và SQLite thật, Judge mô phỏng, MODEL_OFF=1.",
  );

  const request = async <T = unknown>(
    role: Role | "observer",
    method: string,
    path: string,
    expected: number,
    body?: object,
    headers?: Record<string, string>,
  ): Promise<T> => {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
      headers: {
        authorization: `Bearer ${role === "observer" ? observer : tokens[role]}`,
        ...(body && { "content-type": "application/json" }),
        ...headers,
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const payload: unknown =
      response.status === 204 ? null : await response.json();
    assert.equal(response.status, expected, `${role} ${method} ${path}`);
    const problem =
      payload && typeof payload === "object" && "type" in payload
        ? String(payload.type).split("/").at(-1)
        : undefined;
    console.log(
      `[PASS] ${role} ${method} ${path} → ${response.status}${problem ? ` ${problem}` : ""}`,
    );
    return payload as T;
  };

  // POST /v1/labs lưu lab có test, hard rule và semantic constraint do TA tạo.
  const { labId } = await request<{ labId: number }>(
    "ta",
    "POST",
    "/v1/labs",
    201,
    {
      classId,
      deadline: new Date(deadline).toISOString(),
      statement: "Kết thúc bình thường và không in gì.",
      tests: [{ input: "", expectedOutput: "" }],
      constraints: [
        { id: "C1", text: "Do not use `goto`.", deductionTenths: 30 },
        {
          id: "C2",
          text: "Compute the return value in a named helper function called from main.",
          deductionTenths: 20,
        },
      ],
    },
  );
  const lab = `/v1/labs/${labId}`;
  const compliant =
    "int result() { return 0; }\nint main() { return result(); }\n";
  const violating = "int main() {\n  goto done;\ndone:\n  return 0;\n}\n";

  // POST /submissions trả 202. GET theo ID hiển thị queued rồi kết quả cuối.
  const submit = async (role: "student" | "other", source: string) => {
    const response = await request<{ submissionId: string }>(
      role,
      "POST",
      `${lab}/submissions`,
      202,
      { source },
      { "idempotency-key": randomUUID() },
    );
    return `/v1/submissions/${response.submissionId}`;
  };
  const a = await submit("student", compliant);
  const b = await submit("other", violating);
  // Danh sách TA gom tiến độ từ cả lab, kể cả khi chưa có review.
  const list = await request<{
    totals: { total: number; completed: number; failed: number };
  }>("ta", "GET", `${lab}/submissions?limit=1&offset=0`, 200);
  assert.deepEqual(list.totals, { total: 2, completed: 0, failed: 0 });
  for (const [index, role] of (["student", "other"] as const).entries()) {
    const path = index === 0 ? a : b;
    assert.equal(
      (await request<{ status: string }>(role, "GET", path, 200)).status,
      "queued",
    );
  }
  for (let count = 0; count < 2; count++) {
    assert.equal(
      await processOneJob(repo, pipeline, {
        workerId: "demo",
        now: () => now,
        operations,
      }),
      "completed",
    );
  }
  assert.equal(
    (await request<{ judgeVerdict: string }>("student", "GET", a, 200))
      .judgeVerdict,
    "AC",
  );
  assert.equal(
    (await request<{ judgeVerdict: string }>("other", "GET", b, 200))
      .judgeVerdict,
    "AC",
  );
  assert.equal(
    (await request<{ source: string }>("ta", "GET", `${b}/detail`, 200)).source,
    violating,
  );
  await request("foreign", "GET", `${b}/detail`, 404);
  await request("other", "GET", `${b}/published-source`, 404);

  // Chưa Publish thì không được appeal. Advance đồng hồ của lab demo mà không phải chờ thật.
  const appeal = {
    constraintId: "C1",
    reason: "Xin kiểm tra lại việc dùng goto.",
  };
  await request("other", "POST", `${b}/appeals`, 404, appeal);
  now = deadline + 1;
  await request("ta", "POST", `${lab}/human-gate`, 200, {});
  await request("ta", "POST", `${lab}/publish`, 409, {});
  const { items } = await request<{
    items: {
      reviewId: string;
      submissionId: string;
      constraintId: string;
      reviewVersion: number;
    }[];
  }>("ta", "GET", `${lab}/reviews`, 200);
  assert.ok(items.length >= 2);

  // POST quyết định TA trên source gốc. C2 chọn một khoảng 3 dòng từ 2–4.
  for (const item of items) {
    const deduction = b.endsWith(item.submissionId);
    const lines = item.constraintId === "C1" ? [2] : [2, 3, 4];
    await request("ta", "POST", `/v1/reviews/${item.reviewId}/decision`, 204, {
      decision: deduction ? "violation" : "pass",
      expectedVersion: item.reviewVersion,
      reason: deduction
        ? "Đã kiểm tra ràng buộc trên bản nộp gốc."
        : "Bản nộp tuân thủ ràng buộc.",
      evidence: deduction
        ? lines.map((line) => ({ line, text: violating.split("\n")[line - 1] }))
        : [],
    });
  }
  await request("ta", "POST", `${lab}/publish`, 200, {});
  const grade = (role: "student" | "other", path: string) =>
    request<{ effectiveMarkTenths: number }>(
      role,
      "GET",
      `${path}/published-grade`,
      200,
    );
  assert.equal((await grade("student", a)).effectiveMarkTenths, 100);
  assert.equal((await grade("other", b)).effectiveMarkTenths, 50);
  assert.equal(
    (
      await request<{ source: string }>(
        "other",
        "GET",
        `${b}/published-source`,
        200,
      )
    ).source,
    violating,
  );
  await request("student", "GET", `${b}/published-source`, 404);

  // Bác C1, từ chối mở lại. Chấp nhận một appeal khác trên C2 theo FAQ-14.
  const first = await request<{ id: string }>(
    "other",
    "POST",
    `${b}/appeals`,
    201,
    appeal,
  );
  const firstDecision = `/v1/appeals/${first.id}/decision`;
  await request("ta", "POST", firstDecision, 200, {
    decision: "rejected",
    reason: "Dòng 2 chứa goto.",
  });
  await request("ta", "POST", firstDecision, 409, {
    decision: "accepted",
    reason: "Yêu cầu mở lại.",
  });
  await request("student", "POST", `${b}/appeals`, 404, appeal);
  const second = await request<{ id: string }>(
    "other",
    "POST",
    `${b}/appeals`,
    201,
    { constraintId: "C2", reason: "Xin xem xét khoản trừ riêng này." },
  );
  const decision = await request<{
    decision: { actorId: string; at: string; reason: string };
  }>("ta", "POST", `/v1/appeals/${second.id}/decision`, 200, {
    decision: "accepted",
    reason: "Chấp nhận khiếu nại C2 trong kịch bản demo.",
  });
  assert.equal(decision.decision.actorId, accounts.ta.id);
  assert.ok(Date.parse(decision.decision.at) && decision.decision.reason);
  assert.equal((await grade("other", b)).effectiveMarkTenths, 70);
  // Dashboard/trace chỉ đọc, dùng credential quan sát tách khỏi các vai trò demo.
  await request("observer", "GET", "/v1/ops/metrics", 200);
  await request(
    "observer",
    "GET",
    `/v1/ops/traces/${b.split("/").at(-1)}`,
    200,
  );
  console.log("[PASS] Toàn bộ demo: điểm 10 và 5, appeal C2 nâng điểm 5 → 7.");
} finally {
  app.closeAllConnections();
  if (app.listening)
    await new Promise<void>((resolve) => app.close(() => resolve()));
  repo.close();
  rmSync(directory, { recursive: true, force: true });
}
