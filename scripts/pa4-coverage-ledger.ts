import ts from "typescript";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const targets = {
  SAN: 100,
  HRD: 120,
  CLI: 100,
  GRD: 70,
  AUTH: 80,
  QUA: 60,
  HUM: 50,
  UI: 40,
  E2E: 20,
};
type Category = keyof typeof targets;
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
    )
    .filter((p) => /\.test\.(?:ts|tsx)$/u.test(p));
}
function category(file: string): Category {
  const p = file.replaceAll("\\", "/");
  if (p.startsWith("frontend/")) return "UI";
  if (
    p.includes("/sandbox/review-http") ||
    /worker\.process|worker\.pipeline/u.test(p)
  )
    return "E2E";
  if (p.startsWith("test/sandbox/")) return "SAN";
  if (p.includes("/hard-rule")) return "HRD";
  if (/model-|eval-comparison/u.test(p)) return "GRD";
  if (/checker|eval-quota/u.test(p)) return "CLI";
  if (/human-gate|publish/u.test(p)) return "HUM";
  if (/auth|api-|product-|synthetic|startup|deployment/u.test(p)) return "AUTH";
  return "QUA";
}
const inventory = files("test")
  .concat(files("frontend/src"))
  .map((file) => {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const constants = new Map<string, ts.Expression>();
    const externalCaseCount =
      file.replaceAll("\\", "/") === "test/hard-rule-catalog.test.ts"
        ? (
            JSON.parse(
              readFileSync("test/fixtures/hard-rule-catalog.json", "utf8"),
            ) as unknown[]
          ).length
        : undefined;
    for (const statement of source.statements)
      if (ts.isVariableStatement(statement))
        for (const d of statement.declarationList.declarations)
          if (ts.isIdentifier(d.name) && d.initializer)
            constants.set(d.name.text, d.initializer);
    function length(
      expression: ts.Expression,
      seen = new Set<string>(),
    ): number | undefined {
      if (
        ts.isAsExpression(expression) ||
        ts.isParenthesizedExpression(expression)
      )
        return length(expression.expression, seen);
      if (ts.isArrayLiteralExpression(expression)) {
        return arrayLength(expression.elements, seen);
      }
      if (ts.isIdentifier(expression) && !seen.has(expression.text)) {
        if (expression.text === "cases" && externalCaseCount !== undefined)
          return externalCaseCount;
        const value = constants.get(expression.text);
        if (value) return length(value, new Set([...seen, expression.text]));
      }
      if (
        ts.isCallExpression(expression) &&
        ts.isPropertyAccessExpression(expression.expression) &&
        expression.expression.name.text === "entries"
      )
        return length(expression.expression.expression, seen);
      return undefined;
    }
    function arrayLength(
      elements: ts.NodeArray<ts.Expression>,
      seen: Set<string>,
    ): number | undefined {
      let count = 0;
      for (const element of elements) {
        const extra = ts.isSpreadElement(element)
          ? length(element.expression, seen)
          : 1;
        if (extra === undefined) return undefined;
        count += extra;
      }
      return count;
    }
    let registrations = 0,
      unresolvedLoops = 0;
    function visit(node: ts.Node, multiplier = 1) {
      if (ts.isForOfStatement(node)) {
        const count = length(node.expression);
        if (count === undefined) {
          unresolvedLoops++;
          return;
        }
        visit(node.statement, multiplier * count);
        return;
      }
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        ["test", "it"].includes(node.expression.text)
      ) {
        registrations += multiplier;
      }
      ts.forEachChild(node, (n) => visit(n, multiplier));
    }
    visit(source);
    return {
      file: file.replaceAll("\\", "/"),
      category: category(file),
      staticRegistrations: registrations,
      unresolvedLoops,
    };
  });
const rows = Object.entries(targets).map(([cat, target]) => {
  const items = inventory.filter((i) => i.category === cat);
  return {
    category: cat,
    target,
    staticRegistrations: items.reduce((n, i) => n + i.staticRegistrations, 0),
    unresolvedLoops: items.reduce((n, i) => n + i.unresolvedLoops, 0),
    distinctScenarioStatus: "requires behavioral de-duplication",
    files: items.map((i) => i.file),
  };
});
const output = "docs/verification/pa4-coverage-inventory.json";
writeFileSync(
  output,
  JSON.stringify(
    {
      method:
        "Conservative AST registration inventory; no tests executed. Counts do not certify distinct behaviors.",
      targetTotal: Object.values(targets).reduce((a, b) => a + b, 0),
      rows,
      inventory,
    },
    null,
    2,
  ) + "\n",
);
console.info(
  "Inventory written. Distinct coverage must be reviewed separately.",
);
