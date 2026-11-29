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
  if (input.decision === null) errors.push('Chọn rõ pass hoặc violation.');
  if (input.reason.trim() === '') errors.push('Lý do không được để trống.');
  if (input.reason.length > LIMITS.reasonChars) {
    errors.push(`Lý do tối đa ${LIMITS.reasonChars} ký tự.`);
  }
  if (input.decision === 'violation' && input.evidence.length === 0) {
    errors.push('Violation cần ít nhất 1 dòng evidence.');
  }
  if (input.evidence.length > LIMITS.evidenceEntries) {
    errors.push(`Evidence tối đa ${LIMITS.evidenceEntries} dòng.`);
  }
  for (const e of input.evidence) {
    if (!Number.isSafeInteger(e.line) || e.line < 1) {
      errors.push('Số dòng evidence phải là số nguyên dương.');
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
    errors.push(`Body ${bodyBytes} B vượt giới hạn ${LIMITS.decisionBodyBytes} B — bớt evidence.`);
  }
  return { errors, bodyBytes };
}
