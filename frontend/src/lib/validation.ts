import type { ConstraintInput, CreateLabRequest, TestCase } from '../api/types';
import { byteLength } from './format';

export const LIMITS = {
  createBodyBytes: 524_288,
  sourceBytes: 65_536,
  decisionBodyBytes: 4_096,
  reasonChars: 2_000,
  evidenceEntries: 1_000,
  maxTests: 100,
  maxConstraints: 100,
} as const;

export function parsePositiveInt(value: string): number | null {
  const v = value.trim();
  if (!/^[1-9][0-9]*$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function normalizeUuid(value: string): string | null {
  const v = value.trim().toLowerCase();
  return UUID_RE.test(v) ? v : null;
}

/** datetime-local string -> canonical ISO (UTC, ms, Z) or null. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const iso = d.toISOString();
  return new Date(iso).toISOString() === iso ? iso : null;
}

/** "3.5" -> 35; accepts 0..10 in 0.1 steps, else null. */
export function pointsToTenths(value: string): number | null {
  const v = value.trim().replace(',', '.');
  if (!/^\d+(\.\d)?$/.test(v)) return null;
  const n = Number(v);
  if (n < 0 || n > 10) return null;
  const tenths = Math.round(n * 10);
  return Math.abs(n * 10 - tenths) < 1e-9 ? tenths : null;
}

export interface ConstraintDraft {
  key: string;
  id: string;
  text: string;
  points: string;
}
export interface TestDraft {
  key: string;
  input: string;
  expectedOutput: string;
}
export interface LabDraft {
  classId: string;
  deadlineLocal: string;
  statement: string;
  constraints: ConstraintDraft[];
  tests: TestDraft[];
}

export interface LabValidation {
  request: CreateLabRequest | null;
  /** pointer-style key -> messages, e.g. "/constraints/0/id" */
  errors: Record<string, string[]>;
  bodyBytes: number;
}

function add(errors: Record<string, string[]>, key: string, message: string) {
  (errors[key] ??= []).push(message);
}

export function validateLabDraft(draft: LabDraft): LabValidation {
  const errors: Record<string, string[]> = {};
  const classId = parsePositiveInt(draft.classId);
  if (classId === null) add(errors, '/classId', 'Class ID must be a positive integer.');
  if (draft.statement.trim() === '') add(errors, '/statement', 'A problem statement is required.');
  const deadline = localInputToIso(draft.deadlineLocal);
  if (deadline === null) add(errors, '/deadline', 'Choose a valid deadline.');

  if (draft.tests.length < 1 || draft.tests.length > LIMITS.maxTests) {
    add(errors, '/tests', `Enter 1–${LIMITS.maxTests} test case.`);
  }
  if (draft.constraints.length < 1 || draft.constraints.length > LIMITS.maxConstraints) {
    add(errors, '/constraints', `Enter 1–${LIMITS.maxConstraints} constraint.`);
  }
  const seen = new Set<string>();
  const constraints: ConstraintInput[] = [];
  draft.constraints.forEach((c, i) => {
    if (c.id.trim() === '') add(errors, `/constraints/${i}/id`, 'An ID is required.');
    else if (seen.has(c.id)) add(errors, `/constraints/${i}/id`, 'This ID is already in use.');
    seen.add(c.id);
    if (c.text.trim() === '') add(errors, `/constraints/${i}/text`, 'A description is required.');
    const tenths = pointsToTenths(c.points);
    if (tenths === null) {
      add(
        errors,
        `/constraints/${i}/deductionTenths`,
        'Deduction must be between 0 and 10, in increments of 0.1.',
      );
    } else {
      constraints.push({ id: c.id, text: c.text, deductionTenths: tenths });
    }
  });
  const tests: TestCase[] = draft.tests.map((t) => ({
    input: t.input,
    expectedOutput: t.expectedOutput,
  }));

  let request: CreateLabRequest | null = null;
  let bodyBytes = 0;
  if (classId !== null && deadline !== null) {
    request = {
      classId,
      statement: draft.statement,
      deadline,
      tests,
      constraints,
    };
    bodyBytes = byteLength(JSON.stringify(request));
    if (bodyBytes > LIMITS.createBodyBytes) {
      add(errors, '/', `Body ${bodyBytes} B exceeds the ${LIMITS.createBodyBytes} B limit.`);
    }
  }
  if (Object.keys(errors).length > 0) request = null;
  return { request, errors, bodyBytes };
}

export function validateSource(source: string): string | null {
  if (source.trim() === '') return 'Source code is required.';
  const bytes = byteLength(source);
  if (bytes > LIMITS.sourceBytes)
    return `Source ${bytes} B exceeds the ${LIMITS.sourceBytes} B limit.`;
  return null;
}

/** Idempotency-Key must be printable ASCII 0x21–0x7e, 1–200 chars. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
