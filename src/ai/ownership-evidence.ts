import type { ConstraintResult, SemanticInput } from "./types.ts";
import { stripComments } from "./source-map.ts";

const releasesStorage =
  /\b(?:release|free|deallocate)\b[^.\n;]{0,60}\b(?:memory|blocks?|storage|allocations?)\b|\b(?:memory|resource) leaks?\b/iu;
const ownershipCleanupAllowed = /\b(?:destructors?|RAII|automatic cleanup)\b/iu;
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
  "std\\s*::\\s*(?:string|(?:basic_string|vector|deque|list|forward_list|valarray)\\s*<\\s*(?:(?:unsigned|signed|long|short)\\s+)*(?:int|char|double|float|bool|long|short)\\s*>)";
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

function hasOnlyOwningValueEvidence(
  source: string,
  evidence: ConstraintResult["evidence"],
): boolean {
  const clean = stripComments(source, true);
  if (
    !clean ||
    /^[\t ]*#[\t ]*(?:if|ifdef|ifndef|elif|else|define|undef)\b/mu.test(clean)
  )
    return false;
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
    return (
      declarations[index] !== undefined ||
      scalarDeclaration.test(text) ||
      (!manualStorage.test(text) && (mutation.test(text) || read.test(text)))
    );
  });
}

/** A declaration of an owning value does not demonstrate a leak by itself. */
export function guardOwnershipEvidence(
  input: Pick<SemanticInput, "constraints" | "source">,
  results: ConstraintResult[],
): ConstraintResult[] {
  const cleanupIds = new Set(
    input.constraints
      .filter(
        ({ text }) =>
          releasesStorage.test(text) && ownershipCleanupAllowed.test(text),
      )
      .map(({ id }) => id),
  );
  return results.map((row) => {
    if (
      row.verdict !== "violation" ||
      !cleanupIds.has(row.constraintId) ||
      row.evidence.length === 0 ||
      (!row.evidence.every(
        ({ text }) =>
          owningValueDeclaration.test(text) || standardOwnerConstruction(text),
      ) &&
        !hasOnlyOwningValueEvidence(input.source, row.evidence))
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
