import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadModelRouter } from "../src/ai/config.ts";
import { readDataset } from "../src/checker/cli.ts";

const root = process.argv[2];
if (!root) throw new Error("Provide a fresh evidence directory");
if (
  process.env.MODEL_OFF !== "0" ||
  !process.env.GROQ_TPD ||
  !loadModelRouter().ready
)
  throw new Error(
    "Real evaluation requires a verified free profile with explicit daily token quota",
  );
mkdirSync(root);

let failed = false;
// One evaluator process owns the provider windows for the entire gate.
const datasets = [
  "datasets/official-dev",
  "test/eval-cases/own",
  "test/eval-cases/pa4-extra",
  "test/eval-cases/pa4-baseline",
];
const evaluated = spawnSync(
  process.execPath,
  ["scripts/pa4-eval-fresh.ts", root, ...datasets],
  { stdio: "inherit" },
);
if (evaluated.status !== 0) failed = true;
for (const [index, dataset] of datasets.entries()) {
  const directory = join(root, String(index));
  const predictions = join(directory, "predictions.jsonl");
  try {
    const expected = readDataset(dataset).reduce(
      (total, item) => total + item.constraints.length,
      0,
    );
    const count = readFileSync(predictions, "utf8")
      .split("\n")
      .filter(Boolean).length;
    if (expected !== count) failed = true;
    const scored = spawnSync(
      process.execPath,
      [
        "datasets/official-dev/eval.mjs",
        "--data",
        dataset,
        "--predictions",
        predictions,
        "--json",
        join(directory, "score.json"),
      ],
      { encoding: "utf8" },
    );
    writeFileSync(join(directory, "report.txt"), scored.stdout + scored.stderr);
    console.info(scored.stdout);
    if (scored.status !== 0) failed = true;
  } catch {
    console.error(`Missing or invalid output for dataset ${dataset}`);
    failed = true;
  }
}
process.exitCode = failed ? 1 : 0;
