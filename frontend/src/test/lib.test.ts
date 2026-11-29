import { describe, expect, it } from 'vitest';
import type { ReviewItem } from '../api/types';
import { byteLength } from '../lib/format';
import {
  countReviews,
  groupBySubmission,
  matchEvidence,
  provisionalDeduction,
  validateDecision,
} from '../lib/reviews';
import {
  localInputToIso,
  normalizeUuid,
  parsePositiveInt,
  pointsToTenths,
  validateLabDraft,
  validateSource,
} from '../lib/validation';
import template from '../fixtures/sort-merge-template.json';

const row = (o: Partial<ReviewItem>): ReviewItem => ({
  reviewId: 'r',
  submissionId: 's1',
  constraintId: 'C1',
  constraintText: 't',
  deductionTenths: 30,
  verdict: 'pass',
  evidence: [],
  reason: null,
  decision: null,
  reviewVersion: 0,
  ...o,
});

describe('validation', () => {
  it('converts points to tenths exactly', () => {
    expect(pointsToTenths('3.0')).toBe(30);
    expect(pointsToTenths('4')).toBe(40);
    expect(pointsToTenths('0.1')).toBe(1);
    expect(pointsToTenths('10')).toBe(100);
    expect(pointsToTenths('10.1')).toBeNull();
    expect(pointsToTenths('0.15')).toBeNull();
    expect(pointsToTenths('-1')).toBeNull();
  });
  it('produces canonical ISO deadlines', () => {
    const iso = localInputToIso('2030-01-02T03:04');
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/);
    expect(localInputToIso('')).toBeNull();
  });
  it('parses IDs strictly', () => {
    expect(parsePositiveInt('2')).toBe(2);
    expect(parsePositiveInt('02')).toBeNull();
    expect(parsePositiveInt('0')).toBeNull();
    expect(parsePositiveInt('1.5')).toBeNull();
    expect(normalizeUuid(' 123E4567-E89B-12D3-A456-426614174000 ')).toBe(
      '123e4567-e89b-12d3-a456-426614174000',
    );
    expect(normalizeUuid('nope')).toBeNull();
  });
  it('limits source to 65536 UTF-8 bytes', () => {
    expect(validateSource('')).not.toBeNull();
    expect(validateSource('a'.repeat(65536))).toBeNull();
    expect(validateSource('é'.repeat(32769))).not.toBeNull();
  });
  it('official template maps to a valid request with 7 tests and 30/40 tenths', () => {
    const v = validateLabDraft({
      classId: String(template.classId),
      deadlineLocal: '2030-01-02T03:04',
      statement: template.statement,
      constraints: template.constraints.map((c, i) => ({
        key: String(i),
        id: c.id,
        text: c.text,
        points: (c.deductionTenths / 10).toFixed(1),
      })),
      tests: template.tests.map((t, i) => ({ key: String(i), ...t })),
    });
    expect(v.errors).toEqual({});
    expect(v.request?.tests).toHaveLength(7);
    expect(v.request?.constraints.map((c) => c.deductionTenths)).toEqual([30, 40]);
    // newline bytes preserved exactly
    expect(v.request?.tests[1]?.input).toBe('6\n5 -2 9 -2 0 7\n');
    expect(v.bodyBytes).toBeLessThan(524288);
  });
  it('flags duplicate constraint ids and empty fields', () => {
    const v = validateLabDraft({
      classId: '',
      deadlineLocal: '',
      statement: ' ',
      constraints: [
        { key: 'a', id: 'C1', text: 'x', points: '1' },
        { key: 'b', id: 'C1', text: '', points: '11' },
      ],
      tests: [],
    });
    expect(v.request).toBeNull();
    expect(v.errors['/constraints/1/id']).toBeDefined();
    expect(v.errors['/constraints/1/deductionTenths']).toBeDefined();
    expect(v.errors['/tests']).toBeDefined();
  });
});

describe('reviews', () => {
  it('groups rows by submission keeping server order and counts pending', () => {
    const items = [
      row({ reviewId: '1', submissionId: 'A' }),
      row({ reviewId: '2', submissionId: 'B', decision: 'pass' }),
      row({ reviewId: '3', submissionId: 'A', decision: 'violation', verdict: 'unsure' }),
    ];
    const groups = groupBySubmission(items);
    expect(groups.map((g) => g.submissionId)).toEqual(['A', 'B']);
    expect(groups[0]?.pending).toBe(1);
    expect(countReviews(items)).toEqual({
      total: 3,
      pending: 1,
      decidedPass: 1,
      decidedViolation: 1,
      checkerUnsure: 1,
    });
  });
  it('provisional deduction only counts confirmed violations and needs all rows decided', () => {
    const [g] = groupBySubmission([
      row({ decision: 'violation', deductionTenths: 30 }),
      row({ reviewId: '2', decision: 'violation', deductionTenths: 40 }),
    ]);
    expect(provisionalDeduction(g!)).toEqual({ complete: true, deductionTenths: 70 });
    const [h] = groupBySubmission([row({ decision: 'violation' }), row({ reviewId: '2' })]);
    expect(provisionalDeduction(h!).complete).toBe(false);
  });
  it('verifies evidence text exactly, including indentation', () => {
    const src = 'a\n    std::sort(x);\nb';
    expect(matchEvidence(src, { line: 2, text: '    std::sort(x);' })).toBe('match');
    expect(matchEvidence(src, { line: 2, text: 'std::sort(x);' })).toBe('mismatch');
    expect(matchEvidence(src, { line: 9, text: 'x' })).toBe('mismatch');
    expect(matchEvidence(undefined, { line: 1, text: 'a' })).toBe('no-source');
  });
  it('requires explicit decision, reason and evidence for violation', () => {
    expect(
      validateDecision({ decision: null, reason: 'r', evidence: [], expectedVersion: 0 }).errors,
    ).not.toHaveLength(0);
    expect(
      validateDecision({ decision: 'pass', reason: ' ', evidence: [], expectedVersion: 0 }).errors,
    ).not.toHaveLength(0);
    expect(
      validateDecision({ decision: 'violation', reason: 'r', evidence: [], expectedVersion: 0 })
        .errors,
    ).not.toHaveLength(0);
    expect(
      validateDecision({ decision: 'pass', reason: 'ok', evidence: [], expectedVersion: 0 }).errors,
    ).toEqual([]);
    expect(
      validateDecision({
        decision: 'violation',
        reason: 'ok',
        evidence: [{ line: 1, text: 'x' }],
        expectedVersion: 2,
      }).errors,
    ).toEqual([]);
  });
  it('rejects decision bodies over 4096 bytes', () => {
    const ev = Array.from({ length: 80 }, (_, i) => ({ line: i + 1, text: 'x'.repeat(60) }));
    const r = validateDecision({
      decision: 'violation',
      reason: 'ok',
      evidence: ev,
      expectedVersion: 0,
    });
    expect(r.bodyBytes).toBeGreaterThan(4096);
    expect(r.errors.some((e) => e.includes('4096'))).toBe(true);
    expect(byteLength('é')).toBe(2);
  });
});
