/* global AbortSignal, console, fetch, performance, process, URL */
import { randomInt, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const windowMs = 10_000;
const deadlineMs = 900_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function configuration(env) {
  const origin = new URL(env.BASE_URL ?? "");
  check(
    origin.protocol === "https:" && origin.href === `${origin.origin}/`,
    "BASE_URL must be a bare HTTPS origin",
  );
  check(
    env.LOAD_APPROVED_ORIGIN === origin.origin,
    "An operator must approve this exact origin",
  );
  const labId = Number(env.LOAD_LAB_ID);
  check(Number.isSafeInteger(labId) && labId > 0, "Provide a dedicated lab ID");
  const students = JSON.parse(env.LOAD_STUDENTS_JSON ?? "[]");
  const count = Number(env.LOAD_PILOT_COUNT ?? 80);
  check(
    (count === 80 || (Number.isInteger(count) && count >= 2 && count <= 5)) &&
      Array.isArray(students) &&
      students.length === count,
    "Provide 80 students or an explicit pilot of 2–5",
  );
  check(
    students.every(
      (student) =>
        student &&
        typeof student.id === "string" &&
        student.id &&
        typeof student.token === "string" &&
        student.token,
    ),
    "Invalid test account profile",
  );
  check(
    new Set(students.map(({ id }) => id)).size === count &&
      new Set(students.map(({ token }) => token)).size === count,
    "Student IDs and tokens must be distinct",
  );
  check(
    env.LOAD_TA_TOKEN && env.OPS_READ_TOKEN && env.LOAD_CPP_SOURCE,
    "Missing TA, observer or C++ input",
  );
  check(
    env.LOAD_EXPECTED_SHA === undefined ||
      /^[a-f0-9]{40}$/u.test(env.LOAD_EXPECTED_SHA),
    "Expected deployment SHA must be a full commit hash",
  );
  return {
    origin: origin.origin,
    labId,
    students,
    count,
    ta: env.LOAD_TA_TOKEN,
    observer: env.OPS_READ_TOKEN,
    source: env.LOAD_CPP_SOURCE,
    expectedSha: env.LOAD_EXPECTED_SHA,
  };
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
}

async function runLoad(config) {
  const started = performance.now();
  const remaining = () => deadlineMs - (performance.now() - started);
  const runSignal = AbortSignal.timeout(deadlineMs);
  const basePath = `/v1/labs/${config.labId}/submissions`;
  const statuses = {};
  let serverErrors = 0;

  async function request(path, token, options = {}) {
    const signal = AbortSignal.any([runSignal, AbortSignal.timeout(12_000)]);
    const response = await fetch(config.origin + path, {
      ...options,
      signal,
      redirect: "error",
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers,
      },
    });
    statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    if (response.status >= 500) serverErrors++;
    return response;
  }

  async function revision() {
    const response = await request("/version");
    check(response.ok, "Cannot verify deployment version");
    const { sha } = await response.json();
    check(
      typeof sha === "string" && /^[a-f0-9]{40}$/u.test(sha),
      "Deployment did not provide a full SHA",
    );
    return sha;
  }
  const sha = await revision();
  check(
    config.expectedSha === undefined || config.expectedSha === sha,
    "Unexpected deployment commit",
  );
  async function roster() {
    const response = await request(`${basePath}?limit=100&offset=0`, config.ta);
    check(response.ok, "TA could not verify lab submissions");
    const { items } = await response.json();
    check(
      Array.isArray(items) && items.length < 100,
      "Lab roster is incomplete",
    );
    return items;
  }
  async function metrics() {
    const response = await request(
      `/v1/ops/metrics?labId=${config.labId}`,
      config.observer,
    );
    check(response.ok, "Observability endpoint failed");
    return response.json();
  }

  check(
    (await roster()).length === 0,
    "Lab must be fresh and dedicated to this run",
  );
  const before = await metrics();
  const first = performance.now();
  const firstSentAt = new Date().toISOString();
  let last = first;
  let lastSentAt = firstSentAt;
  const admissions = await Promise.all(
    config.students.map(async ({ token, id }) => {
      const key = randomUUID();
      const sent = performance.now();
      last = sent;
      lastSentAt = new Date().toISOString();
      const row = {
        id,
        token,
        sent,
        status: null,
        submissionId: null,
        finalMs: null,
        judge: null,
        failure: null,
      };
      try {
        const submit = () =>
          request(basePath, token, {
            method: "POST",
            body: JSON.stringify({ source: config.source }),
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
          });
        let response = await submit();
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get("retry-after") ?? "1");
          if (
            Number.isFinite(retryAfter) &&
            retryAfter >= 0 &&
            retryAfter <= 60 &&
            remaining() > retryAfter * 1000 + 12_000
          ) {
            await response.body?.cancel();
            await sleep(Math.max(1, retryAfter) * 1000, undefined, {
              signal: runSignal,
            });
            response = await submit();
          }
        }
        row.status = response.status;
        if (response.status !== 202) {
          row.failure = `http_${response.status}`;
          return row;
        }
        const data = await response.json();
        if (!uuid.test(data.submissionId)) {
          row.failure = "invalid_receipt";
          return row;
        }
        row.submissionId = data.submissionId;
        return row;
      } catch {
        row.failure = "admission_transport";
        return row;
      }
    }),
  );

  const active = admissions.filter((row) => row.submissionId);
  while (remaining() > 15_000) {
    const pending = active.filter(
      (row) => row.finalMs === null && !row.failure,
    );
    if (!pending.length) break;
    for (
      let offset = 0;
      offset < pending.length && remaining() > 15_000;
      offset += 8
    ) {
      await Promise.all(
        pending.slice(offset, offset + 8).map(async (row) => {
          try {
            const response = await request(
              `/v1/submissions/${row.submissionId}`,
              row.token,
            );
            if (!response.ok) {
              if (response.status < 500 && response.status !== 429)
                row.failure = `poll_http_${response.status}`;
              await response.body?.cancel();
              return;
            }
            const data = await response.json();
            if (data.judgeVerdict) {
              row.finalMs = Math.round(performance.now() - row.sent);
              row.judge = data.judgeVerdict;
            } else if (data.status === "failed") row.failure = "job_failed";
          } catch {
            /* Another bounded polling round may recover the request. */
          }
        }),
      );
    }
    if (active.some((row) => row.finalMs === null && !row.failure))
      await sleep(randomInt(1_000, 1_400), undefined, {
        signal: runSignal,
      });
  }
  const finals = admissions.flatMap((row) =>
    row.finalMs === null ? [] : [row.finalMs],
  );
  let after = null;
  let rosterVerified = false;
  let duplicateCount = null;
  let finalSha = null;
  try {
    const rows = await roster();
    duplicateCount =
      rows.length - new Set(rows.map((row) => row.studentId)).size;
    const acceptedIds = new Set(active.map((row) => row.submissionId));
    rosterVerified =
      rows.length === config.count &&
      acceptedIds.size === config.count &&
      rows.every((row) => acceptedIds.has(row.submissionId));
    after = await metrics();
    finalSha = await revision();
  } catch {
    /* Report missing audit evidence and exit unsuccessfully below. */
  }
  const dispatchWindowMs = Math.round(last - first);
  const pass =
    finals.length === config.count &&
    duplicateCount === 0 &&
    rosterVerified &&
    serverErrors === 0 &&
    dispatchWindowMs <= windowMs &&
    after !== null &&
    finalSha === sha;
  return {
    runId: randomUUID(),
    origin: config.origin,
    sha,
    finalSha,
    labId: config.labId,
    firstSentAt,
    lastSentAt,
    dispatchWindowMs,
    attempted: config.count,
    accepted: active.length,
    final: finals.length,
    failed: config.count - finals.length,
    duplicateCount,
    rosterVerified,
    httpStatuses: statuses,
    serverErrors,
    receiptToObservedJudgeMs: {
      p50: percentile(finals, 0.5),
      p95: percentile(finals, 0.95),
    },
    queueDrainMs:
      finals.length === config.count
        ? Math.max(...admissions.map((row) => row.sent - first + row.finalMs))
        : null,
    modelSubmissions: after
      ? after.model.submissions - before.model.submissions
      : null,
    modelCalls: after ? after.model.calls - before.model.calls : null,
    spend: after?.spend ?? null,
    outcomes: admissions.map(
      ({ submissionId, status, finalMs, judge, failure }) => ({
        submissionId,
        status,
        finalMs,
        judge,
        failure: failure ?? (finalMs === null ? "unfinished" : null),
      }),
    ),
    pass,
  };
}

try {
  const report = await runLoad(configuration(process.env));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.pass ? 0 : 1;
} catch {
  console.error(
    "Load run stopped: check the approved origin, lab profile, credentials and time limit.",
  );
  process.exitCode = 1;
}
