import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readDataset } from "../src/checker/cli.ts";
import { routeHardRules } from "../src/checker/hard-rules.ts";

type Prediction = {
  solution: string;
  constraint: string;
  verdict: "pass" | "violation" | "unsure";
};
type Score = {
  pairs: number;
  recall: number;
  unsureRate: number;
  wrongful: number;
  missing: number;
};
type Provenance = {
  sha: string;
  sourceTree: string;
  datasets: string[];
  config: Record<string, string | null>;
  inputDigests: Record<string, string>;
};
const json = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
export function compareRuns(paths: readonly string[], officialOnly = false) {
  if (paths.length !== 3 || new Set(paths.map((p) => resolve(p))).size !== 3)
    throw new Error("Provide three distinct complete run directories");
  const provenance = paths.map((p) =>
    json<Provenance>(join(p, "provenance.json")),
  );
  const signature = (p: Provenance) =>
    JSON.stringify([
      p.sha,
      p.sourceTree,
      officialOnly ? p.datasets[0] : p.datasets,
      p.config,
      officialOnly ? p.inputDigests[p.datasets[0]!] : p.inputDigests,
    ]);
  if (
    provenance.some(
      (p) =>
        !p.sha ||
        !p.sourceTree ||
        !p.inputDigests ||
        signature(p) !== signature(provenance[0]!),
    )
  )
    throw new Error("Run source, dataset or configuration provenance differs");
  const maps = paths.map((path) => {
    const rows = jsonLines<Prediction>(join(path, "0", "predictions.jsonl"));
    const map = new Map<string, string>();
    for (const row of rows) {
      if (
        typeof row.solution !== "string" ||
        typeof row.constraint !== "string" ||
        !["pass", "violation", "unsure"].includes(row.verdict)
      )
        throw new Error("Invalid prediction row");
      const key = JSON.stringify([row.solution, row.constraint]);
      if (map.has(key)) throw new Error("Duplicate prediction pair");
      map.set(key, row.verdict);
    }
    if (!map.size) throw new Error("Empty predictions");
    return map;
  });
  const keys = [...maps[0]!.keys()].sort((a, b) => a.localeCompare(b));
  if (maps.some((m) => m.size !== keys.length || keys.some((k) => !m.has(k))))
    throw new Error("Prediction populations differ");
  const scores = paths.map((p) => json<Score>(join(p, "0", "score.json")));
  if (
    scores.some(
      (s) =>
        s.pairs !== keys.length ||
        s.missing !== 0 ||
        !Number.isFinite(s.recall) ||
        !Number.isFinite(s.unsureRate),
    )
  )
    throw new Error("Incomplete or invalid scorer report");
  const different = (a: number, b: number) =>
    keys.filter((k) => maps[a]!.get(k) !== maps[b]!.get(k)).length;
  const changed = keys.filter(
    (k) => new Set(maps.map((m) => m.get(k))).size > 1,
  );
  const logs = paths.map((p, run) =>
    provenance[run]!.datasets.flatMap((data, i) => {
      const log = join(p, String(i), "call-log.jsonl");
      if (existsSync(log)) return jsonLines<Record<string, unknown>>(log);
      // A hard-rule-only dataset never initializes a provider log in older drivers.
      if (
        readDataset(data).some((input) =>
          routeHardRules(input).some((row) => row.kind === "semantic"),
        )
      )
        throw new Error("Missing call log for model-bearing dataset");
      return [];
    }),
  );
  return {
    source: provenance[0],
    comparisonScope: officialOnly
      ? "official dataset at index 0; auxiliary datasets may differ"
      : "identical complete dataset profiles",
    runs: paths,
    scores,
    pairwiseChanges: {
      "1vs2": different(0, 1),
      "1vs3": different(0, 2),
      "2vs3": different(1, 2),
    },
    distinctChangedPairs: changed.length,
    changedPairs: changed.map((k) => JSON.parse(k) as string[]),
    recall: {
      min: Math.min(...scores.map((s) => s.recall)),
      max: Math.max(...scores.map((s) => s.recall)),
    },
    unsure: {
      min: Math.min(...scores.map((s) => s.unsureRate)),
      max: Math.max(...scores.map((s) => s.unsureRate)),
    },
    accounting: logs.map((entries) => {
      const calls = entries.filter((e) => e.dispatched === true);
      let input = 0,
        output = 0,
        reasoning = 0,
        unavailable = 0;
      for (const e of calls) {
        const u = e.usage as
          | {
              inputTokens?: number;
              outputTokens?: number;
              reasoningTokens?: number;
            }
          | undefined;
        if (u?.inputTokens === undefined || u.outputTokens === undefined) {
          unavailable++;
          continue;
        }
        input += u.inputTokens;
        output += u.outputTokens;
        reasoning += u.reasoningTokens ?? 0;
      }
      return {
        realCalls: calls.length,
        inputTokens: input,
        visibleOutputTokens: output,
        reasoningTokens: reasoning,
        usageUnavailable: unavailable,
        latencyMs: calls.reduce(
          (n, e) => n + (typeof e.latencyMs === "number" ? e.latencyMs : 0),
          0,
        ),
        freeTierEstimateUsd: calls.every((e) => e.pricing === "verified_free")
          ? 0
          : null,
        developerRateEstimateUsd: calls.every(
          (e) =>
            e.provider === "groq" &&
            (e.modelActual ?? e.model) === "openai/gpt-oss-120b",
        )
          ? (input * 0.33 + (output + reasoning) * 0.71) / 1_000_000
          : null,
        referencePricing: {
          asOf: "2026-12-02",
          source: "https://console.groq.com/docs/model/openai/gpt-oss-120b",
          inputUsdPerMillion: 0.33,
          outputUsdPerMillion: 0.71,
        },
        usageEstimateIsPartial: unavailable > 0,
        actualBilling: "unavailable",
      };
    }),
  };
}
function jsonLines<T>(file: string): T[] {
  return readFileSync(file, "utf8")
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}
if (import.meta.main) {
  const [output, ...args] = process.argv.slice(2);
  const paths = args.filter((arg) => arg !== "--official-only");
  if (!output)
    throw new Error("Usage: pa4-compare-runs.ts output.json run1 run2 run3");
  writeFileSync(
    output,
    JSON.stringify(
      compareRuns(paths, args.includes("--official-only")),
      null,
      2,
    ) + "\n",
    {
      flag: "wx",
      mode: 0o600,
    },
  );
}
