import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { readDataset } from "../src/checker/cli.ts";

const hard = {
  id: "C1",
  text: "Do not call `std::sort`.",
  deductionTenths: 15,
};
type Prediction = {
  solution: string;
  constraint: string;
  verdict: string;
  evidence: { line: number; text: string }[];
};

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "leetkob checker inputs "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = join(root, "dataset");
  const solutions = join(data, "solutions");
  mkdirSync(solutions, { recursive: true });
  const meta = join(data, "constraints.json");
  const statement = join(data, "statement.md");
  const source = join(solutions, "candidate.cpp");
  const out = join(root, "predictions.jsonl");
  writeFileSync(meta, JSON.stringify([hard]));
  writeFileSync(statement, "Sort the values.\n");
  writeFileSync(source, "void f() {}\n");
  const run = (args = ["--data", data, "--predictions", out]) =>
    spawnSync(process.execPath, ["src/checker/cli.ts", ...args], {
      env: { ...process.env, MODEL_OFF: "1" },
      encoding: "utf8",
      timeout: 5000,
    });
  const rows = () =>
    readFileSync(out, "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as Prediction);
  return { root, data, solutions, meta, statement, source, out, run, rows };
}

test("CLI rejects an explicitly empty constraint set", (t) => {
  const f = fixture(t);
  writeFileSync(f.meta, "[]");
  assert.equal(f.run().status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI rejects a malformed UTF-8 submission instead of changing its evidence bytes", (t) => {
  const f = fixture(t);
  writeFileSync(f.source, Buffer.from([0xc3, 0x28]));
  assert.equal(f.run().status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI rejects a malformed UTF-8 statement before checking", (t) => {
  const f = fixture(t);
  writeFileSync(f.statement, Buffer.from([0xff, 0xfe]));
  assert.equal(f.run().status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI does not walk a solutions directory redirected outside the selected dataset", (t) => {
  const f = fixture(t);
  const outside = join(f.root, "other inputs");
  mkdirSync(outside);
  writeFileSync(join(outside, "separate.cpp"), "void other() {}\n");
  rmSync(f.source);
  rmSync(f.solutions, { recursive: true, force: true });
  symlinkSync(
    outside,
    f.solutions,
    process.platform === "win32" ? "junction" : "dir",
  );
  assert.equal(f.run().status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI rejects numeric IDs and blank rule text as malformed constraints", (t) => {
  const f = fixture(t);
  for (const invalid of [
    { ...hard, id: 17 },
    { ...hard, text: "   " },
    { ...hard, id: "" },
  ]) {
    writeFileSync(f.meta, JSON.stringify([invalid]));
    assert.equal(f.run().status, 2, JSON.stringify(invalid));
    assert.equal(existsSync(f.out), false);
  }
});

test("CLI bounds a source file at the sandbox's one MiB ceiling", (t) => {
  const f = fixture(t);
  writeFileSync(f.source, Buffer.alloc(1024 * 1024 + 1, 32));
  assert.equal(f.run().status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI accepts relative paths containing spaces", (t) => {
  const f = fixture(t);
  assert.equal(
    f.run([
      "--predictions",
      relative(process.cwd(), f.out),
      "--data",
      relative(process.cwd(), f.data),
    ]).status,
    0,
  );
  assert.deepEqual(
    f.rows().map((row) => row.solution),
    ["candidate"],
  );
});

test("CLI rejects duplicate and unknown flags with no created output", (t) => {
  const f = fixture(t);
  assert.equal(f.run(["--data", f.data, "--data", f.data]).status, 2);
  assert.equal(f.run(["--data", f.data, "--output", f.out]).status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI rejects a missing output parent and never creates it", (t) => {
  const f = fixture(t);
  const missing = join(f.root, "missing-parent");
  assert.equal(
    f.run(["--data", f.data, "--predictions", join(missing, "new.jsonl")])
      .status,
    2,
  );
  assert.equal(existsSync(missing), false);
});

test("CLI does not depend on labels and ignores files outside the source extension", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.data, "labels.jsonl"),
    "intentionally invalid scoring data",
  );
  writeFileSync(join(f.solutions, "notes.txt"), "std::sort(a,b);");
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.rows(), [
    { solution: "candidate", constraint: "C1", verdict: "pass", evidence: [] },
  ]);
});

test("CLI writes exact Unicode evidence at the final source line without CRLF delimiters", (t) => {
  const f = fixture(t);
  const line = "  std::sort(a, b); // tiếng Việt";
  writeFileSync(f.source, "// header\r\n" + line);
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.rows()[0]?.evidence, [{ line: 2, text: line }]);
  assert.ok(readFileSync(f.out, "utf8").endsWith("\n"));
});

test("CLI atomically replaces a stale predictions file and keeps it when inputs fail", (t) => {
  const f = fixture(t);
  writeFileSync(f.out, "old and unrelated\n");
  assert.equal(f.run().status, 0);
  const good = readFileSync(f.out);
  assert.equal(f.rows().length, 1);
  writeFileSync(f.meta, "bad json");
  assert.equal(f.run().status, 2);
  assert.deepEqual(readFileSync(f.out), good);
});

test("CLI cleans staged output after rename fails against an existing directory", (t) => {
  const f = fixture(t);
  mkdirSync(f.out);
  assert.equal(f.run().status, 2);
  assert.deepEqual(readdirSync(f.root).sort(), [
    "dataset",
    "predictions.jsonl",
  ]);
  assert.deepEqual(readdirSync(f.out), []);
});

test("CLI orders nested solution IDs and emits unique pairs across constraints", (t) => {
  const f = fixture(t);
  mkdirSync(join(f.solutions, "nested"));
  writeFileSync(join(f.solutions, "nested", "first.cpp"), "void f() {}\n");
  writeFileSync(
    f.meta,
    JSON.stringify([
      hard,
      { id: "C2", text: "Use a stable algorithm.", deductionTenths: 20 },
    ]),
  );
  assert.equal(f.run().status, 0);
  assert.deepEqual(
    f.rows().map((row) => [row.solution, row.constraint, row.verdict]),
    [
      ["candidate", "C1", "pass"],
      ["candidate", "C2", "unsure"],
      ["nested/first", "C1", "pass"],
      ["nested/first", "C2", "unsure"],
    ],
  );
});

test("the published layout converts deductions from points to integer tenths", () => {
  const data = readDataset("datasets/official-dev");
  const first = data.find((input) => input.solution === "sort-merge/s01");
  assert.ok(first);
  const source = JSON.parse(
    readFileSync(
      "datasets/official-dev/problems/sort-merge/constraints.json",
      "utf8",
    ),
  ) as { deduction: number }[];
  assert.deepEqual(
    first.constraints.map((c) => c.deductionTenths),
    source.map((c) => c.deduction * 10),
  );
  assert.ok(new Set(data.map((input) => input.labId)).size > 1);
});

const diagnosticCanary = "private-demo";

test("CLI gives a safe malformed-JSON diagnostic without echoing the input", (t) => {
  const f = fixture(t);
  writeFileSync(f.meta, diagnosticCanary);
  const result = f.run();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Cannot read valid JSON constraints/);
  assert.ok(!result.stderr.includes(diagnosticCanary));
  assert.equal(existsSync(f.out), false);
});

test("CLI gives a safe duplicate-ID diagnostic without echoing the ID", (t) => {
  const f = fixture(t);
  const constraint = { ...hard, id: diagnosticCanary };
  writeFileSync(f.meta, JSON.stringify([constraint, constraint]));
  const result = f.run();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Duplicate constraint id/);
  assert.ok(!result.stderr.includes(diagnosticCanary));
  assert.equal(existsSync(f.out), false);
});

test("CLI does not include an unknown argument in error output", (t) => {
  const f = fixture(t);
  const result = f.run(["--data", f.data, diagnosticCanary, f.out]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown argument/);
  assert.ok(!result.stderr.includes(diagnosticCanary));
});

for (const { name, argumentsFor } of [
  {
    name: "omitted dataset option",
    argumentsFor: (f: ReturnType<typeof fixture>) => ["--predictions", f.out],
  },
  {
    name: "omitted predictions option",
    argumentsFor: (f: ReturnType<typeof fixture>) => ["--data", f.data],
  },
  {
    name: "an option with no value",
    argumentsFor: (f: ReturnType<typeof fixture>) => [
      "--data",
      f.data,
      "--predictions",
    ],
  },
  {
    name: "a nonexistent dataset",
    argumentsFor: (f: ReturnType<typeof fixture>) => [
      "--data",
      join(f.root, "does not exist"),
      "--predictions",
      f.out,
    ],
  },
]) {
  test(`CLI rejects ${name} without producing any predictions`, (t) => {
    const f = fixture(t);
    const result = f.run(argumentsFor(f));
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(existsSync(f.out), false);
  });
}

for (const { name, prepare } of [
  {
    name: "a missing statement",
    prepare: (f: ReturnType<typeof fixture>) => rmSync(f.statement),
  },
  {
    name: "a missing constraints file",
    prepare: (f: ReturnType<typeof fixture>) => rmSync(f.meta),
  },
  {
    name: "a directory in place of the statement",
    prepare: (f: ReturnType<typeof fixture>) => {
      rmSync(f.statement);
      mkdirSync(f.statement);
    },
  },
  {
    name: "a solutions folder containing no C++ sources",
    prepare: (f: ReturnType<typeof fixture>) => rmSync(f.source),
  },
  {
    name: "a problem catalog with no problems",
    prepare: (f: ReturnType<typeof fixture>) =>
      mkdirSync(join(f.data, "problems")),
  },
  {
    name: "a non-array constraints document",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(f.meta, JSON.stringify(hard)),
  },
  {
    name: "a null constraint row",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(f.meta, JSON.stringify([hard, null])),
  },
  {
    name: "a constraint with no ID",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(f.meta, JSON.stringify([{ ...hard, id: undefined }])),
  },
  {
    name: "a constraint with no text",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(f.meta, JSON.stringify([{ ...hard, text: undefined }])),
  },
  {
    name: "a deduction supplied as a string",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(
        f.meta,
        JSON.stringify([{ ...hard, deductionTenths: "15" }]),
      ),
  },
  {
    name: "a deduction in fractional tenths",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(
        f.meta,
        JSON.stringify([{ ...hard, deductionTenths: 1.5 }]),
      ),
  },
  {
    name: "a deduction above the marking range",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(
        f.meta,
        JSON.stringify([{ ...hard, deductionTenths: 101 }]),
      ),
  },
  {
    name: "a negative deduction",
    prepare: (f: ReturnType<typeof fixture>) =>
      writeFileSync(f.meta, JSON.stringify([{ ...hard, deductionTenths: -1 }])),
  },
]) {
  test(`CLI rejects ${name} and preserves existing output`, (t) => {
    const f = fixture(t);
    const previous = "do not replace this output on error\n";
    writeFileSync(f.out, previous);
    prepare(f);
    const result = f.run();
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(readFileSync(f.out, "utf8"), previous);
  });
}

test("CLI preserves the local deduction range endpoints as integer tenths", (t) => {
  const f = fixture(t);
  writeFileSync(
    f.meta,
    JSON.stringify([
      { ...hard, deductionTenths: 0 },
      { ...hard, id: "C2", deductionTenths: 100 },
    ]),
  );
  assert.deepEqual(
    readDataset(f.data).flatMap((input) =>
      input.constraints.map((item) => item.deductionTenths),
    ),
    [0, 100],
  );
});

test("CLI writes evidence at line one when no statement header is present in source", (t) => {
  const f = fixture(t);
  const text = "  std::sort(a,b);";
  writeFileSync(f.source, text + "\n\nvoid other() {}\n");
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.rows()[0]?.evidence, [{ line: 1, text }]);
});

test("CLI permits output at a fresh unreserved name in the local dataset root", (t) => {
  const f = fixture(t);
  const output = join(f.data, "checker-output.jsonl");
  assert.equal(f.run(["--data", f.data, "--predictions", output]).status, 0);
  const row = JSON.parse(readFileSync(output, "utf8")) as Prediction;
  assert.deepEqual(row, {
    solution: "candidate",
    constraint: "C1",
    verdict: "pass",
    evidence: [],
  });
});

test("CLI keeps an input source intact when it is named as the output", (t) => {
  const f = fixture(t);
  const source = readFileSync(f.source);
  const result = f.run(["--data", f.data, "--predictions", f.source]);
  assert.equal(result.status, 2);
  assert.deepEqual(readFileSync(f.source), source);
});

const linkFolder = (target: string, path: string) =>
  symlinkSync(target, path, process.platform === "win32" ? "junction" : "dir");

test("CLI skips a linked child directory during source discovery", (t) => {
  const f = fixture(t);
  const physical = join(f.solutions, "physical");
  mkdirSync(physical);
  writeFileSync(join(physical, "one.cpp"), "void f() {}\n");
  linkFolder(physical, join(f.solutions, "alias"));
  assert.equal(f.run().status, 0);
  assert.deepEqual(
    f.rows().map((row) => row.solution),
    ["candidate", "physical/one"],
  );
});

test("CLI detects a protected output destination through a linked parent", (t) => {
  const f = fixture(t);
  const alias = join(f.root, "output-link");
  linkFolder(f.solutions, alias);
  const output = join(alias, "predictions.jsonl");
  assert.equal(f.run(["--data", f.data, "--predictions", output]).status, 2);
  assert.equal(existsSync(join(f.solutions, "predictions.jsonl")), false);
});

test("CLI reserves scoring filenames at the dataset root across case variants", (t) => {
  const f = fixture(t);
  const output = join(f.data, "LABELS.JSONL");
  assert.equal(f.run(["--data", f.data, "--predictions", output]).status, 2);
  assert.equal(existsSync(output), false);
});

test("CLI preserves the declared order of nonalphabetical constraint IDs", (t) => {
  const f = fixture(t);
  writeFileSync(
    f.meta,
    JSON.stringify([
      { ...hard, id: "Z9" },
      { ...hard, id: "A1" },
    ]),
  );
  assert.equal(f.run().status, 0);
  assert.deepEqual(
    f.rows().map((row) => row.constraint),
    ["Z9", "A1"],
  );
});

test("CLI rejects a JSON number that overflows to infinity", (t) => {
  const f = fixture(t);
  writeFileSync(f.meta, JSON.stringify([hard]).replace(":15}", ":1e309}"));
  assert.equal(f.run().status, 2);
  assert.equal(existsSync(f.out), false);
});

test("CLI accepts a source exactly at the one-MiB file limit", (t) => {
  const f = fixture(t);
  writeFileSync(f.source, Buffer.alloc(1024 * 1024, 32));
  assert.equal(f.run().status, 0);
  assert.deepEqual(
    f.rows().map((row) => row.verdict),
    ["pass"],
  );
});

test("CLI validates a malformed final solution before replacing the previous output", (t) => {
  const f = fixture(t);
  writeFileSync(f.out, "previous complete run\n");
  writeFileSync(join(f.solutions, "z-last.cpp"), Buffer.from([0xff]));
  assert.equal(f.run().status, 2);
  assert.equal(readFileSync(f.out, "utf8"), "previous complete run\n");
  assert.deepEqual(readdirSync(f.root).sort(), [
    "dataset",
    "predictions.jsonl",
  ]);
});

test("CLI creates identical complete prediction bytes across repeated large offline runs", (t) => {
  const f = fixture(t);
  for (let i = 0; i < 128; i++)
    writeFileSync(
      join(f.solutions, `submission-${String(i).padStart(3, "0")}.cpp`),
      i % 2 ? "void f() {}\n" : "void f() { std::sort(a,b); }\n",
    );
  assert.equal(f.run().status, 0);
  const first = readFileSync(f.out);
  const rows = f.rows();
  assert.equal(new Set(rows.map((row) => row.solution)).size, 129);
  assert.equal(rows.filter((row) => row.verdict === "violation").length, 64);
  assert.equal(f.run().status, 0);
  assert.deepEqual(readFileSync(f.out), first);
});

test("the original scorer accepts CLI predictions and source evidence for an independent labelled fixture", (t) => {
  const f = fixture(t);
  const text = "void f() { std::sort(a,b); }";
  const problem = join(f.data, "problems", "ordering");
  mkdirSync(problem, { recursive: true });
  writeFileSync(join(problem, "statement.md"), "Order the readings.\n");
  writeFileSync(
    join(problem, "constraints.json"),
    JSON.stringify([{ id: hard.id, text: hard.text, deduction: 1.5 }]),
  );
  mkdirSync(join(f.solutions, "ordering"));
  writeFileSync(join(f.solutions, "ordering", "s01.cpp"), text + "\n");
  writeFileSync(
    join(f.data, "labels.jsonl"),
    JSON.stringify({
      solution: "ordering/s01",
      constraint: "C1",
      label: "violation",
      evidence: [1],
      tags: ["style"],
    }) + "\n",
  );
  assert.equal(f.run().status, 0);
  const score = join(f.root, "score.json");
  const scorer = spawnSync(
    process.execPath,
    [
      "datasets/official-dev/eval.mjs",
      "--data",
      f.data,
      "--predictions",
      f.out,
      "--json",
      score,
    ],
    { encoding: "utf8", timeout: 5000 },
  );
  assert.equal(scorer.status, 0, scorer.stderr);
  const result = JSON.parse(readFileSync(score, "utf8")) as {
    caught: number;
    wrongful: number;
    unsure: number;
  };
  assert.deepEqual([result.caught, result.wrongful, result.unsure], [1, 0, 0]);
});
