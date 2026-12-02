import type { ConstraintResult, SemanticInput } from "./types.ts";
import { stripComments } from "./source-map.ts";

const releasesStorage =
  /\b(?:release|free|deallocate)\b[^.\n;]{0,60}\b(?:memory|blocks?|storage|allocations?)\b|\b(?:memory|resource) leaks?\b/iu;
const ownershipCleanupAllowed = /\b(?:destructors?|RAII|automatic cleanup)\b/iu;
const owningValueDeclaration =
  /^\s*(?:const\s+)?(?:std\s*::\s*)?(?:vector|deque|list|forward_list|valarray)\s*<\s*(?:(?:unsigned|signed|long|short)\s+)*(?:int|char|double|float|bool|long|short)\s*>\s+[A-Za-z_]\w*\s*(?:\{\s*\})?\s*;\s*$/u;
const standardOwnerConstruction =
  /^\s*(?:const\s+)?std\s*::\s*(?:string|(?:vector|unique_ptr|shared_ptr)\s*<\s*(?:int|char|double|float|bool)\s*>)\s+[A-Za-z_]\w*\s*(?:\{\s*\}|\(\s*(?:\d+|"(?:[^"\\]|\\.)*")\s*\))?\s*;\s*$/u;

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
const manualStorage =
  /\b(?:new|delete|malloc|calloc|realloc|aligned_alloc|free|allocate|deallocate)\b|\.\s*release\s*\(/u;

function hasOnlyOwningAliasEvidence(
  source: string,
  evidence: ConstraintResult["evidence"],
): boolean {
  const clean = stripComments(source);
  if (
    !clean ||
    manualStorage.test(clean) ||
    /^[\t ]*#[\t ]*(?:if|ifdef|ifndef|elif|else|define|undef)\b/mu.test(clean)
  )
    return false;
  const aliases = new Set(
    Array.from(clean.matchAll(owningAlias), (match) => match[1] ?? match[2]!),
  );
  const declarations = evidence.map(({ text }) =>
    simpleValueDeclaration.exec(text),
  );
  const names = declarations.flatMap((match) =>
    match && aliases.has(match[1]!) ? [match[2]!] : [],
  );
  if (names.length === 0) return false;
  // A value's ordinary mutations do not show ownership escaping its destructor.
  const mutation = new RegExp(
    "\\b(?:" +
      names.join("|") +
      ")\\s*(?:\\+=|\\.\\s*(?:append|push_back|resize|reserve)\\s*\\()",
    "u",
  );
  return evidence.every(({ text }, index) => {
    const alias = declarations[index]?.[1];
    return (alias !== undefined && aliases.has(alias)) || mutation.test(text);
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
          owningValueDeclaration.test(text) ||
          standardOwnerConstruction.test(text),
      ) &&
        !hasOnlyOwningAliasEvidence(input.source, row.evidence))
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
