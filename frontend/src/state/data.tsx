import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { ConstraintInput, Publication, ReviewItem } from '../api/types';
import type { LabDraft } from '../lib/validation';

/** Everything below is in-memory, per authenticated session, and dropped on account change. */

export interface LocalLab {
  labId: number;
  classId: number;
  origin: 'created' | 'opened';
  /** Known only when this session created the lab. */
  deadlineIso: string | null;
  constraints: ConstraintInput[] | null;
  statement: string | null;
}

export interface SourceEntry {
  text: string;
  provenance: string;
}

export interface DecisionDraft {
  decision: 'pass' | 'violation' | null;
  reason: string;
  evidence: { line: number; text: string }[];
  baseVersion: number;
}

export interface ReviewSnapshot {
  items: ReviewItem[];
  fetchedAt: number;
}

export interface TaData {
  labs: Record<number, LocalLab>;
  labOrder: number[];
  activeLabId: number | null;
  createDraft: LabDraft;
  createDraftDirty: boolean;
  reviews: Record<number, ReviewSnapshot>;
  sources: Record<string, SourceEntry>;
  drafts: Record<string, DecisionDraft>;
  publications: Record<number, { publication: Publication; replayed: boolean }>;
}

export interface Receipt {
  submissionId: string;
  labId: number;
  createdAt: string;
  initialStatus: string;
  replayed: boolean;
  idempotencyKey: string;
}

export interface StudentData {
  labIdText: string;
  source: string;
  sourceOrigin: string;
  sourceDirty: boolean;
  publicStatement: { statement: string; constraints: ConstraintInput[] } | null;
  receipts: Receipt[];
  selectedId: string | null;
}

export const EMPTY_DRAFT: LabDraft = {
  classId: '',
  deadlineLocal: '',
  statement: '',
  constraints: [],
  tests: [],
};

const initialTa = (): TaData => ({
  labs: {},
  labOrder: [],
  activeLabId: null,
  createDraft: { ...EMPTY_DRAFT, constraints: [], tests: [] },
  createDraftDirty: false,
  reviews: {},
  sources: {},
  drafts: {},
  publications: {},
});

const SKELETON = `#include <iostream>
using namespace std;

int main() {
    // Viết lời giải của bạn ở đây
    return 0;
}
`;

const initialStudent = (): StudentData => ({
  labIdText: '',
  source: SKELETON,
  sourceOrigin: 'Khung C++ trống',
  sourceDirty: false,
  publicStatement: null,
  receipts: [],
  selectedId: null,
});

interface DataApi {
  ta: TaData;
  setTa: (update: (prev: TaData) => TaData) => void;
  student: StudentData;
  setStudent: (update: (prev: StudentData) => StudentData) => void;
}

const DataContext = createContext<DataApi | null>(null);

/** Mounted with key={session.epoch}: a new account/logout drops all of this state. */
export function DataProvider({ children }: { children: ReactNode }) {
  const [ta, setTa] = useState<TaData>(initialTa);
  const [student, setStudent] = useState<StudentData>(initialStudent);
  const value = useMemo(() => ({ ta, setTa, student, setStudent }), [ta, student]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataApi {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('DataProvider missing');
  return ctx;
}

export function rememberLab(prev: TaData, lab: LocalLab): TaData {
  const existing = prev.labs[lab.labId];
  const merged: LocalLab = existing
    ? {
        ...existing,
        ...lab,
        deadlineIso: lab.deadlineIso ?? existing.deadlineIso,
        constraints: lab.constraints ?? existing.constraints,
        statement: lab.statement ?? existing.statement,
        origin: existing.origin === 'created' ? 'created' : lab.origin,
      }
    : lab;
  return {
    ...prev,
    labs: { ...prev.labs, [lab.labId]: merged },
    labOrder: prev.labOrder.includes(lab.labId) ? prev.labOrder : [lab.labId, ...prev.labOrder],
    activeLabId: lab.labId,
  };
}
