import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeProvider } from "../src/ai/providers/fake.ts";
import { ModelRouter } from "../src/ai/router.ts";

async function evaluate(
  constraint: string,
  source: string,
  citedLines: number | number[],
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
          { constraintId: "memory", verdict: "violation", evidence },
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
    constraints: [{ id: "memory", text: constraint }],
  });
}

const cleanup = "Release all allocated memory. Destructors count as cleanup.";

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
