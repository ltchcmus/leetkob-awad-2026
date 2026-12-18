import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { loadModelRouter } from "../src/ai/config.ts";
import { readDataset } from "../src/checker/cli.ts";
import { checkSubmission } from "../src/checker/orchestrator.ts";
import type { CallLog } from "../src/ai/types.ts";
import {
  evaluateWithQuotaWait,
  hostedEvalWindowMs,
} from "../src/checker/quota-wait.ts";
import { makePrompt } from "../src/ai/prompt.ts";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { routeHardRules } from "../src/checker/hard-rules.ts";

const [root, ...arguments_] = process.argv.slice(2);
const maxRateLimitRetries = 6;
const repeats = arguments_.includes("--repeats=3")
  ? 3
  : arguments_.includes("--repeats=2")
    ? 2
    : 1;
const datasets = arguments_.filter(
  (arg) => !["--repeats=2", "--repeats=3"].includes(arg),
);
if (repeats > 1 && process.env.PA4_REPEAT_QUOTA_APPROVED !== "true")
  throw new Error("Approve remaining quota before repeated evaluation");

if (!root || !datasets.length)
  throw new Error("Provide an output directory and datasets");
if (
  process.env.LLM_PRIMARY !== "groq" ||
  process.env.LLM_FALLBACK ||
  process.env.LLM_FALLBACK_2
)
  throw new Error("Evaluation requires the single-host Groq-only profile");
const git = (...args: string[]) =>
  execFileSync(
    process.platform === "win32"
      ? "C:/Program Files/Git/cmd/git.exe"
      : "/usr/bin/git",
    args,
    { encoding: "utf8" },
  ).trim();
if (git("status", "--porcelain", "--untracked-files=no"))
  throw new Error("Freeze and commit checker source before evaluation");
mkdirSync(root, { recursive: true });
const configNames = [
  "MODEL_OFF",
  "LLM_PRIMARY",
  "LLM_MAX_ATTEMPTS",
  "LLM_MAX_OUTPUT_TOKENS",
  "LLM_TIMEOUT_MS",
  "LLM_LAB_MAX_CALLS",
  "LLM_LAB_MAX_TOKENS",
  "LLM_ALLOW_PAID",
  "LLM_LAB_BUDGET_USD",
  "GROQ_MODEL",
  "GROQ_FREE_VERIFIED_MODEL",
  "GROQ_RPM",
  "GROQ_RPD",
  "GROQ_TPM",
  "GROQ_TPD",
  "GROQ_CONCURRENCY",
];
const provenance = {
  sha: git("rev-parse", "HEAD"),
  sourceTree: git("rev-parse", "HEAD:src"),
  datasets,
  runnerWindowMs: hostedEvalWindowMs * repeats,
  maxRateLimitRetries,
  inputDigests: Object.fromEntries(
    datasets.map((data) => [
      data,
      createHash("sha256")
        .update(JSON.stringify(readDataset(data)))
        .digest("hex"),
    ]),
  ),
  config: Object.fromEntries(
    configNames.map((key) => [key, process.env[key] ?? null]),
  ),
};
let logPath: string;
let dispatched = false;
let uncertain = false;
let rateLimitDenials = 0;
let solution = "";
let entries: CallLog[] = [];
// CI leaves five minutes outside the serial evaluator for setup, scoring and upload.
const deadline = performance.now() + repeats * hostedEvalWindowMs;
const runSignal = AbortSignal.timeout(repeats * hostedEvalWindowMs);
// The router validates RPM and independently enforces the rolling request/token limits.
const interCallDelay = Math.ceil(60_000 / Number(process.env.GROQ_RPM)) + 100;
const router = loadModelRouter(process.env, {
  write(entry) {
    entries.push(entry);
    appendFileSync(logPath, JSON.stringify({ ...entry, solution }) + "\n");
    if (entry.dispatched) dispatched = true;
    if (entry.dispatched && entry.httpStatus === 429) rateLimitDenials++;
    if (
      entry.dispatched &&
      ["timeout", "connection", "cancelled"].includes(entry.outcome)
    )
      uncertain = true;
  },
});
if (process.env.MODEL_OFF !== "0" || !router.ready)
  throw new Error("Missing real model profile");
const roots =
  repeats > 1
    ? Array.from({ length: repeats }, (_, i) => join(root, "run" + (i + 1)))
    : [root];
for (const runRoot of roots) {
  mkdirSync(runRoot, { recursive: true });
  writeFileSync(
    join(runRoot, "provenance.json"),
    JSON.stringify(
      { ...provenance, startedAt: new Date().toISOString() },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  for (const [index, dataset] of datasets.entries()) {
    const output = join(runRoot, String(index));
    mkdirSync(output);
    logPath = join(output, "call-log.jsonl");
    const predictions = join(output, "predictions.jsonl");
    writeFileSync(predictions, "", { flag: "wx" });
    for (const input of readDataset(dataset)) {
      solution = input.solution;
      const request = { ...input, labId: `${index}/${input.labId}` };
      const semanticIds = new Set(
        routeHardRules(request)
          .filter((r) => r.kind === "semantic")
          .map((r) => r.constraintId),
      );
      const prepared = semanticIds.size
        ? makePrompt(
            {
              ...request,
              constraints: request.constraints.filter((c) =>
                semanticIds.has(c.id),
              ),
            },
            [
              process.env.GROQ_API_KEY ?? "",
              process.env.GEMINI_API_KEY ?? "",
              process.env.NVIDIA_API_KEY ?? "",
            ],
          )
        : undefined;
      if (prepared)
        appendFileSync(
          join(output, "sanitized-prompts.jsonl"),
          JSON.stringify({
            solution,
            prompt: prepared.prompt,
          }) + "\n",
          { mode: 0o600 },
        );
      if (performance.now() >= deadline)
        throw new Error("Eval runner deadline reached");
      const result = await evaluateWithQuotaWait(
        async () => {
          entries = [];
          const result = await checkSubmission(request, router, runSignal);
          return { result, entries };
        },
        {
          deadline,
          now: () => performance.now(),
          wait: delay,
          signal: runSignal,
          retryExplicitRateLimit: rateLimitDenials < maxRateLimitRetries,
        },
      );
      for (const row of result.evaluations) {
        appendFileSync(
          predictions,
          JSON.stringify({
            solution,
            constraint: row.constraintId,
            verdict: row.verdict,
            evidence: row.evidence,
          }) + "\n",
        );
        if (["quota", "budget", "unconfigured"].includes(row.reason ?? ""))
          process.exitCode = 1;
      }
      if (uncertain)
        throw new Error(
          "Provider limit or uncertain transport stopped evaluation. Preserve this run's evidence before retrying.",
        );
      if (result.evaluations.some((row) => row.reason === "rate_limit"))
        throw new Error(
          "Provider cooldown exceeds the bounded retry or rejected the retry",
        );
      if (dispatched) await delay(interCallDelay);
      dispatched = false;
    }
  }
}
