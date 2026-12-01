import type { ConstraintResult, SemanticInput } from "./types.ts";

const releasesStorage =
  /\b(?:release|free|deallocate)\b[^.\n;]{0,60}\b(?:memory|blocks?|storage|allocations?)\b|\b(?:memory|resource) leaks?\b/iu;
const ownershipCleanupAllowed = /\b(?:destructors?|RAII|automatic cleanup)\b/iu;
const owningValueDeclaration =
  /^\s*(?:const\s+)?(?:std\s*::\s*)?(?:vector|deque|list|forward_list|valarray)\s*<\s*(?:(?:unsigned|signed|long|short)\s+)*(?:int|char|double|float|bool|long|short)\s*>\s+[A-Za-z_]\w*\s*(?:\{\s*\})?\s*;\s*$/u;

/** A declaration of an owning value does not demonstrate a leak by itself. */
export function guardOwnershipEvidence(
  input: Pick<SemanticInput, "constraints">,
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
      !row.evidence.every(({ text }) => owningValueDeclaration.test(text))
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
