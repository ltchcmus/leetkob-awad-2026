import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { loadModelRouter } from "../src/ai/config.ts";
import { readDataset } from "../src/checker/cli.ts";
import { checkSubmission } from "../src/checker/orchestrator.ts";
import type { CallLog } from "../src/ai/types.ts";
import { evaluateWithQuotaWait } from "./eval-quota-wait.ts";

const [root, ...datasets] = process.argv.slice(2);
if (!root || !datasets.length)
  throw new Error("Provide an output directory and datasets");
let logPath: string;
let dispatched = false;
let uncertain = false;
let solution = "";
let entries: CallLog[] = [];
// Allow the final quota window and reserve 90 seconds of the 28-minute CI budget.
const deadline = performance.now() + 26 * 60_000 + 30_000;
// The router validates RPM and independently enforces the rolling request/token limits.
const interCallDelay = Math.ceil(60_000 / Number(process.env.GROQ_RPM)) + 100;
const router = loadModelRouter(process.env, {
  write(entry) {
    entries.push(entry);
    appendFileSync(logPath, JSON.stringify({ ...entry, solution }) + "\n");
    if (entry.dispatched) dispatched = true;
    if (
      entry.outcome === "rate_limit" ||
      (entry.dispatched &&
        ["timeout", "connection", "cancelled"].includes(entry.outcome))
    )
      uncertain = true;
  },
});
if (process.env.MODEL_OFF !== "0" || !router.ready)
  throw new Error("Missing real model profile");
for (const [index, dataset] of datasets.entries()) {
  const output = join(root, String(index));
  mkdirSync(output);
  logPath = join(output, "call-log.jsonl");
  const predictions = join(output, "predictions.jsonl");
  writeFileSync(predictions, "", { flag: "wx" });
  for (const input of readDataset(dataset)) {
    solution = input.solution;
    const request = { ...input, labId: `${index}/${input.labId}` };
    if (performance.now() >= deadline)
      throw new Error("Eval runner deadline reached");
    const result = await evaluateWithQuotaWait(
      async () => {
        entries = [];
        const result = await checkSubmission(request, router);
        return { result, entries };
      },
      { deadline, now: () => performance.now(), wait: delay },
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
    if (dispatched) await delay(interCallDelay);
    dispatched = false;
  }
}
