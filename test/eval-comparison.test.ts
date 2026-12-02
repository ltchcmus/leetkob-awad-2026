import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { compareRuns } from "../scripts/pa4-compare-runs.ts";
function fixture(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), "eval-compare-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const paths = [1, 2, 3].map((i) => join(base, "run" + i));
  const provenance = {
    sha: "a",
    sourceTree: "tree",
    datasets: ["official"],
    config: { GROQ_MODEL: "openai/gpt-oss-120b" },
    inputDigests: { official: "hash" },
  };
  const rows = [
    { solution: "s", constraint: "a", verdict: "pass" },
    { solution: "s", constraint: "b", verdict: "violation" },
  ];
  for (const path of paths) {
    mkdirSync(join(path, "0"), { recursive: true });
    writeFileSync(join(path, "provenance.json"), JSON.stringify(provenance));
    writeFileSync(
      join(path, "0", "score.json"),
      JSON.stringify({
        pairs: 2,
        recall: 1,
        unsureRate: 0,
        wrongful: 0,
        missing: 0,
      }),
    );
    writeFileSync(
      join(path, "0", "predictions.jsonl"),
      rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
    );
    writeFileSync(
      join(path, "0", "call-log.jsonl"),
      JSON.stringify({
        dispatched: true,
        provider: "groq",
        model: "openai/gpt-oss-120b",
        pricing: "verified_free",
        usage: { inputTokens: 100, outputTokens: 20, reasoningTokens: 5 },
        latencyMs: 10,
      }) + "\n",
    );
  }
  return {
    paths,
    provenance,
    rows,
    write: (name: string, value: unknown) =>
      writeFileSync(join(paths[2]!, name), JSON.stringify(value)),
  };
}
test("three independent runs report pair changes and exclusive reasoning usage", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.paths[2]!, "0", "predictions.jsonl"),
    [...f.rows.slice(0, 1), { ...f.rows[1], verdict: "unsure" }]
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
  const summary = compareRuns(f.paths);
  assert.deepEqual(summary.pairwiseChanges, {
    "1vs2": 0,
    "1vs3": 1,
    "2vs3": 1,
  });
  assert.equal(summary.distinctChangedPairs, 1);
  assert.equal(
    summary.accounting[0]?.developerRateEstimateUsd,
    (100 * 0.33 + 25 * 0.71) / 1_000_000,
  );
});

test("a proven hard-rule-only auxiliary dataset can have no provider log", (t) => {
  const f = fixture(t);
  for (const path of f.paths)
    writeFileSync(
      join(path, "provenance.json"),
      JSON.stringify({
        ...f.provenance,
        datasets: ["official", "test/eval-cases/pa4-baseline"],
        inputDigests: {
          official: "hash",
          "test/eval-cases/pa4-baseline": "hard-hash",
        },
      }),
    );
  assert.equal(compareRuns(f.paths).accounting[0]?.realCalls, 1);
});

test("a missing provider log cannot hide model-bearing dataset usage", (t) => {
  const f = fixture(t);
  for (const path of f.paths)
    writeFileSync(
      join(path, "provenance.json"),
      JSON.stringify({
        ...f.provenance,
        datasets: ["datasets/official-dev"],
        inputDigests: { "datasets/official-dev": "hash" },
      }),
    );
  rmSync(join(f.paths[2]!, "0", "call-log.jsonl"));
  assert.throws(() => compareRuns(f.paths), /Missing call log/);
});
test("reusing a run directory cannot count as an independent repeat", (t) => {
  const f = fixture(t);
  assert.throws(() => compareRuns([f.paths[0]!, f.paths[0]!, f.paths[1]!]));
});
test("mixed checker commits cannot become a repeatability report", (t) => {
  const f = fixture(t);
  f.write("provenance.json", { ...f.provenance, sha: "other" });
  assert.throws(() => compareRuns(f.paths), /provenance differs/);
});
test("a changed model profile invalidates repeated comparison", (t) => {
  const f = fixture(t);
  f.write("provenance.json", {
    ...f.provenance,
    config: { GROQ_MODEL: "different" },
  });
  assert.throws(() => compareRuns(f.paths), /provenance differs/);
});
test("duplicate prediction pairs are rejected", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.paths[2]!, "0", "predictions.jsonl"),
    [f.rows[0], f.rows[0]].map((x) => JSON.stringify(x)).join("\n"),
  );
  assert.throws(() => compareRuns(f.paths), /Duplicate/);
});
test("missing pairs cannot be hidden by equal file line counts", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.paths[2]!, "0", "predictions.jsonl"),
    [f.rows[0], { ...f.rows[1], constraint: "different" }]
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
  assert.throws(() => compareRuns(f.paths), /populations differ/);
});
test("the original scorer must report the complete pair population", (t) => {
  const f = fixture(t);
  f.write("0/score.json", {
    pairs: 2,
    recall: 1,
    unsureRate: 0,
    wrongful: 0,
    missing: 1,
  });
  assert.throws(() => compareRuns(f.paths), /Incomplete/);
});

test("official-only repeats can reuse the official portion of a complete CI run", (t) => {
  const f = fixture(t);
  mkdirSync(join(f.paths[0]!, "1"));
  writeFileSync(join(f.paths[0]!, "1", "call-log.jsonl"), "");
  writeFileSync(
    join(f.paths[0]!, "provenance.json"),
    JSON.stringify({
      ...f.provenance,
      datasets: ["official", "own"],
      inputDigests: { official: "hash", own: "own-hash" },
    }),
  );
  assert.throws(() => compareRuns(f.paths), /provenance differs/);
  assert.equal(compareRuns(f.paths, true).distinctChangedPairs, 0);
  f.write("provenance.json", {
    ...f.provenance,
    inputDigests: { official: "changed" },
  });
  assert.throws(() => compareRuns(f.paths, true), /provenance differs/);
});
