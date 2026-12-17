import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const sha = "a".repeat(40);

function run(mode: string) {
  const studentCount = mode === "retry" ? 80 : 3;
  const students = Array.from({ length: studentCount }, (_, index) => ({
    id: String(index + 1),
    token: "fixture-" + (index + 1),
  }));
  const stub = `
    const ran = new Map();
    let initialKey;
    let versions = 0;
    globalThis.fetch = async (url, options) => {
      const { pathname, search } = new URL(url);
      if (pathname === '/version') {
        const drift = process.env.LOAD_TEST_MODE === 'drift' && versions++ > 0;
        return Response.json({sha: (drift ? 'b' : 'a').repeat(40)});
      }
      if (pathname.startsWith('/v1/ops/metrics'))
        return Response.json({model:{submissions:0,calls:0},spend:[]});
      if (pathname === '/v1/labs/1/submissions' && search)
        return Response.json({items:[...ran.values()]});
      if (pathname === '/v1/labs/1/submissions' && options.method === 'POST') {
        const studentId = options.headers.Authorization.replace('Bearer fixture-', '');
        if (studentId === '1' && process.env.LOAD_TEST_MODE === 'retry') {
          if (!initialKey) {
            initialKey = options.headers['Idempotency-Key'];
            return new Response(null,{status:429,headers:{'Retry-After':'0'}});
          }
          if (initialKey !== options.headers['Idempotency-Key']) throw new Error('Changed retry identity');
        }
        if (ran.has(studentId)) throw new Error('Duplicate admission');
        const submissionId = '00000000-0000-0000-0000-' + studentId.padStart(12,'0');
        ran.set(studentId,{studentId,submissionId});
        return Response.json({submissionId},{status:202});
      }
      if (pathname.startsWith('/v1/submissions/')) return Response.json({judgeVerdict:'AC'});
      throw new Error('Unexpected request');
    };`;
  return spawnSync(
    process.execPath,
    [
      "--import",
      "data:text/javascript;base64," + Buffer.from(stub).toString("base64"),
      fileURLToPath(new URL("../load/run.mjs", import.meta.url)),
    ],
    {
      encoding: "utf8",
      timeout: 10_000,
      env: {
        BASE_URL: "https://load-fixture.invalid",
        LOAD_APPROVED_ORIGIN: "https://load-fixture.invalid",
        LOAD_LAB_ID: "1",
        LOAD_STUDENTS_JSON: JSON.stringify(students),
        LOAD_TA_TOKEN: "fixture-ta",
        OPS_READ_TOKEN: "fixture-observer",
        LOAD_CPP_SOURCE: "int main() {}",
        LOAD_TEST_MODE: mode,
        LOAD_EXPECTED_SHA: mode === "wrong" ? "b".repeat(40) : sha,
        ...(studentCount === 3 && { LOAD_PILOT_COUNT: "3" }),
      },
    },
  );
}

test("load runner admits 80 accounts once when one request retries after a 429", () => {
  const child = run("retry");
  assert.equal(child.status, 0, child.stderr);
  const result = JSON.parse(child.stdout);
  assert.equal(result.final, 80);
  assert.equal(result.duplicateCount, 0);
  assert.equal(result.httpStatuses["429"], 1);
  assert.equal(result.finalSha, sha);
  assert.doesNotMatch(child.stdout, /fixture-(?:ta|observer)/u);
});

test("load runner refuses an unexpected SHA and detects a mid-run deployment change", () => {
  assert.equal(run("wrong").status, 1);
  const drift = run("drift");
  assert.equal(drift.status, 1, drift.stderr);
  const result = JSON.parse(drift.stdout);
  assert.equal(result.final, 3);
  assert.equal(result.finalSha, "b".repeat(40));
  assert.equal(result.pass, false);
});
