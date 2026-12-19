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

export interface AccountSummary {
  id: string;
  username: string | null;
  displayName: string | null;
  role: 'admin' | 'ta' | 'student';
  status: 'active' | 'disabled' | null;
  demo: boolean;
}

export interface AccountUpdate {
  role?: AccountSummary['role'];
  displayName?: string;
  disabled?: boolean;
}

export interface ClassMember {
  id: string;
  role: AccountSummary['role'];
  membership: 'ta' | 'student';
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

export interface SubmissionListItem {
  submissionId: string;
  studentId: string;
  status: JobStatus | 'leased' | 'retry_wait';
  judgeVerdict: Verdict | null;
  createdAt: string;
  checkerStatus?: string;
  modelQuotaBlocked?: number;
  waitingUntil?: string;
  failureCode?: string;
}

export interface SubmissionTotals {
  total: number;
  completed: number;
  failed: number;
}

export interface PublishedResult {
  labId: number;
  submissionId: string;
  judgeVerdict: Verdict;
  markTenths: number;
  deductions: { constraintId: string; deductionTenths: number }[];
  publishedAt: string;
}

export interface EvidenceLine {
  line: number;
  text: string;
}

export type AppealOutcome = 'accepted' | 'rejected';

export interface Appeal {
  id: string;
  submissionId: string;
  constraintId: string;
  reason: string;
  createdAt: string;
  status: 'pending' | AppealOutcome;
  decision: { outcome: AppealOutcome; actorId: string; reason: string; at: string } | null;
}

export interface PublishedGrade {
  originalMarkTenths: number;
  effectiveMarkTenths: number;
  appealDeadline: string;
  deductions: {
    constraintId: string;
    deductionTenths: number;
    constraintText: string | null;
    evidence: EvidenceLine[] | null;
    reason: string | null;
    appeal: Appeal | null;
  }[];
}

export interface TaAppeal extends Appeal {
  deduction: { text: string; evidence: EvidenceLine[]; reason: string } | null;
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
