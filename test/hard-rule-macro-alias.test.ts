import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateHardRules } from "../src/checker/hard-rules.ts";

const constraint = {
  id: "order",
  text: "Do not call `std::stable_sort`.",
  deductionTenths: 10,
};

function check(lines: string[]) {
  return evaluateHardRules({
    solution: "test/macro",
    statement: "Order the readings.",
    source: lines.join("\n"),
    constraints: [constraint],
  }).evaluations[0];
}

test("a direct object macro used as a call cites the invocation", () => {
  const call = "    ARRANGE(values, values + count);";
  const result = check([
    "#define ARRANGE std::stable_sort",
    "void f(int* values, int count) {",
    call,
    "}",
  ]);
  assert.equal(result?.verdict, "violation");
  assert.deepEqual(result?.evidence, [{ line: 3, text: call }]);
});

test("an unused object macro produces no violation", () => {
  assert.equal(
    check(["#define ARRANGE std::stable_sort", "int main() {}"])?.verdict,
    "pass",
  );
});

test("a macro conditionally defined or later removed cannot prove a banned call", () => {
  for (const lines of [
    [
      "#if 0",
      "#define ARRANGE std::stable_sort",
      "#endif",
      "void f() { ARRANGE(a, b); }",
    ],
    [
      "#define ARRANGE std::stable_sort",
      "#undef ARRANGE",
      "void f() { ARRANGE(a, b); }",
    ],
    ["void f() { ARRANGE(a, b); }", "#define ARRANGE std::stable_sort"],
    ["#define ARRANGE std::stable_sort", "void f() { custom::ARRANGE(a, b); }"],
  ]) {
    assert.notEqual(check(lines)?.verdict, "violation", lines.join("\n"));
  }
});

test("an unconditional invocation survives a later macro redefinition", () => {
  const call = "void f() { ARRANGE(a, b); }";
  const result = check([
    "#define ARRANGE std::stable_sort",
    call,
    "#undef ARRANGE",
    "#define ARRANGE custom_sort",
  ]);
  assert.deepEqual(result?.evidence, [{ line: 2, text: call }]);
});
