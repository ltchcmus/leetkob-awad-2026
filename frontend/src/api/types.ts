// DTOs copied from the audited contract (02_API_CONTRACT.md / reference/src/queue/types.ts).

export type Verdict = 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'CE';
export type JobStatus = 'queued' | 'running' | 'retrying' | 'completed' | 'failed';

export interface LabSummary {
  labId: number;
  classId: number;
  statement: string;
}

export interface ClassSummary {
  id: number;
  name: string;
}

export interface ListedLab {
  labId: number;
  classId: number;
  deadline: string;
  statement: string;
  published: boolean;
}

export interface WorkspaceLab extends ListedLab {
  cpuMs: number;
  wallMs: number;
  memoryMb: number;
  constraints: ConstraintInput[];
}

export interface HumanGateSummary {
  state: string;
  frozen: boolean;
  originalVerdictCount: number;
  passCount: number;
  violationCount: number;
  unsureCount: number;
  sampledPassCount: number;
  nonSampledPassCount: number;
  requiredReviewCount: number;
  completedReviewCount: number;
  pendingReviewCount: number;
  publicationReady: boolean;
  blockingReasons: string[];
}

export interface TestCase {
  input: string;
  expectedOutput: string;
}

export interface ConstraintInput {
  id: string;
  text: string;
  deductionTenths: number;
}

export interface CreateLabRequest {
  classId: number;
  statement: string;
  deadline: string;
  tests: TestCase[];
  constraints: ConstraintInput[];
}

export interface CreateLabResponse {
  labId: number;
}

export interface SubmissionReceipt {
  submissionId: string;
  status: JobStatus;
  createdAt: string;
}

export interface StudentStatus {
  submissionId: string;
  status: JobStatus;
  judgeVerdict: Verdict | null;
  testVerdicts: Verdict[];
  createdAt: string;
}

export interface EvidenceLine {
  line: number;
  text: string;
}

export type CheckerVerdict = 'pass' | 'violation' | 'unsure';
export type TaDecision = 'pass' | 'violation';

export interface ReviewItem {
  reviewId: string;
  submissionId: string;
  constraintId: string;
  constraintText: string;
  deductionTenths: number;
  verdict: CheckerVerdict;
  evidence: EvidenceLine[];
  reason: string | null;
  decision: TaDecision | null;
  reviewVersion: number;
}

export interface ReviewList {
  items: ReviewItem[];
}

export interface DecisionRequest {
  decision: TaDecision;
  evidence: EvidenceLine[];
  reason: string;
  expectedVersion: number;
}

export interface Publication {
  labId: number;
  status: 'published';
  publishedAt: string;
  publishedBy: string;
  submissionCount: number;
}

export interface VersionInfo {
  sha?: string;
  baseline?: string;
  [key: string]: unknown;
}
