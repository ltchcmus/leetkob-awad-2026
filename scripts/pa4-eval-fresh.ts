import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { loadModelRouter } from "../src/ai/config.ts";
import { readDataset } from "../src/checker/cli.ts";
import { checkSubmission } from "../src/checker/orchestrator.ts";
import type { CallLog } from "../src/ai/types.ts";
import { hostedEvalWindowMs } from "../src/checker/quota-wait.ts";
import { RateLimiter } from "../src/ai/rate-limiter.ts";
import { createEvalTokenReservation } from "./eval-token-reservation.ts";
import { maxProviderRetries, runEvalQuotaQueue } from "./eval-quota-queue.ts";
import { makePrompt } from "../src/ai/prompt.ts";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { routeHardRules } from "../src/checker/hard-rules.ts";

const [root, ...arguments_] = process.argv.slice(2);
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
const inputs = datasets.map(readDataset);
const config = process.env;
const concurrency = Number(config.GROQ_CONCURRENCY);
const maxOutputTokens = Number(config.LLM_MAX_OUTPUT_TOKENS ?? 2048);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 5)
  throw new Error("Hosted Eval concurrency must be between 1 and 5");
if (
  config.GROQ_MODEL !== "openai/gpt-oss-20b" &&
  config.GROQ_MODEL !== "openai/gpt-oss-120b"
)
  throw new Error("Hosted Eval requires an approved GPT-OSS model");
const estimate = createEvalTokenReservation(config.GROQ_MODEL);
const provenance = {
  sha: git("rev-parse", "HEAD"),
  sourceTree: git("rev-parse", "HEAD:src"),
  datasets,
  runnerWindowMs: hostedEvalWindowMs * repeats,
  maxRateLimitRetries: maxProviderRetries,
  scheduler: { concurrency, reservation: "o200k-base-with-schema-and-framing" },
  inputDigests: Object.fromEntries(
    datasets.map((data, index) => [
      data,
      createHash("sha256").update(JSON.stringify(inputs[index])).digest("hex"),
    ]),
  ),
  config: Object.fromEntries(
    configNames.map((key) => [key, process.env[key] ?? null]),
  ),
};
type Result = Awaited<ReturnType<typeof checkSubmission>>;
type Task = {
  request: ReturnType<typeof readDataset>[number];
  logPath: string;
  entries: CallLog[];
  reservation: number;
  result?: Result;
};
const context = new AsyncLocalStorage<Task>();
// CI still leaves five minutes outside the evaluator for setup, scoring and upload.
const deadline = performance.now() + repeats * hostedEvalWindowMs;
const runSignal = AbortSignal.timeout(repeats * hostedEvalWindowMs);
let limiter: RateLimiter | undefined;
const router = loadModelRouter(config, {
  admission(provider) {
    limiter = new RateLimiter(provider.quota);
    return { limiter, estimate };
  },
  write(entry) {
    const task = context.getStore();
    if (!task) throw new Error("Missing task context for Eval log");
    appendFileSync(
      task.logPath,
      JSON.stringify({ ...entry, solution: task.request.solution }) + "\n",
    );
    task.entries.push(entry);
  },
});
if (config.MODEL_OFF !== "0" || !router.ready || !limiter)
  throw new Error("Missing real model profile");
const secrets = [
  config.GROQ_API_KEY ?? "",
  config.GEMINI_API_KEY ?? "",
  config.NVIDIA_API_KEY ?? "",
];
const roots =
  repeats > 1
    ? Array.from({ length: repeats }, (_, i) => join(root, "run" + (i + 1)))
    : [root];
let retryBudget = maxProviderRetries;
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
  const groups = inputs.map((dataset, index) => {
    const output = join(runRoot, String(index));
    mkdirSync(output);
    const predictions = join(output, "predictions.jsonl");
    writeFileSync(predictions, "", { flag: "wx" });
    const tasks: Task[] = dataset.map((input) => {
      const request = { ...input, labId: index + "/" + input.labId };
      const semanticIds = new Set(
        routeHardRules(request)
          .filter((route) => route.kind === "semantic")
          .map((route) => route.constraintId),
      );
      const prepared = semanticIds.size
        ? makePrompt(
            {
              ...request,
              constraints: request.constraints.filter((row) =>
                semanticIds.has(row.id),
              ),
            },
            secrets,
          )
        : undefined;
      if (prepared)
        appendFileSync(
          join(output, "sanitized-prompts.jsonl"),
          JSON.stringify({
            solution: input.solution,
            prompt: prepared.prompt,
          }) + "\n",
          { mode: 0o600 },
        );
      return {
        request,
        logPath: join(output, "call-log.jsonl"),
        entries: [],
        reservation: prepared
          ? estimate({ prompt: prepared.prompt, maxOutputTokens })
          : 0,
      };
    });
    return { predictions, tasks };
  });
  const tasks = groups.flatMap((group) => group.tasks);
  const evaluate = (task: Task) =>
    context.run(task, () => checkSubmission(task.request, router, runSignal));
  const start = performance.now();
  try {
    // Hard-rule-only and locally refused prompts do not compete with model work.
    for (const task of tasks)
      if (!task.reservation) task.result = await evaluate(task);
    const stats = await runEvalQuotaQueue(
      tasks.filter((task) => task.reservation > 0),
      {
        concurrency,
        limiter,
        deadline,
        retryBudget,
        signal: runSignal,
        async execute(task) {
          const previous = task.entries.length;
          const result = await evaluate(task);
          const entries = task.entries.slice(previous);
          const entry = entries[0];
          if (entries.length !== 1 || !entry?.dispatched)
            throw new Error(
              "Eval admission changed before dispatch or its budget was exhausted",
            );
          if (entry.modelActual && entry.modelActual !== config.GROQ_MODEL)
            throw new Error(
              "Groq returned a model other than the approved Eval model",
            );
          if (entry.outcome === "rate_limit" && entry.httpStatus === 429)
            return {
              kind: "throttled",
              retryAfterMs: entry.providerRetryAfterMs,
            };
          if (["timeout", "connection", "cancelled"].includes(entry.outcome))
            throw new Error(
              "Ambiguous transport stopped Eval. Preserve this run before retrying.",
            );
          if (
            entry.usage &&
            ((entry.usage.inputTokens ?? 0) >
              task.reservation - maxOutputTokens ||
              (entry.usage.outputTokens ?? 0) +
                (entry.usage.reasoningTokens ?? 0) >
                maxOutputTokens)
          )
            throw new Error("Provider usage exceeded the reservation envelope");
          task.result = result;
          return { kind: "completed" };
        },
      },
    );
    retryBudget -= stats.retries;
    writeFileSync(
      join(runRoot, "scheduler.json"),
      JSON.stringify(
        { ...stats, durationMs: Math.round(performance.now() - start) },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
  } finally {
    // Use input order and task contexts independently of completion order.
    for (const group of groups) {
      const rows = group.tasks.flatMap(
        (task) =>
          task.result?.evaluations.map((row) =>
            JSON.stringify({
              solution: task.request.solution,
              constraint: row.constraintId,
              verdict: row.verdict,
              evidence: row.evidence,
            }),
          ) ?? [],
      );
      if (rows.length)
        appendFileSync(group.predictions, rows.join("\n") + "\n");
    }
  }
}
