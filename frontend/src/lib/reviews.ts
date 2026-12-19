import type { EvidenceLine, ReviewItem, TaDecision } from '../api/types';
import { byteLength } from './format';
import { LIMITS } from './validation';

export interface SubmissionGroup {
  submissionId: string;
  items: ReviewItem[];
  pending: number;
}

/** Group flat rows by submissionId, keeping server order. */
export function groupBySubmission(items: ReviewItem[]): SubmissionGroup[] {
  const map = new Map<string, SubmissionGroup>();
  for (const item of items) {
    let g = map.get(item.submissionId);
    if (!g) {
      g = { submissionId: item.submissionId, items: [], pending: 0 };
      map.set(item.submissionId, g);
    }
    g.items.push(item);
    if (item.decision === null) g.pending += 1;
  }
  return [...map.values()];
}

export interface ReviewCounts {
  total: number;
  pending: number;
  decidedPass: number;
  decidedViolation: number;
  checkerUnsure: number;
}

export function countReviews(items: ReviewItem[]): ReviewCounts {
  const c: ReviewCounts = {
    total: items.length,
    pending: 0,
    decidedPass: 0,
    decidedViolation: 0,
    checkerUnsure: 0,
  };
  for (const i of items) {
    if (i.decision === null) c.pending += 1;
    else if (i.decision === 'pass') c.decidedPass += 1;
    else c.decidedViolation += 1;
    if (i.verdict === 'unsure') c.checkerUnsure += 1;
  }
  return c;
}

/** Client-side, TA-only, advisory. Not a server score. */
export function provisionalDeduction(group: SubmissionGroup): {
  complete: boolean;
  deductionTenths: number;
} {
  let sum = 0;
  let complete = true;
  for (const i of group.items) {
    if (i.decision === null) complete = false;
    else if (i.decision === 'violation') sum += i.deductionTenths;
  }
  return { complete, deductionTenths: sum };
}

export type EvidenceMatch = 'match' | 'mismatch' | 'no-source';

export function splitSourceLines(source: string): string[] {
  return source.split(/\r?\n/);
}

/** Verify exact text of an evidence line against an explicitly provided source. */
export function matchEvidence(source: string | undefined, evidence: EvidenceLine): EvidenceMatch {
  if (source === undefined) return 'no-source';
  const lines = splitSourceLines(source);
  const actual = lines[evidence.line - 1];
  return actual !== undefined && actual === evidence.text ? 'match' : 'mismatch';
}

export interface DecisionValidationInput {
  decision: TaDecision | null;
  reason: string;
  evidence: EvidenceLine[];
  expectedVersion: number;
}

export function validateDecision(input: DecisionValidationInput): {
  errors: string[];
  bodyBytes: number;
} {
  const errors: string[] = [];
  if (input.decision === null) errors.push('Select pass or violation.');
  if (input.reason.trim() === '') errors.push('A reason is required.');
  if (input.reason.length > LIMITS.reasonChars) {
    errors.push(`The reason must be at most ${LIMITS.reasonChars} characters.`);
  }
  if (input.decision === 'violation' && input.evidence.length === 0) {
    errors.push('A violation requires at least one evidence line.');
  }
  if (input.evidence.length > LIMITS.evidenceEntries) {
    errors.push(`At most ${LIMITS.evidenceEntries} evidence lines are allowed.`);
  }
  for (const e of input.evidence) {
    if (!Number.isSafeInteger(e.line) || e.line < 1) {
      errors.push('Evidence line numbers must be positive integers.');
      break;
    }
  }
  const bodyBytes = byteLength(
    JSON.stringify({
      decision: input.decision ?? 'pass',
      evidence: input.evidence,
      reason: input.reason,
      expectedVersion: input.expectedVersion,
    }),
  );
  if (bodyBytes > LIMITS.decisionBodyBytes) {
    errors.push(
      `The request is ${bodyBytes} B and exceeds the ${LIMITS.decisionBodyBytes} B limit. Remove some evidence.`,
    );
  }
  return { errors, bodyBytes };
}
