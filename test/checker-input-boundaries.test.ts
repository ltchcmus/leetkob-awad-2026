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
