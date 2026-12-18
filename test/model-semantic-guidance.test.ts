import assert from "node:assert/strict";
import { test } from "node:test";
import { makePrompt } from "../src/ai/prompt.ts";
import { validateModel } from "../src/ai/schema.ts";
for (const source of [
  "void f(){ char a[4]; auto p=a; p[0]=1; }",
  "void f(){ char a[4]; char b[4]; b[0]=a[0]; }",
  "void f(){ char a[4]; if(false){char b[4]; b[0]=a[0];} }",
]) {
  test("semantic prompt retains storage/data-flow evidence: " + source, () => {
    const prepared = makePrompt(
      {
        labId: "synthetic",
        statement: "Transform in place.",
        source,
        constraints: [
          { id: "C", text: "Do not build an independent output buffer." },
        ],
      },
      [],
    );
    assert.ok(prepared);
    assert.ok(
      prepared.prompt.includes("Trace storage, aliases and actual data flow"),
    );
    assert.ok(prepared.prompt.includes("return unsure"));
    assert.equal(
      JSON.parse(prepared.prompt.split("\n").at(-1)!).sourceLines[0].text,
      source,
    );
  });
}

const gcdConstraint = {
  id: "method",
  text: "Compute the gcd with the Euclidean algorithm, allowing repeated subtraction.",
};
const gcdExamples = [
  {
    name: "iteration with a misleading helper name",
    source:
      "int enumerate(int x,int y){\n while(y){ int r=x%y; x=y; y=r; }\n return x;\n}",
    verdict: "pass",
    lines: [2],
  },
  {
    name: "recursive remainder",
    source: "int reduce(int x,int y){\n return y ? reduce(y,x%y) : x;\n}",
    verdict: "pass",
    lines: [2],
  },
  {
    name: "subtraction permitted by the constraint",
    source:
      "int reduce(int x,int y){\n while(x!=y){ if(x>y)x-=y; else y-=x; }\n return x;\n}",
    verdict: "pass",
    lines: [2],
  },
  {
    name: "divisor enumeration named after Euclid",
    source:
      "int euclidean(int x,int y){\n for(int k=x;k>0;k--){\n  if(x%k==0 && y%k==0) return k;\n }\n return 1;\n}",
    verdict: "violation",
    lines: [2, 3],
  },
  {
    name: "recursive divisor enumeration",
    source:
      "int reduce(int x,int y,int k){\n // Each recursion shrinks the Euclidean operand pair.\n if(x%k==0 && y%k==0) return k;\n return reduce(x,y,k-1);\n}",
    verdict: "violation",
    lines: [3, 4],
  },
] as const;
for (const fixture of gcdExamples) {
  test(
    "scoped operational Euclid guidance preserves evidence for " + fixture.name,
    () => {
      const input = {
        labId: "offline",
        statement: "Find a common divisor.",
        source: fixture.source,
        constraints: [gcdConstraint],
      };
      const payload = makePrompt(input, []);
      assert.ok(payload);
      assert.match(payload.prompt, /changing operand pair/);
      assert.match(
        payload.prompt,
        /descending divisors against unchanged inputs/,
      );
      assert.doesNotMatch(payload.prompt, /Each recursion shrinks/);
      const evidence = fixture.lines.map((line) => ({
        line,
        text: fixture.source.split("\n")[line - 1],
      }));
      const checked = validateModel(
        JSON.stringify([
          {
            constraintId: gcdConstraint.id,
            verdict: fixture.verdict,
            evidence,
          },
        ]),
        payload.ids,
        payload.original,
        payload.visible,
      );
      assert.ok("results" in checked);
      assert.deepEqual(checked.results[0]?.evidence, evidence);
      assert.equal(checked.results[0]?.verdict, fixture.verdict);
      const other = makePrompt(
        {
          ...input,
          constraints: [{ id: "other", text: "Use a bounded loop." }],
        },
        [],
      );
      assert.doesNotMatch(other?.prompt ?? "", /For Euclidean GCD/);
    },
  );
}
