import type { ConstraintResult, SemanticInput } from "./types.ts";
import { stripComments } from "./source-map.ts";

const releasesStorage =
  /\b(?:release|free|deallocate)\b[^.\n;]{0,60}\b(?:memory|blocks?|buffers?|storage|allocations?)\b|\b(?:memory|resource) leaks?\b|\bleak(?:ing|s)?\s+(?:heap\s+)?memory\b/iu;
const ownershipCleanupAllowed = /\b(?:destructors?|RAII|automatic cleanup)\b/iu;
const unresolvedPreprocessor =
  /^[\t ]*#[\t ]*(?:if|ifdef|ifndef|elif|else|define|undef)\b/mu;
const requiresDynamicGrowth =
  /\b(?:grow|resize|expand)\s+(?:the|your)\s+(?:block|array|buffer)\s+when\b[^.\n;]{0,60}\b(?:full|capacity)\b/iu;
const growthRestrictions =
  /\b(?:never|forbid|must not|do not)\b|\b(?:only|exactly)\b/iu;

export function isCleanupConstraint(text: string): boolean {
  return releasesStorage.test(text);
}

// Match complete statements in the original physical lines after masking
// comments and literals. These forms contain no ownership-changing operation.
const fixedArrayDeclaration =
  /^\s*(?:(?:static|const|constexpr|thread_local|volatile)\s+)*(?:(?:unsigned|signed|long|short)\s+)*(?:int|char|double|float|bool|long|short|unsigned|signed)\s+([A-Za-z_]\w*)\s*(?:\[\s*(?:[1-9]\d*|[A-Za-z_]\w*)\s*\]\s*)+(?:=?\s*\{\s*\})?;\s*$/u;
const scalarInputDeclaration =
  /^\s*(?:(?:unsigned|signed|long|short)\s+)*(?:int|char|double|float|bool|long|short|unsigned|signed)\s+[A-Za-z_]\w*(?:\s*=\s*[+-]?\d+(?:\.\d+)?)?(?:\s*,\s*[A-Za-z_]\w*(?:\s*=\s*[+-]?\d+(?:\.\d+)?)?)*\s*;\s*$/u;
const simpleArrayWrite =
  /^\s*(?:while\s*\(\s*(?:std\s*::\s*)?cin\s*>>\s*[A-Za-z_]\w*\s*\)\s*)?([A-Za-z_]\w*)\s*(?:\[\s*(?:\d+|[A-Za-z_]\w*(?:\s*\+\+|\s*--)?|(?:\+\+|--)\s*[A-Za-z_]\w*)\s*\]\s*)+=\s*(?:[A-Za-z_]\w*|[+-]?\d+(?:\.\d+)?)\s*;\s*$/u;
const simpleArrayRead =
  /^\s*(?:return\s+|(?:std\s*::\s*)?cout\s*<<\s*)([A-Za-z_]\w*)(?:\s*\[\s*(?:\d+|[A-Za-z_]\w*)\s*\])+\s*;\s*$/u;

function hasOnlyFixedArrayEvidence(
  lines: readonly string[],
  evidence: ConstraintResult["evidence"],
): boolean {
  const cited = evidence.map(({ line }) => lines[line - 1] ?? "");
  if (cited.some((line) => line.length > 512)) return false;
  const arrays = new Set(
    cited.flatMap((line) => fixedArrayDeclaration.exec(line)?.[1] ?? []),
  );
  if (arrays.size === 0) return false;
  return cited.every((line) => {
    const access = simpleArrayWrite.exec(line) ?? simpleArrayRead.exec(line);
    return (
      fixedArrayDeclaration.test(line) ||
      scalarInputDeclaration.test(line) ||
      (access?.[1] !== undefined && arrays.has(access[1]))
    );
  });
}
const owningValueDeclaration =
  /^\s*(?:const\s+)?(?:std\s*::\s*)?(?:vector|deque|list|forward_list|valarray)\s*<\s*(?:(?:unsigned|signed|long|short)\s+)*(?:int|char|double|float|bool|long|short|unsigned|signed)\s*>\s+([A-Za-z_]\w*)\s*(?:\{\s*\})?\s*;\s*$/u;
function standardOwnerConstruction(text: string): boolean {
  const declaration = text.trim().replace(/^const\s+/u, "");
  const type = /^std\s*::\s*(string|vector|unique_ptr|shared_ptr)\b/u.exec(
    declaration,
  );
  if (!type) return false;
  let rest = declaration.slice(type[0].length).trimStart();
  if (type[1] !== "string") {
    const element = /^<\s*(int|char|double|float|bool)\s*>/u.exec(rest);
    if (!element) return false;
    rest = rest.slice(element[0].length).trimStart();
  }
  const name = /^[A-Za-z_]\w*/u.exec(rest);
  if (!name) return false;
  rest = rest.slice(name[0].length).trim();
  if (!rest.endsWith(";")) return false;
  const initializer = rest.slice(0, -1).trim();
  if (!initializer || /^\{\s*\}$/u.test(initializer)) return true;
  if (!initializer.startsWith("(") || !initializer.endsWith(")")) return false;
  const value = initializer.slice(1, -1).trim();
  return /^\d+$/u.test(value) || /^"(?:[^"\\]|\\.)*"$/u.test(value);
}

const standardOwningType =
  "std\\s*::\\s*(?:string|(?:basic_string|vector|deque|list|forward_list|valarray)\\s*<\\s*(?:(?:unsigned|signed|long|short)\\s+)*(?:int|char|double|float|bool|long|short|unsigned|signed)\\s*>)";
const owningAlias = new RegExp(
  "^\\s*(?:typedef\\s+" +
    standardOwningType +
    "\\s+([A-Za-z_]\\w*)|using\\s+([A-Za-z_]\\w*)\\s*=\\s*" +
    standardOwningType +
    ")\\s*;\\s*$",
  "gmu",
);
const simpleValueDeclaration =
  /^\s*(?:const\s+)?([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*(?:\{\s*\})?\s*;\s*$/u;
const scalarDeclaration =
  /^\s*(?:(?:unsigned|signed|long|short)\s+)*(?:int|char|double|float|bool|long|short|unsigned|signed)\s+[A-Za-z_]\w*\s*;\s*$/u;
const typeDefinition =
  /^[\t ]*(?:class|struct)[\t ]+([A-Za-z_]\w*)\s*(?:final\s*)?\{/gmu;
const manualStorage =
  /\b(?:new|delete|malloc|calloc|realloc|aligned_alloc|free|allocate|deallocate)\b|\.\s*release\s*\(/u;
const citedOwningAlias = new RegExp(owningAlias.source, "u");

// A coherent grow/copy/replace/append sequence cannot establish a growth
// failure solely because it omits cleanup. Match identifiers and the increment
// across all steps. Extra evidence outside the sequence can still show a defect.
const doublingSequence =
  /\bif\s*\(\s*(?<used>[A-Za-z_]\w*)\s*(?:==|>=)\s*(?<capacity>[A-Za-z_]\w*)\s*\)\s*\{\s*[A-Za-z_]\w*\s*\*\s*(?<next>[A-Za-z_]\w*)\s*=\s*new\s+[A-Za-z_]\w*\s*\[\s*\k<capacity>\s*\*\s*(?<factor>[2-9]|[1-9]\d+)\s*\]\s*;\s*for\s*\(\s*int\s+(?<index>[A-Za-z_]\w*)\s*=\s*0\s*;\s*\k<index>\s*<\s*\k<used>\s*;\s*(?:\+\+\s*\k<index>|\k<index>\s*\+\+)\s*\)\s*\k<next>\s*\[\s*\k<index>\s*\]\s*=\s*(?<old>[A-Za-z_]\w*)\s*\[\s*\k<index>\s*\]\s*;\s*\k<old>\s*=\s*\k<next>\s*;\s*\k<capacity>\s*\*=\s*\k<factor>\s*;\s*\}\s*\k<old>\s*\[\s*\k<used>\s*\+\+\s*\]\s*=\s*[A-Za-z_]\w*\s*;/u;
const pointerDeclaration = /^\s*[A-Za-z_]\w*\s*\*\s*[A-Za-z_]\w*\s*;\s*$/u;
const functionOpening =
  /^\s*void\s+[A-Za-z_]\w*\s*\(\s*int\s+[A-Za-z_]\w*\s*\)\s*\{\s*$/u;

function hasOnlySuccessfulGrowthEvidence(
  lines: readonly string[],
  evidence: ConstraintResult["evidence"],
): boolean {
  const numbers = [...new Set(evidence.map(({ line }) => line))].sort(
    (a, b) => a - b,
  );
  if (
    numbers.length > 24 ||
    numbers.some((line) => (lines[line - 1]?.length ?? 0) > 256)
  )
    return false;
  const cited = numbers.map((line) => lines[line - 1] ?? "");
  const match = doublingSequence.exec(cited.join("\n"));
  if (
    !match?.groups ||
    new Set(
      Object.entries(match.groups)
        .filter(([key]) => key !== "factor")
        .map(([, value]) => value),
    ).size !== 5
  )
    return false;
  const joined = cited.join("\n");
  const first = joined.slice(0, match.index).split("\n");
  const last = joined.slice(match.index + match[0].length).trim();
  const start = first.length - 1;
  const length = match[0].split("\n").length;
  return (
    first.every(
      (line) =>
        !line.trim() ||
        pointerDeclaration.test(line) ||
        scalarInputDeclaration.test(line) ||
        functionOpening.test(line),
    ) &&
    /^\}*$/u.test(last.replace(/\s/gu, "")) &&
    numbers
      .slice(start, start + length)
      .every((line, i) => line === numbers[start]! + i)
  );
}

function hasOnlyOwningValueEvidence(
  clean: string,
  evidence: ConstraintResult["evidence"],
): boolean {
  const aliases = new Set(
    Array.from(clean.matchAll(owningAlias), (match) => match[1] ?? match[2]!),
  );
  const customTypes = new Set(
    Array.from(clean.matchAll(typeDefinition), (match) => match[1]!),
  );
  const canInferStandardOwner = !manualStorage.test(clean);
  const declarations = evidence.map(({ text }) => {
    if (canInferStandardOwner) {
      const owning = owningValueDeclaration.exec(text)?.[1];
      if (owning) return owning;
    }
    const declaration = simpleValueDeclaration.exec(text);
    if (
      declaration &&
      (customTypes.has(declaration[1]!) ||
        (canInferStandardOwner && aliases.has(declaration[1]!)))
    )
      return declaration[2];
  });
  const names = declarations.filter(
    (name): name is string => name !== undefined,
  );
  if (names.length === 0) return false;
  // A use-site citation does not establish the behavior of a custom method.
  // Require a complete operation with a simple argument, so a separate
  // pointer mutation or release on that same line remains visible.
  const value = "(?:[A-Za-z_]\\w*|[+-]?\\d+(?:\\.\\d+)?|'[^'\\\\]')";
  const mutation = new RegExp(
    "^\\s*(?:while\\s*\\([^;{}=]+\\)\\s*)?(?:" +
      names.join("|") +
      ")\\s*(?:\\+=\\s*" +
      value +
      "|\\.\\s*(?:append|push_back|resize|reserve)\\s*\\(\\s*" +
      value +
      "\\s*\\))\\s*;\\s*$",
    "u",
  );
  // Require a complete stream insertion of an indexed value. An arbitrary
  // line that mentions the container may include a separate ownership change.
  const read = new RegExp(
    "^\\s*(?:for\\s*\\([^;{}]+;[^;{}]+;[^;{}]+\\)\\s*)?(?:std\\s*::\\s*)?cout\\s*<<\\s*(?:" +
      names.join("|") +
      ")\\s*\\[\\s*[A-Za-z_]\\w*\\s*\\]\\s*(?:<<\\s*'[^'\\\\]')?\\s*;\\s*$",
    "u",
  );
  return evidence.every(({ text }, index) => {
    // A citation of the alias definition itself is additional type context.
    const alias = citedOwningAlias.exec(text);
    return (
      declarations[index] !== undefined ||
      scalarDeclaration.test(text) ||
      (canInferStandardOwner &&
        alias !== null &&
        aliases.has(alias[1] ?? alias[2]!)) ||
      (!manualStorage.test(text) && (mutation.test(text) || read.test(text)))
    );
  });
}

/** A declaration of an owning value does not demonstrate a leak by itself. */
export function guardOwnershipEvidence(
  input: Pick<SemanticInput, "constraints" | "source">,
  results: ConstraintResult[],
): ConstraintResult[] {
  const cleanup = new Map(
    input.constraints
      .filter(({ text }) => isCleanupConstraint(text))
      .map(({ id, text }) => [id, ownershipCleanupAllowed.test(text)]),
  );
  const growth = new Set(
    input.constraints
      .filter(
        ({ text }) =>
          requiresDynamicGrowth.test(text) &&
          !growthRestrictions.test(text) &&
          !isCleanupConstraint(text),
      )
      .map(({ id }) => id),
  );
  if (
    !results.some(
      (row) =>
        row.verdict === "violation" &&
        (cleanup.has(row.constraintId) || growth.has(row.constraintId)),
    )
  )
    return results;
  const clean = stripComments(input.source, true);
  const inspectable =
    clean && !unresolvedPreprocessor.test(clean) ? clean : undefined;
  const lines = inspectable?.split(/\r?\n/u);
  return results.map((row) => {
    if (row.verdict !== "violation" || row.evidence.length === 0) return row;
    const onlyOwningValue =
      cleanup.get(row.constraintId) &&
      (row.evidence.every(
        ({ text }) =>
          owningValueDeclaration.test(text) || standardOwnerConstruction(text),
      ) ||
        (inspectable !== undefined &&
          hasOnlyOwningValueEvidence(inspectable, row.evidence)));
    if (
      !onlyOwningValue &&
      !(
        lines &&
        cleanup.has(row.constraintId) &&
        hasOnlyFixedArrayEvidence(lines, row.evidence)
      ) &&
      !(
        lines &&
        growth.has(row.constraintId) &&
        hasOnlySuccessfulGrowthEvidence(lines, row.evidence)
      )
    )
      return row;
    return {
      constraintId: row.constraintId,
      verdict: "unsure",
      source: "guardrail",
      reason: "invalid_evidence",
      evidence: [],
    };
  });
}
