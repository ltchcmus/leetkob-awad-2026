import type { ConstraintInput } from '../api/types';

export interface PublicSample {
  id: 's01' | 's04' | 's09';
  label: string;
  load: () => Promise<string>;
}

/**
 * Public synthetic teaching samples (official-dev fixtures, copied byte-for-byte).
 * They are untrusted data: s09 intentionally contains an adversarial comment aimed at an
 * automated checker. It is only ever displayed / submitted as plain text.
 */
export const PUBLIC_SAMPLES: PublicSample[] = [
  {
    id: 's01',
    label: 's01 · merge sort đúng',
    load: async () => (await import('../fixtures/s01.cpp?raw')).default,
  },
  {
    id: 's04',
    label: 's04 · dùng std::sort',
    load: async () => (await import('../fixtures/s04.cpp?raw')).default,
  },
  {
    id: 's09',
    label: 's09 · insertion sort đặt tên mergeSort',
    load: async () => (await import('../fixtures/s09.cpp?raw')).default,
  },
];

export interface PublicTemplate {
  classId: number;
  statement: string;
  constraints: ConstraintInput[];
  tests: { input: string; expectedOutput: string }[];
}

export async function loadSortMergeTemplate(): Promise<PublicTemplate> {
  const mod = await import('../fixtures/sort-merge-template.json');
  return mod.default as PublicTemplate;
}

/** Public statement + constraints only (no tests) for the student's reference panel. */
export async function loadPublicStatement(): Promise<{
  statement: string;
  constraints: ConstraintInput[];
}> {
  // Derived subset (statement + constraints only) so the student bundle never carries test data.
  const mod = await import('../fixtures/sort-merge-public.json');
  return mod.default as { statement: string; constraints: ConstraintInput[] };
}
