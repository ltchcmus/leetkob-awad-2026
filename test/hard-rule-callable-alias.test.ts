import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateHardRules } from "../src/checker/hard-rules.ts";

function check(source: string) {
  return evaluateHardRules({
    solution: "synthetic",
    statement: "Order data.",
    source,
    constraints: [
      { id: "ban", text: "Do not call `std::sort`.", deductionTenths: 10 },
    ],
  }).evaluations[0];
}
test("an indirectly invoked banned function cannot be certified as a hard-rule pass", () => {
  const row = check("void f(){auto order = std::sort; order(values, end);}");
  assert.ok(row && row.verdict !== "pass");
});
test("an address-taken banned callable is uncertain when invoked through its alias", () => {
  const row = check("void f(){auto order = &std::sort; order(values, end);}");
  assert.ok(row && row.verdict !== "pass");
});
test("an unused callable reference does not violate a call-only ban", () => {
  assert.equal(check("void f(){auto order = &std::sort;}")?.verdict, "pass");
});
