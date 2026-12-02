import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateHardRules } from "../src/checker/hard-rules.ts";
type Case = readonly [string, string, string, "pass" | "violation" | "safe"];
const cases: Case[] = JSON.parse(
  readFileSync(
    new URL("./fixtures/hard-rule-catalog.json", import.meta.url),
    "utf8",
  ),
);
export const hardRuleScenarioCount = cases.length;
for (const [name, source, ban, expected] of cases) {
  test("hard-rule catalog: " + name, () => {
    const row = evaluateHardRules({
      solution: "synthetic",
      statement: "Follow the constraint.",
      source,
      constraints: [
        {
          id: "ban",
          text:
            (name.startsWith("unused ") ? "Do not call `" : "Do not use `") +
            ban +
            "`.",
          deductionTenths: 10,
        },
      ],
    }).evaluations[0];
    assert.ok(row);
    if (expected === "safe") assert.notEqual(row.verdict, "violation");
    else assert.equal(row.verdict, expected);
    for (const e of row.evidence)
      assert.equal(source.split(/\r?\n/)[e.line - 1], e.text);
    if (row.verdict !== "violation") assert.deepEqual(row.evidence, []);
  });
}
