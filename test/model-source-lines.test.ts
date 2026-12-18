import assert from "node:assert/strict";
import { test } from "node:test";
import { makePrompt } from "../src/ai/prompt.ts";
import { validateModel } from "../src/ai/schema.ts";

test("an invalid citation does not discard an independently verified constraint", () => {
  const lines = ["int count = 0;", "++count;"];
  const reply = [
    {
      constraintId: "valid",
      verdict: "violation",
      evidence: [{ line: 2, text: "++count;" }],
    },
    {
      constraintId: "bad",
      verdict: "violation",
      evidence: [{ line: 1, text: "invented" }],
    },
  ];
  const actual = validateModel(
    JSON.stringify(reply),
    ["valid", "bad"],
    lines,
    lines,
  );
  assert.deepEqual(actual, {
    results: [
      {
        constraintId: "valid",
        verdict: "violation",
        source: "model",
        evidence: [{ line: 2, text: "++count;" }],
      },
      {
        constraintId: "bad",
        verdict: "unsure",
        source: "guardrail",
        reason: "invalid_evidence",
        evidence: [],
      },
    ],
  });
  assert.deepEqual(
    validateModel(
      JSON.stringify([reply[0], reply[0]]),
      ["valid", "bad"],
      lines,
      lines,
    ),
    { reason: "invalid_schema" },
  );
});

test("a long source keeps full line evidence inside the verified minute token envelope", () => {
  const lines = Array.from(
    { length: 58 },
    (_, index) => `  values[${index}] = pivot + ${index};`,
  );
  const prepared = makePrompt(
    {
      labId: "synthetic",
      source: lines.join("\n"),
      statement: "Search a range.",
      constraints: [{ id: "C2", text: "Use midpoint reduction." }],
    },
    [],
  );
  assert.ok(prepared);
  assert.ok(Buffer.byteLength(prepared.prompt) + 64 + 2048 <= 8000);
  const { sourceLines } = JSON.parse(prepared.prompt.split("\n").at(-1)!);
  assert.deepEqual(
    sourceLines,
    lines.map((text, index) => ({
      line: index + 1,
      text,
      evidenceEligible: true,
    })),
  );
  assert.ok(
    prepared.prompt.includes("midpoint") &&
      prepared.prompt.includes("final small interval"),
  );
});

for (const newline of ["\n", "\r\n"]) {
  test(
    "numbered sanitized lines retain original coordinates " +
      JSON.stringify(newline),
    () => {
      const source = ["// private", "", "int f() {", "  return 1;", "}"].join(
        newline,
      );
      const prepared = makePrompt(
        {
          labId: "test",
          source,
          statement: "Return two.",
          constraints: [{ id: "C", text: "Return two." }],
        },
        [],
      );
      assert.ok(prepared);
      const data = JSON.parse(prepared.prompt.split("\n").at(-1)!);
      assert.deepEqual(data.sourceLines[3], {
        line: 4,
        text: "  return 1;",
        evidenceEligible: true,
      });
      assert.equal(data.sourceLines[0].evidenceEligible, false);
      assert.ok(!prepared.prompt.includes("private"));
      const result = (line: number) =>
        JSON.stringify([
          {
            constraintId: "C",
            verdict: "violation",
            evidence: [{ line, text: "  return 1;" }],
          },
        ]);
      assert.ok(
        "results" in
          validateModel(result(4), ["C"], prepared.original, prepared.visible),
      );
      assert.deepEqual(
        validateModel(result(3), ["C"], prepared.original, prepared.visible),
        { reason: "invalid_evidence" },
      );
    },
  );
}
