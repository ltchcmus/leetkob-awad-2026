import type {
  CreateLabRequest,
  CreateLabResponse,
  DecisionRequest,
  LabSummary,
  Publication,
  ReviewList,
  StudentStatus,
  SubmissionReceipt,
  SubmissionListItem,
  SubmissionTotals,
  PublishedResult,
  PublishedGrade,
  Appeal,
  AppealOutcome,
  TaAppeal,
  VersionInfo,
  ClassSummary,
  ListedLab,
  HumanGateSummary,
  WorkspaceLab,
  AccountSummary,
  AccountUpdate,
  ClassMember,
} from './types';

/** Structured, token-free description of a failed request. */
export class ApiError extends Error {
  readonly status: number;
  readonly kind: string;
  readonly title: string;
  readonly detail: string;
  readonly fieldErrors: { pointer: string; detail: string }[];
  readonly retryAfterMs: number | null;
  readonly network: boolean;
  readonly timeout: boolean;
  readonly allow: string | null;

  constructor(init: {
    status: number;
    kind: string;
    title: string;
    detail: string;
    fieldErrors?: { pointer: string; detail: string }[];
    retryAfterMs?: number | null;
    network?: boolean;
    timeout?: boolean;
    allow?: string | null;
  }) {
    super(init.detail || init.title);
    this.name = 'ApiError';
    this.status = init.status;
    this.kind = init.kind;
    this.title = init.title;
    this.detail = init.detail;
    this.fieldErrors = init.fieldErrors ?? [];
    this.retryAfterMs = init.retryAfterMs ?? null;
    this.network = init.network ?? false;
    this.timeout = init.timeout ?? false;
    this.allow = init.allow ?? null;
  }
}

export interface ApiResult<T> {
  status: number;
  data: T;
  replayed: boolean;
  durationMs: number;
}

export interface InspectorEntry {
  id: number;
  at: string;
  method: string;
  path: string;
  status: number | 'network' | 'timeout' | 'aborted';
  durationMs: number;
  body: string;
}

export interface ClientHooks {
  getToken: () => string | null;
  /** Persistent G2 cookie session; bearer console leaves this false. */
  cookieAuth?: boolean;
  getCsrfToken?: () => string | null;
  onUnauthorized: () => void;
  onInspect: (entry: Omit<InspectorEntry, 'id'>) => void;
  /** Aborted when the session (account) changes or on logout. */
  sessionSignal: AbortSignal;
}

interface RequestOptions {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Do not send Authorization (public static routes). */
  anonymous?: boolean;
}

export const DEFAULT_TIMEOUT_MS = 20_000;
const INSPECT_LIMIT = 6000;

const PROBLEM_PREFIX = 'https://leetkob.example/problems/';

function slugOf(type: unknown): string {
  if (typeof type !== 'string') return 'unknown';
  return type.startsWith(PROBLEM_PREFIX) ? type.slice(PROBLEM_PREFIX.length) : type;
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds, 30) * 1000;
  return null;
}

function truncate(text: string): string {
  return text.length > INSPECT_LIMIT ? `${text.slice(0, INSPECT_LIMIT)}\n… (truncated)` : text;
}

/** Combine several abort signals; resolves to the first that fires. */
function anySignal(signals: (AbortSignal | undefined)[]): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (!signal) continue;
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

export function createClient(hooks: ClientHooks) {
  async function request<T>(opts: RequestOptions): Promise<ApiResult<T>> {
    const started = performance.now();
    const timeoutController = new AbortController();
    const timer = setTimeout(
      () => timeoutController.abort(new DOMException('timeout', 'TimeoutError')),
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    const signal = anySignal([hooks.sessionSignal, opts.signal, timeoutController.signal]);
    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    if (!opts.anonymous) {
      const token = hooks.getToken();
      if (!token && !hooks.cookieAuth) {
        clearTimeout(timer);
        throw new ApiError({
          status: 401,
          kind: 'authentication-required',
          title: 'Chưa có token',
          detail: 'Chưa nhập bearer token cho phiên này.',
        });
      }
      if (token) headers.Authorization = `Bearer ${token}`;
      if (hooks.cookieAuth && opts.method !== 'GET') {
        const csrf = hooks.getCsrfToken?.();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      }
    }
    let payload: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(opts.body);
    }
    const inspect = (status: InspectorEntry['status'], body: string) =>
      hooks.onInspect({
        at: new Date().toISOString(),
        method: opts.method,
        path: opts.path,
        status,
        durationMs: Math.round(performance.now() - started),
        body: truncate(body),
      });

    let response: Response;
    try {
      response = await fetch(opts.path, {
        method: opts.method,
        headers,
        body: payload,
        signal,
        cache: 'no-store',
        credentials: hooks.cookieAuth ? 'include' : 'omit',
        redirect: 'error',
      });
    } catch {
      clearTimeout(timer);
      const timedOut = timeoutController.signal.aborted;
      const aborted = !timedOut && signal.aborted;
      if (aborted) {
        inspect('aborted', '');
        throw new DOMException('aborted', 'AbortError');
      }
      inspect(timedOut ? 'timeout' : 'network', '');
      throw new ApiError({
        status: 0,
        kind: timedOut ? 'timeout' : 'network',
        title: timedOut ? 'Hết thời gian chờ' : 'Lỗi mạng',
        detail: timedOut
          ? 'Máy chủ không phản hồi kịp. Kết quả của yêu cầu này CHƯA được xác nhận.'
          : 'Không kết nối được tới máy chủ.',
        network: !timedOut,
        timeout: timedOut,
      });
    }
    clearTimeout(timer);

    const replayed = response.headers.get('Idempotent-Replayed') === 'true';
    let text = '';
    if (response.status !== 204) {
      try {
        text = await response.text();
      } catch {
        if (signal.aborted && !timeoutController.signal.aborted) {
          throw new DOMException('aborted', 'AbortError');
        }
        text = '';
      }
    }
    inspect(
      response.status,
      opts.path.endsWith('/detail') || opts.path.endsWith('/published-source') ? '' : text,
    );

    if (response.ok) {
      if (response.status === 204 || text === '') {
        return {
          status: response.status,
          data: undefined as T,
          replayed,
          durationMs: Math.round(performance.now() - started),
        };
      }
      try {
        return {
          status: response.status,
          data: JSON.parse(text) as T,
          replayed,
          durationMs: Math.round(performance.now() - started),
        };
      } catch {
        throw new ApiError({
          status: response.status,
          kind: 'bad-response',
          title: 'Phản hồi không hợp lệ',
          detail: 'Máy chủ trả mã thành công nhưng nội dung không phải JSON.',
        });
      }
    }

    // Error path: problem+json when possible, otherwise generic.
    let kind = 'http-error';
    let title = `HTTP ${response.status}`;
    let detail = '';
    const fieldErrors: { pointer: string; detail: string }[] = [];
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        const p = parsed as Record<string, unknown>;
        kind = slugOf(p.type);
        if (typeof p.title === 'string') title = p.title;
        if (typeof p.detail === 'string') detail = p.detail;
        if (Array.isArray(p.errors)) {
          for (const e of p.errors) {
            if (e && typeof e === 'object') {
              const r = e as Record<string, unknown>;
              const pointer =
                typeof r.pointer === 'string'
                  ? r.pointer
                  : typeof r.parameter === 'string'
                    ? r.parameter
                    : '';
              if (typeof r.detail === 'string') fieldErrors.push({ pointer, detail: r.detail });
            }
          }
        }
      }
    } catch {
      detail = 'Máy chủ/proxy trả phản hồi không phải JSON.';
    }
    const apiError = new ApiError({
      status: response.status,
      kind,
      title,
      detail,
      fieldErrors,
      retryAfterMs: parseRetryAfter(response.headers.get('Retry-After')),
      allow: response.headers.get('Allow'),
    });
    if (!opts.anonymous && response.status === 401) hooks.onUnauthorized();
    throw apiError;
  }

  return {
    createLab: (body: CreateLabRequest, signal?: AbortSignal) =>
      request<CreateLabResponse>({ method: 'POST', path: '/v1/labs', body, signal }),
    getClasses: (signal?: AbortSignal) =>
      request<{ items: ClassSummary[] }>({ method: 'GET', path: '/v1/classes', signal }),
    createClass: (name: string) =>
      request<{ classId: number }>({ method: 'POST', path: '/v1/classes', body: { name } }),
    renameClass: (classId: number, name: string) =>
      request<void>({ method: 'PATCH', path: `/v1/classes/${classId}`, body: { name } }),
    getBearerRole: () =>
      request<{ role: unknown }>({ method: 'GET', path: '/v1/auth/bearer-role' }),
    getAccounts: (signal?: AbortSignal) =>
      request<{ items: AccountSummary[] }>({ method: 'GET', path: '/v1/accounts', signal }),
    updateAccount: (id: string, body: AccountUpdate) =>
      request<void>({ method: 'PATCH', path: `/v1/accounts/${encodeURIComponent(id)}`, body }),
    getMembers: (classId: number) =>
      request<{ items: ClassMember[] }>({ method: 'GET', path: `/v1/classes/${classId}/members` }),
    assignTa: (classId: number, taId: string) =>
      request<void>({ method: 'POST', path: `/v1/classes/${classId}/tas`, body: { taId } }),
    enrollStudent: (classId: number, studentId: string) =>
      request<void>({
        method: 'POST',
        path: `/v1/classes/${classId}/students/${encodeURIComponent(studentId)}`,
        body: {},
      }),
    removeStudent: (classId: number, studentId: string) =>
      request<void>({
        method: 'DELETE',
        path: `/v1/classes/${classId}/students/${encodeURIComponent(studentId)}`,
      }),
    getLabs: (signal?: AbortSignal) =>
      request<{ items: ListedLab[] }>({ method: 'GET', path: '/v1/labs', signal }),
    getWorkspace: (labId: number, signal?: AbortSignal) =>
      request<WorkspaceLab>({ method: 'GET', path: `/v1/labs/${labId}/workspace`, signal }),
    getHumanGate: (labId: number, signal?: AbortSignal) =>
      request<HumanGateSummary>({ method: 'GET', path: `/v1/labs/${labId}/human-gate`, signal }),
    freezeHumanGate: (labId: number) =>
      request<HumanGateSummary>({ method: 'POST', path: `/v1/labs/${labId}/human-gate`, body: {} }),
    getLab: (labId: number, signal?: AbortSignal) =>
      request<LabSummary>({ method: 'GET', path: `/v1/labs/${labId}`, signal }),
    submit: (labId: number, source: string, idempotencyKey: string, signal?: AbortSignal) =>
      request<SubmissionReceipt>({
        method: 'POST',
        path: `/v1/labs/${labId}/submissions`,
        body: { source },
        headers: { 'Idempotency-Key': idempotencyKey },
        signal,
      }),
    getSubmission: (submissionId: string, signal?: AbortSignal) =>
      request<StudentStatus>({ method: 'GET', path: `/v1/submissions/${submissionId}`, signal }),
    getSubmissionDetail: (id: string, signal?: AbortSignal) =>
      request<{ source: string }>({ method: 'GET', path: `/v1/submissions/${id}/detail`, signal }),
    getPublishedSource: (id: string, signal?: AbortSignal) =>
      request<{ source: string }>({
        method: 'GET',
        path: `/v1/submissions/${id}/published-source`,
        signal,
      }),
    retrySubmission: (id: string) =>
      request<void>({ method: 'POST', path: `/v1/submissions/${id}/retry`, body: {} }),
    getGroqCredentialSettings: (signal?: AbortSignal) =>
      request<{ accounts: string[]; currentAccount: string }>({
        method: 'GET',
        path: '/v1/operator/groq-credential',
        signal,
      }),
    replaceGroqCredential: (apiKey: string, account: string) =>
      request<void>({
        method: 'POST',
        path: '/v1/operator/groq-credential',
        body: { apiKey, account },
      }),
    getSubmissions: (labId: number, signal?: AbortSignal, offset = 0) =>
      request<{
        labId: number;
        classId: number;
        items: SubmissionListItem[];
        totals?: SubmissionTotals;
      }>({
        method: 'GET',
        path: `/v1/labs/${labId}/submissions?limit=100&offset=${offset}`,
        signal,
      }),
    getPublishedResult: (submissionId: string, signal?: AbortSignal) =>
      request<PublishedResult>({
        method: 'GET',
        path: `/v1/submissions/${submissionId}/result`,
        signal,
      }),
    getPublishedGrade: (submissionId: string, signal?: AbortSignal) =>
      request<PublishedGrade>({
        method: 'GET',
        path: `/v1/submissions/${submissionId}/published-grade`,
        signal,
      }),
    openAppeal: (submissionId: string, constraintId: string, reason: string) =>
      request<Appeal>({
        method: 'POST',
        path: `/v1/submissions/${submissionId}/appeals`,
        body: { constraintId, reason },
      }),
    getAppeals: (labId: number, signal?: AbortSignal) =>
      request<{ items: TaAppeal[] }>({ method: 'GET', path: `/v1/labs/${labId}/appeals`, signal }),
    decideAppeal: (appealId: string, decision: AppealOutcome, reason: string) =>
      request<Appeal>({
        method: 'POST',
        path: `/v1/appeals/${appealId}/decision`,
        body: { decision, reason },
      }),
    getReviews: (labId: number, signal?: AbortSignal) =>
      request<ReviewList>({ method: 'GET', path: `/v1/labs/${labId}/reviews`, signal }),
    decide: (reviewId: string, body: DecisionRequest, signal?: AbortSignal) =>
      request<void>({
        method: 'POST',
        path: `/v1/reviews/${reviewId}/decision`,
        body,
        signal,
      }),
    publish: (labId: number, signal?: AbortSignal) =>
      request<Publication>({
        method: 'POST',
        path: `/v1/labs/${labId}/publish`,
        body: {},
        signal,
      }),
    /** Auth probe on a real route with a known-absent ID (see contract). Never mutates. */
    probe: (signal?: AbortSignal) =>
      request<LabSummary>({ method: 'GET', path: '/v1/labs/999999', signal, timeoutMs: 12_000 }),
    getVersion: (signal?: AbortSignal) =>
      request<VersionInfo>({ method: 'GET', path: '/version', signal, anonymous: true }),
  };
}

export type ApiClient = ReturnType<typeof createClient>;

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

const englishErrors: Record<string, string> = {
  timeout: 'The server did not respond in time. The request outcome is unconfirmed.',
  network: 'Could not reach the server. Check your connection and try again.',
  'authentication-required': 'Your session is no longer valid. Sign in again.',
  forbidden: 'Your account does not have permission for this action.',
  'not-found': 'The resource is unavailable or outside your access.',
  'deadline-not-reached': 'The lab deadline has not passed.',
  'judging-pending': 'Some submissions are still being judged.',
  'reviews-pending': 'Some reviews still need a TA decision.',
  'workflow-conflict': 'The workflow state changed. Refresh before trying again.',
  'payload-too-large': 'The request is too large. Reduce its size and try again.',
  'unsupported-media-type': 'The request content type is not supported.',
  'publication-unavailable': 'The service is temporarily unavailable. Try again shortly.',
  validation: 'Some of the submitted values are invalid.',
  'invalid-json': 'The request contains invalid JSON.',
  'method-not-allowed': 'This request method is not allowed.',
  internal: 'The server encountered an internal error.',
};

/** Branches on status/type, never on prose. */
export function describeError(error: unknown, english = false): string {
  if (english) {
    if (!(error instanceof ApiError)) return 'An unexpected error occurred.';
    return (
      englishErrors[error.kind] ??
      (error.status ? `Request failed (HTTP ${error.status}).` : 'The request failed.')
    );
  }
  if (!(error instanceof ApiError)) return 'Lỗi không xác định.';
  switch (error.kind) {
    case 'timeout':
      return error.detail;
    case 'network':
      return 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.';
    case 'authentication-required':
      return 'Token không hợp lệ hoặc đã bị từ chối (401). Hãy nhập lại token.';
    case 'forbidden':
      return 'Tài khoản này không có quyền thực hiện thao tác (403).';
    case 'not-found':
      return 'Không tìm thấy tài nguyên, hoặc tài khoản không được phép xem (404).';
    case 'deadline-not-reached':
      return 'Chưa tới deadline của lab theo đồng hồ server (409 · deadline-not-reached).';
    case 'judging-pending':
      return 'Còn bài nộp đang được chấm (409 · judging-pending).';
    case 'reviews-pending':
      return 'Còn review chưa được TA quyết định (409 · reviews-pending).';
    case 'workflow-conflict':
      return 'Trạng thái workflow đã đổi (review cũ, bài bị thay thế, nộp muộn, trùng idempotency key hoặc lab đã công bố) — 409.';
    case 'payload-too-large':
      return 'Nội dung gửi quá lớn (413). Hãy rút gọn.';
    case 'unsupported-media-type':
      return 'Sai kiểu nội dung (415) — lỗi client.';
    case 'publication-unavailable':
      return 'Dịch vụ tạm thời chưa sẵn sàng (503). Thử lại sau giây lát.';
    case 'validation':
    case 'invalid-json':
      return 'Dữ liệu gửi lên không hợp lệ (400).';
    case 'method-not-allowed':
      return `Sai method (405)${error.allow ? ` — server cho phép: ${error.allow}` : ''}. Đây là lỗi client.`;
    case 'internal':
      return 'Máy chủ gặp lỗi nội bộ (500).';
    default:
      return error.status
        ? `Máy chủ trả HTTP ${error.status}.${error.detail ? ` ${error.detail}` : ''}`
        : error.detail || 'Lỗi không xác định.';
  }
}
