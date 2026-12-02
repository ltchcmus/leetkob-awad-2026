import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { loadModelRouter } from "../ai/config.ts";
import type { CallLog } from "../ai/types.ts";
import { checkSubmission } from "./orchestrator.ts";
import type { CheckerConstraint, CheckerInput } from "./hard-rules.ts";
import { evaluateWithQuotaWait } from "./quota-wait.ts";

// Leave two minutes of the grading limit to finish hard rules and write output.
const MARKING_MODEL_WINDOW_MS = 28 * 60_000;

type CliOptions = { data: string; predictions: string };

type PredictionRow = {
  solution: string;
  constraint: string;
  verdict: "pass" | "violation" | "unsure";
  evidence: Array<{ line: number; text: string }>;
};

function parseOptions(arguments_: string[]): CliOptions {
  if (arguments_.length !== 4) {
    throw new Error(
      "Usage: leetkob-checker --data <folder> --predictions <file>",
    );
  }

  let data: string | undefined;
  let predictions: string | undefined;
  for (let index = 0; index < arguments_.length; index += 2) {
    const flag = arguments_[index];
    const value = arguments_[index + 1];
    if (value === undefined) {
      throw new Error("Missing argument value");
    }
    if (flag === "--data") {
      data = value;
    } else if (flag === "--predictions") {
      predictions = value;
    } else {
      throw new Error("Unknown argument. Use --data and --predictions");
    }
  }
  if (data === undefined || predictions === undefined) {
    throw new Error("Both --data and --predictions are required");
  }
  return { data, predictions };
}

function inDataset(root: string, file: string): string {
  const resolved = realpathSync(file);
  if (!isInside(root, resolved))
    throw new Error("Input resolves outside the selected dataset");
  return resolved;
}

function readText(root: string, file: string): string {
  const path = inDataset(root, file);
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > 1024 * 1024)
    throw new Error("Dataset inputs must be regular files at most one MiB");
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      readFileSync(path),
    );
  } catch (cause) {
    throw new Error("Dataset input could not be read as UTF-8", { cause });
  }
}

function readConstraints(
  root: string,
  path: string,
  official: boolean,
): CheckerConstraint[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readText(root, path)) as unknown;
  } catch (cause) {
    throw new Error(
      "Cannot read valid JSON constraints from constraints.json",
      {
        cause,
      },
    );
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("constraints.json must contain a nonempty array");
  }
  const ids = new Set<string>();
  return parsed.map((item, index) => {
    if (
      item === null ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      typeof item.text !== "string" ||
      !item.text.trim()
    ) {
      throw new Error(`Invalid proposed constraint at index ${index}`);
    }
    const deduction = official ? item.deduction : item.deductionTenths;
    const deductionTenths =
      typeof deduction === "number"
        ? official
          ? deduction * 10
          : deduction
        : NaN;
    if (
      !Number.isSafeInteger(deductionTenths) ||
      deductionTenths < 0 ||
      deductionTenths > 100
    ) {
      throw new Error(`Invalid deduction at index ${index}`);
    }
    if (ids.has(item.id)) {
      throw new Error(`Duplicate constraint id at index ${index}`);
    }
    ids.add(item.id);
    return {
      id: item.id,
      text: item.text,
      deductionTenths,
    };
  });
}

function cppFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...cppFiles(path));
    } else if (entry.isFile() && entry.name.endsWith(".cpp")) {
      files.push(path);
    }
  }
  return files.sort((left, right) => left.localeCompare(right));
}

function solutionId(solutionsDirectory: string, file: string): string {
  return relative(solutionsDirectory, file)
    .replaceAll(sep, "/")
    .replace(/\.cpp$/, "");
}

type DatasetInput = CheckerInput & { labId: string };

function readProblem(
  root: string,
  problemDirectory: string,
  solutionsDirectory: string,
  labId: string,
  official: boolean,
): DatasetInput[] {
  const statement = readText(root, join(problemDirectory, "statement.md"));
  const constraints = readConstraints(
    root,
    join(problemDirectory, "constraints.json"),
    official,
  );
  const sourceRoot = inDataset(root, solutionsDirectory);
  return cppFiles(sourceRoot).map((file) => ({
    labId,
    solution: (official ? labId + "/" : "") + solutionId(sourceRoot, file),
    statement,
    source: readText(root, file),
    constraints,
  }));
}

export function readDataset(directory: string): DatasetInput[] {
  const root = realpathSync(directory);
  const problems = join(root, "problems");
  const solutions = join(root, "solutions");
  const inputs = existsSync(problems)
    ? readdirSync(inDataset(root, problems), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
        .flatMap((id) =>
          readProblem(root, join(problems, id), join(solutions, id), id, true),
        )
    : readProblem(root, root, solutions, "dataset", false);
  if (!inputs.length) throw new Error("Dataset has no C++ solutions");
  const solutionIds = new Set<string>();
  for (const input of inputs) {
    if (solutionIds.has(input.solution)) {
      throw new Error(`Duplicate solution id: ${input.solution}`);
    }
    solutionIds.add(input.solution);
  }
  return inputs;
}

function isInside(root: string, path: string): boolean {
  const child = relative(root, path);
  return !isAbsolute(child) && child !== ".." && !child.startsWith(".." + sep);
}

function predictionPath(data: string, output: string): string {
  const folder = realpathSync(dirname(resolve(output)));
  const destination = join(folder, basename(output));
  const official = new URL("../../datasets/official-dev/", import.meta.url);
  const root = realpathSync(data);
  const reserved = new Set([
    "labels.jsonl",
    "eval.mjs",
    "constraints.json",
    "statement.md",
  ]);
  const overwritesInput =
    isInside(root, destination) &&
    (relative(root, folder) !== "" ||
      reserved.has(basename(destination).toLowerCase()));
  if (
    overwritesInput ||
    (existsSync(official) && isInside(realpathSync(official), destination))
  )
    throw new Error(
      "Prediction destination overlaps protected input or official scoring data",
    );
  return destination;
}

export async function runCli(
  arguments_: string[],
  signal?: AbortSignal,
): Promise<void> {
  const options = parseOptions(arguments_);
  const destination = predictionPath(options.data, options.predictions);
  const window =
    process.env.MODEL_OFF === "0" && process.env.LEETKOB_QUOTA_WAIT === "1"
      ? {
          deadline: performance.now() + MARKING_MODEL_WINDOW_MS,
          signal: AbortSignal.any([
            AbortSignal.timeout(MARKING_MODEL_WINDOW_MS),
            ...(signal ? [signal] : []),
          ]),
        }
      : undefined;
  let entries: CallLog[] = [];
  const router = loadModelRouter(process.env, {
    write(entry) {
      if (window) entries.push(entry);
      process.stderr.write(JSON.stringify(entry) + "\n");
    },
  });
  if (process.env.MODEL_OFF === "0" && !router.ready)
    throw new Error(
      "Model-on requires a configured free provider and explicit quotas",
    );
  const rows: PredictionRow[] = [];
  // Chain requests serially: provider limits and cancellation apply to one active input.
  await readDataset(options.data).reduce(async (previous, input) => {
    await previous;
    const checked = window
      ? await evaluateWithQuotaWait(
          async () => {
            entries = [];
            const signal =
              performance.now() >= window.deadline
                ? AbortSignal.abort()
                : window.signal;
            const result = await checkSubmission(input, router, signal);
            return { result, entries };
          },
          {
            ...window,
            now: () => performance.now(),
            wait: async (ms) => {
              try {
                await sleep(ms, undefined, { signal: window.signal });
              } catch (error) {
                if (!window.signal.aborted) throw error;
              }
            },
          },
        )
      : await checkSubmission(input, router, signal);
    rows.push(
      ...checked.evaluations.map((evaluation) => ({
        solution: input.solution,
        constraint: evaluation.constraintId,
        verdict: evaluation.verdict,
        evidence: evaluation.evidence,
      })),
    );
  }, Promise.resolve());
  const temp = join(
    dirname(destination),
    ".predictions-" + randomUUID() + ".tmp",
  );
  try {
    writeFileSync(
      temp,
      rows.map((row) => JSON.stringify(row)).join("\n") + "\n",
      { flag: "wx", mode: 0o600 },
    );
    renameSync(temp, destination);
  } finally {
    rmSync(temp, { force: true });
  }
}

if (import.meta.main) {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  try {
    await runCli(process.argv.slice(2), controller.signal);
    if (controller.signal.aborted) process.exitCode = 130;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    process.stderr.write(`checker: ${message}\n`);
    process.exitCode = 2;
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
  }
}
