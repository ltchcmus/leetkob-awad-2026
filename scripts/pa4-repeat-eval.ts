import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
const [root] = process.argv.slice(2);
if (!root) throw new Error("Provide a fresh output directory");
if (process.env.PA4_REPEAT_QUOTA_APPROVED !== "true")
  throw new Error(
    "Verify remaining quota and approve PA4_REPEAT_QUOTA_APPROVED",
  );
mkdirSync(root);
const datasets = [
  "datasets/official-dev",
  "test/eval-cases/own",
  "test/eval-cases/pa4-extra",
  "test/eval-cases/pa4-baseline",
];
// One router process keeps request and token counters across all three runs.
const evaluated = spawnSync(
  process.execPath,
  ["scripts/pa4-eval-fresh.ts", root, "--repeats=3", ...datasets],
  { stdio: "inherit", timeout: 116 * 60_000 },
);
let failed = evaluated.status !== 0;
const paths = [1, 2, 3].map((i) => resolve(join(root, "run" + i)));
for (const path of paths)
  for (const [i, data] of datasets.entries()) {
    const dir = join(path, String(i));
    const predictions = join(dir, "predictions.jsonl");
    if (!existsSync(predictions)) {
      failed = true;
      continue;
    }
    const scored = spawnSync(
      process.execPath,
      [
        "datasets/official-dev/eval.mjs",
        "--data",
        data,
        "--predictions",
        predictions,
        "--json",
        join(dir, "score.json"),
      ],
      { encoding: "utf8" },
    );
    writeFileSync(join(dir, "report.txt"), scored.stdout + scored.stderr);
    if (scored.status !== 0) failed = true;
  }
const summary = spawnSync(
  process.execPath,
  ["scripts/pa4-compare-runs.ts", join(root, "comparison.json"), ...paths],
  { stdio: "inherit" },
);
if (summary.status !== 0) failed = true;
process.exitCode = failed ? 1 : 0;
