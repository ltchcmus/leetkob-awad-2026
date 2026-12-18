import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeProvider } from "../src/ai/providers/fake.ts";
import { ModelRouter } from "../src/ai/router.ts";

async function evaluate(
  constraint: string,
  source: string,
  citedLines: number | number[],
  requireManualAllocation = false,
  verdict: "pass" | "violation" = "violation",
) {
  const lines = source.split("\n");
  const evidence = [citedLines].flat().map((line) => ({
    line,
    text: lines[line - 1],
  }));
  const provider = new FakeProvider(
    "fixture",
    { requestsPerMinute: 10, tokensPerMinute: 50_000, concurrency: 1 },
    [
      {
        kind: "success",
        text: JSON.stringify([
          { constraintId: "memory", verdict, evidence },
          ...(requireManualAllocation
            ? [{ constraintId: "allocation", verdict: "violation", evidence }]
            : []),
        ]),
      },
    ],
  );
  const router = new ModelRouter([provider], {
    off: false,
    timeoutMs: 1000,
    maxAttempts: 1,
    maxOutputTokens: 512,
    maxLabCalls: 2,
    maxLabTokens: 50_000,
  });
  return router.evaluate({
    labId: "example",
    statement: "Summarize the input.",
    source,
    constraints: [
      { id: "memory", text: constraint },
      ...(requireManualAllocation
        ? [{ id: "allocation", text: "Allocate your own buffer with new[]." }]
        : []),
    ],
  });
}

const cleanup = "Release all allocated memory. Destructors count as cleanup.";
const emptyIsCompliant =
  "Release every block you allocate. Programs that allocate nothing satisfy this rule.";

test("citing the definition of a standard owning alias adds no evidence of a leak", async () => {
  const source = [
    "#include <deque>",
    "typedef std::deque<unsigned> History;",
    "void log() {",
    "  History events;",
    "  unsigned count;",
    "  while (read(count)) events.push_back(count);",
    "}",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [2, 4, 5, 6]))[0]?.reason,
    "invalid_evidence",
  );
  const raw = source.replace(
    "events.push_back(count);",
    "events.push_back(count);\n  (void)new int(12);",
  );
  assert.equal(
    (await evaluate(cleanup, raw, [2, 4, 5, 6, 7]))[0]?.verdict,
    "violation",
  );
});

const growsWhenFull =
  "When storing the readings, grow the buffer when it is full.";
const doublingWithoutRelease = [
  "int* samples;",
  "int count = 0, limit = 4;",
  "void add(int value) {",
  "  if (count == limit) {",
  "    auto* bigger = new int[limit * 3];",
  "    for (int k = 0; k < count; ++k) bigger[k] = samples[k];",
  "    samples = bigger;",
  "    limit *= 3;",
  "  }",
  "  samples[count++] = value;",
  "}",
].join("\n");
const growthLines = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

test("lost ownership is decisive for cleanup but the same evidence shows functional capacity growth", async () => {
  assert.equal(
    (await evaluate(growsWhenFull, doublingWithoutRelease, growthLines))[0]
      ?.reason,
    "invalid_evidence",
  );
  assert.equal(
    (await evaluate(cleanup, doublingWithoutRelease, [5, 7]))[0]?.verdict,
    "violation",
  );
});

for (const [name, changed] of [
  [
    "wrong trigger",
    doublingWithoutRelease.replace("count == limit", "count > limit"),
  ],
  ["short copy", doublingWithoutRelease.replace("k < count", "k < count - 1")],
  [
    "capacity mismatch",
    doublingWithoutRelease.replace("limit *= 3", "limit *= 2"),
  ],
] as const) {
  test("retains a true capacity violation for " + name, async () => {
    assert.equal(
      (await evaluate(growsWhenFull, changed, growthLines))[0]?.verdict,
      "violation",
    );
  });
}

test("ordinary fixed-array writes support an allocation finding but cannot substantiate a cleanup violation", async () => {
  const source = [
    "#include <iostream>",
    "static int samples[24];",
    "void measure() {",
    "  int count = 0, reading;",
    "  while (std::cin >> reading) samples[count++] = reading;",
    "  std::cout << samples[0];",
    "}",
  ].join("\n");
  const [memory, allocation] = await evaluate(
    emptyIsCompliant,
    source,
    [2, 4, 5, 6],
    true,
  );
  assert.equal(memory?.verdict, "unsure");
  assert.equal(memory?.reason, "invalid_evidence");
  assert.deepEqual(memory?.evidence, []);
  assert.equal(allocation?.verdict, "violation");
  assert.equal(allocation?.evidence.length, 4);
});

for (const declaration of [
  "long readings[32];",
  "  unsigned short readings[8]{};",
  "  static double readings[8][4]{};",
]) {
  test(
    "a primitive array declaration alone is insufficient cleanup evidence: " +
      declaration.trim(),
    async () => {
      const source = declaration.startsWith(" ")
        ? `void log() {\n${declaration}\n}`
        : declaration;
      const [result] = await evaluate(
        cleanup,
        source,
        declaration.startsWith(" ") ? 2 : 1,
      );
      assert.equal(result?.verdict, "unsure");
      assert.equal(result?.reason, "invalid_evidence");
    },
  );
}

test("a fixed array does not mask an allocation or ownership loss in the same evidence bundle", async () => {
  const source = [
    "int scratch[7];",
    "void log() {",
    "  int* slot = new int(1);",
    "  scratch[0] = *slot; slot = nullptr;",
    "}",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [1, 3, 4]))[0]?.verdict,
    "violation",
  );
});

test("text in raw literals cannot declare the object used in an alleged cleanup failure", async () => {
  const source = [
    'const char* text = R"(',
    "int readings[8];",
    ')";',
    "void collect() {",
    "  readings[0] = 7;",
    "}",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [2, 5]))[0]?.verdict,
    "violation",
  );
});

for (const [name, source, citedLines] of [
  [
    "a non-owning pointer array",
    "int* slots[4];\nvoid overwrite() { slots[0] = nullptr; }",
    [1, 2],
  ],
  [
    "an owning smart pointer releasing its block",
    "void flush() {\n  auto handle = std::make_unique<int[]>(2);\n  handle.release();\n}",
    [2, 3],
  ],
  [
    "a branch that exits before cleanup",
    "void process(bool skip) {\n  auto* samples = new int[4];\n  if (skip) return;\n  delete[] samples;\n}",
    [2, 3],
  ],
  [
    "a failed realloc that overwrites the only pointer",
    "void grow() {\n  auto* readings = std::malloc(8);\n  readings = std::realloc(readings, 64);\n  if (!readings) return;\n  std::free(readings);\n}",
    [2, 3, 4],
  ],
  [
    "an allocation paired with the wrong deallocator",
    "void process() {\n  auto* samples = new int[4];\n  delete samples;\n}",
    [2, 3],
  ],
] as const) {
  test("keeps potentially decisive cleanup evidence for " + name, async () => {
    const [result] = await evaluate(cleanup, source, [...citedLines]);
    assert.equal(result?.verdict, "violation");
    assert.equal(result?.evidence.length, citedLines.length);
  });
}

for (const [name, source] of [
  [
    "scoped standard ownership",
    "void record() { std::vector<int> log{1, 2}; }",
  ],
  [
    "smart-pointer ownership",
    "void record() { auto log = std::make_unique<int[]>(7); }",
  ],
  [
    "a releasing destructor",
    "struct Sample { int* readings = new int[8]; ~Sample() { delete[] readings; } };",
  ],
  [
    "matching scalar and array deallocation",
    "void close() { auto* scalar = new int(1); auto* array = new int[4]; delete scalar; delete[] array; }",
  ],
  [
    "malloc and realloc with failure preserving ownership",
    "void resize() { auto* storage = std::malloc(8); if (!storage) return; if (auto* next = std::realloc(storage, 16)) storage = next; std::free(storage); }",
  ],
  [
    "ownership transferred to a different function",
    "int* create() { return new int[2]; }\nvoid close() { auto* owner = create(); auto* observer = owner; observer[0] = 5; delete[] owner; }",
  ],
] as const) {
  test("preserves a cleanup pass for " + name, async () => {
    const [result] = await evaluate(cleanup, source, 1, false, "pass");
    assert.equal(result?.verdict, "pass");
    assert.equal(result?.source, "model");
  });
}

test("a scalar input declaration adds no ownership evidence to a standard owner citation", async () => {
  const source = [
    "#include <string>",
    "using Trail = std::basic_string<unsigned short>;",
    "void record() {",
    "  Trail samples;",
    "  unsigned short reading;",
    "  while (read_next(reading)) samples += reading;",
    "}",
  ].join("\n");
  const [result] = await evaluate(cleanup, source, [4, 5, 6]);
  assert.equal(result?.reason, "invalid_evidence");
  const [manualResult] = await evaluate(
    "Use only an array allocated with new[].",
    source,
    [4, 5, 6],
  );
  assert.equal(manualResult?.verdict, "violation");
});

test("a custom buffer with release in its destructor needs evidence beyond its use", async () => {
  const source = [
    "struct SampleStore {",
    "  int* values = new int[8];",
    "  ~SampleStore() { delete[] values; }",
    "  void push_back(int value) { values[0] = value; }",
    "};",
    "void take_sample(int value) {",
    "  SampleStore readings;",
    "  readings.push_back(value);",
    "}",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [7, 8]))[0]?.reason,
    "invalid_evidence",
  );
});

test("a destructor that discards ownership remains admissible evidence", async () => {
  const source = [
    "struct Stash {",
    "  int* values = new int[16];",
    "  ~Stash() { values = nullptr; }",
    "};",
    "void store() { Stash samples; }",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [2, 3]))[0]?.verdict,
    "violation",
  );
});

test("ownership analysis does not mistake a class declaration inside a raw string for a type", async () => {
  const source = [
    'const char* message = R"cpp(',
    "struct RemoteStore {",
    "};",
    ')cpp";',
    "void collect() {",
    "  RemoteStore readings;",
    "  readings.push_back(8);",
    "}",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [6, 7]))[0]?.verdict,
    "violation",
  );
});

test("allocating replacement storage and overwriting the old pointer remains admissible", async () => {
  const source = [
    "void extend(int*& head, int count) {",
    "  auto* next = new int[count + 1];",
    "  for (int i = 0; i < count; ++i) next[i] = head[i];",
    "  head = next;",
    "}",
    "void collect() {",
    "  auto* items = new int[2];",
    "  extend(items, 2);",
    "  delete[] items;",
    "}",
  ].join("\n");
  assert.equal(
    (await evaluate(cleanup, source, [2, 4]))[0]?.verdict,
    "violation",
  );
});

test("manual release and ownership transfer are not inferred from an unrelated lexical pattern", async () => {
  const clean = [
    "void complete() {",
    "  int* values = new int[4];",
    "  delete[] values;",
    "}",
  ].join("\n");
  const source = clean.replace("delete[] values;", "return;");
  assert.equal(
    (await evaluate(cleanup, source, [2, 3]))[0]?.verdict,
    "violation",
  );
  const pass = {
    kind: "success",
    text: '[{"constraintId":"memory","verdict":"pass","evidence":[]}]',
  } as const;
  const provider = new FakeProvider(
    "fixture",
    { requestsPerMinute: 10, tokensPerMinute: 8000, concurrency: 1 },
    [pass, pass],
  );
  const router = new ModelRouter([provider], {
    off: false,
    maxAttempts: 1,
    maxOutputTokens: 512,
    maxLabCalls: 1,
    maxLabTokens: 10000,
    timeoutMs: 1000,
  });
  for (const safeSource of [
    clean,
    "int* create() { return new int[2]; }\nvoid consume() { int* p = create(); delete[] p; }",
  ]) {
    const [verdict] = await router.evaluate({
      labId: safeSource === clean ? "manual" : "transfer",
      source: safeSource,
      statement: "Process the data.",
      constraints: [{ id: "memory", text: cleanup }],
    });
    assert.equal(verdict?.verdict, "pass");
  }
});

test("an alias declaration and ordinary owning string mutation are insufficient leak evidence", async () => {
  const source = [
    "#include <string>",
    "using Text = std::basic_string<char>;",
    "void collect() {",
    "  Text readings;",
    "  while (next()) readings += 'x';",
    "}",
  ].join("\n");
  const [result] = await evaluate(cleanup, source, [4, 5]);
  assert.equal(result?.verdict, "unsure");
  assert.equal(result?.reason, "invalid_evidence");
  assert.deepEqual(result?.evidence, []);
});

test("a typedef to a standard owning container keeps automatic lifetime", async () => {
  const source = [
    "#include <vector>",
    "typedef std::vector<double> Measurements;",
    "void collect() {",
    "  Measurements readings;",
    "  readings.push_back(0.5);",
    "}",
  ].join("\n");
  const [result] = await evaluate(cleanup, source, [4, 5]);
  assert.equal(result?.verdict, "unsure");
});

test("a standard-container alias does not hide an explicit allocation elsewhere", async () => {
  const source = [
    "#include <string>",
    "using Text = std::basic_string<char>;",
    "void collect() {",
    "  Text readings;",
    "  readings += 'x';",
    "  int* forgotten = new int(1);",
    "}",
  ].join("\n");
  const [result] = await evaluate(cleanup, source, [4, 5, 6]);
  assert.equal(result?.verdict, "violation");
  assert.equal(result?.evidence.at(-1)?.line, 6);
});

test("a custom alias is insufficient to infer automatic ownership", async () => {
  const source = [
    "using Text = custom::Buffer<char>;",
    "void collect() {",
    "  Text readings;",
    "  readings += 'x';",
    "}",
  ].join("\n");
  const [result] = await evaluate(cleanup, source, [3, 4]);
  assert.equal(result?.verdict, "violation");
});

test("a local owning value-container declaration alone cannot substantiate a memory leak", async () => {
  const source =
    "#include <deque>\nvoid collect() {\n  std::deque<int> measurements;\n  measurements.push_back(3);\n}\n";
  const [result] = await evaluate(cleanup, source, 3);
  assert.deepEqual(result, {
    constraintId: "memory",
    verdict: "unsure",
    source: "guardrail",
    reason: "invalid_evidence",
    evidence: [],
  });
});

test("printing values from a local container does not establish a leak", async () => {
  const source = [
    "#include <vector>",
    "void display() {",
    "  std::vector<unsigned> values;",
    "  values.push_back(11);",
    "  for (int j = (int)values.size() - 1; j >= 0; --j) std::cout << values[j] << ',';",
    "}",
  ].join("\n");
  const [cleanupResult] = await evaluate(cleanup, source, [3, 5]);
  assert.equal(cleanupResult?.reason, "invalid_evidence");
  const [manualResult] = await evaluate(
    "Allocate the array explicitly using new[].",
    source,
    [3, 5],
  );
  assert.equal(manualResult?.verdict, "violation");
});

test("a real raw allocation remains admissible leak evidence beside an owning container", async () => {
  const source =
    "#include <list>\nvoid collect() {\n  std::list<int> measurements;\n  int* forgotten = new int(3);\n}\n";
  const [result] = await evaluate(cleanup, source, 4);
  assert.equal(result?.verdict, "violation");
  assert.equal(result?.evidence[0]?.line, 4);
});

test("a value container is still relevant evidence for a separate manual allocation requirement", async () => {
  const source =
    "#include <vector>\nvoid collect() {\n  std::vector<int> measurements;\n  measurements.push_back(3);\n}\n";
  const [result] = await evaluate(
    "Store values in a block you allocate yourself with new[].",
    source,
    3,
  );
  assert.equal(result?.verdict, "violation");
});

for (const [name, declaration] of [
  ["owning string", "std::string text;"],
  ["null unique ownership", "std::unique_ptr<int> value;"],
  ["shared ownership", "std::shared_ptr<int> value{};"],
  ["sized value buffer", "std::vector<int> values(10);"],
  ["initialized string", 'std::string text("hello");'],
] as const) {
  test(
    "cleanup evidence must show ownership loss rather than " + name,
    async () => {
      const source =
        "#include <memory>\n#include <vector>\n#include <string>\nvoid f(){\n  " +
        declaration +
        "\n}\n";
      const [result] = await evaluate(cleanup, source, 5);
      assert.equal(result?.verdict, "unsure");
      assert.deepEqual(result?.evidence, []);
    },
  );
}
