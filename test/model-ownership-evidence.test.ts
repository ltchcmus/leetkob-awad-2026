import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeProvider } from "../src/ai/providers/fake.ts";
import { ModelRouter } from "../src/ai/router.ts";

async function evaluate(constraint: string, source: string, citedLine: number) {
  const evidence = [
    { line: citedLine, text: source.split("\n")[citedLine - 1] },
  ];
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
