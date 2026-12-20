import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { WorkflowRepository } from "./db/workflow-repository.ts";
import { WorkflowError } from "./queue/types.ts";
import type { ReviewDecision } from "./queue/types.ts";
import { Problem, problems } from "./problem.ts";
import type { FieldError } from "./problem.ts";
import type { Principal, PublicationRepository } from "./repository.ts";
import { PersistentAuthenticator, requireSameOrigin } from "./auth.ts";
import { AppealsRepository } from "./db/appeals.ts";
import { observerAuthorized, type Operations } from "./observability.ts";
import {
  readGroqCredential,
  replaceGroqCredential,
  validGroqKey,
} from "./worker/groq-credential.ts";

export interface AppOptions {
  repository: PublicationRepository;
  authenticate: (request: IncomingMessage) => Principal | undefined;
  clock?: () => Date;
  sessionAuthenticator?: PersistentAuthenticator;
  operations?: Operations;
  observerToken?: string;
  groqCredential?: {
    path: string;
    operatorId: string;
    accounts: readonly string[];
  };
}

const securityHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function sendProblem(
  res: ServerResponse,
  problem: Problem,
  instance: string,
  allowedMethod = "POST",
): void {
  const [status, title, defaultDetail] = problems[problem.kind];
  const detail = problem.detail ?? defaultDetail;
  const extra: Record<string, string> = {};
  if (status === 401) extra["WWW-Authenticate"] = 'Bearer realm="leetkob"';
  if (status === 405) extra.Allow = allowedMethod;
  if (status === 503) extra["Retry-After"] = "1";
  if (status === 429) extra["Retry-After"] = "5";
  res.writeHead(status, {
    ...securityHeaders,
    ...extra,
    "Content-Type": "application/problem+json",
  });
  res.end(
    JSON.stringify({
      type: `https://leetkob.example/problems/${problem.kind}`,
      title,
      status,
      detail,
      instance,
      ...(problem.errors ? { errors: problem.errors } : {}),
    }),
  );
}

async function readObject(
  request: IncomingMessage,
  url: URL,
  maxBytes = 4096,
): Promise<Record<string, unknown>> {
  const contentType = request.headers["content-type"] ?? "";
  const encoding = request.headers["content-encoding"];
  if (
    !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(
      contentType,
    ) ||
    (encoding !== undefined && encoding.toLowerCase() !== "identity")
  ) {
    throw new Problem("unsupported-media-type");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += bytes.byteLength;
    if (size > maxBytes)
      throw new Problem(
        "payload-too-large",
        undefined,
        `The request body exceeds ${maxBytes} bytes.`,
      );
    chunks.push(bytes);
  }
  let body: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks),
    );
    body = JSON.parse(text);
  } catch {
    throw new Problem("invalid-json");
  }
  const errors: FieldError[] = [];
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    errors.push({ pointer: "", detail: "must be a JSON object" });
  }
  for (const parameter of new Set(url.searchParams.keys())) {
    errors.push({ parameter, detail: "query parameters are not supported" });
  }
  if (errors.length) throw new Problem("validation", errors);
  return body as Record<string, unknown>;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    ...securityHeaders,
    ...headers,
    "Content-Type": "application/json",
  });
  res.end(JSON.stringify(body));
}

function workflow(repository: PublicationRepository): WorkflowRepository {
  if (!(repository instanceof WorkflowRepository))
    throw new Problem("not-found");
  return repository;
}

function labInput(body: Record<string, unknown>) {
  const errors: FieldError[] = [];
  const classId = body.classId;
  const statement = body.statement;
  const deadline = body.deadline;
  const tests = body.tests;
  const constraints = body.constraints;
  if (!Number.isSafeInteger(classId) || (classId as number) < 1)
    errors.push({ pointer: "/classId", detail: "must be a positive integer" });
  if (typeof statement !== "string")
    errors.push({ pointer: "/statement", detail: "must be a string" });
  if (typeof deadline !== "string")
    errors.push({ pointer: "/deadline", detail: "must be an ISO timestamp" });
  if (!Array.isArray(tests))
    errors.push({ pointer: "/tests", detail: "must be an array" });
  if (!Array.isArray(constraints))
    errors.push({ pointer: "/constraints", detail: "must be an array" });
  if (errors.length || !Array.isArray(tests) || !Array.isArray(constraints))
    throw new Problem("validation", errors);

  const parsedTests = tests.map((item, index) => {
    if (
      item === null ||
      typeof item !== "object" ||
      typeof item.input !== "string" ||
      typeof item.expectedOutput !== "string"
    )
      throw new Problem("validation", [
        {
          pointer: `/tests/${index}`,
          detail: "must contain string input and expectedOutput",
        },
      ]);
    return { input: item.input, expectedOutput: item.expectedOutput };
  });
  const parsedConstraints = constraints.map((item, index) => {
    if (
      item === null ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      typeof item.text !== "string" ||
      !Number.isInteger(item.deductionTenths)
    )
      throw new Problem("validation", [
        {
          pointer: `/constraints/${index}`,
          detail: "must contain id, text and integer deductionTenths",
        },
      ]);
    return {
      id: item.id,
      text: item.text,
      deductionTenths: item.deductionTenths,
    };
  });
  return {
    classId: classId as number,
    statement: statement as string,
    deadline: deadline as string,
    tests: parsedTests,
    constraints: parsedConstraints,
  };
}

function submissionInput(
  request: IncomingMessage,
  body: Record<string, unknown>,
) {
  if (typeof body.source !== "string")
    throw new Problem("validation", [
      { pointer: "/source", detail: "must be a string" },
    ]);
  const header = request.headers["idempotency-key"];
  if (Array.isArray(header))
    throw new Problem("validation", [
      { parameter: "Idempotency-Key", detail: "must occur once" },
    ]);
  return { source: body.source, ...(header ? { idempotencyKey: header } : {}) };
}

function reviewDecisionInput(body: Record<string, unknown>): ReviewDecision {
  const errors: FieldError[] = [];
  const decision = body.decision;
  const evidence = body.evidence;
  const reason = body.reason;
  const expectedVersion = body.expectedVersion;
  if (decision !== "pass" && decision !== "violation")
    errors.push({ pointer: "/decision", detail: "must be pass or violation" });
  if (!Array.isArray(evidence))
    errors.push({ pointer: "/evidence", detail: "must be an array" });
  if (typeof reason !== "string")
    errors.push({ pointer: "/reason", detail: "must be a string" });
  if (!Number.isSafeInteger(expectedVersion) || (expectedVersion as number) < 0)
    errors.push({
      pointer: "/expectedVersion",
      detail: "must be a nonnegative integer",
    });
  if (errors.length || !Array.isArray(evidence))
    throw new Problem("validation", errors);
  const parsedEvidence = evidence.map((line, index) => {
    if (
      line === null ||
      typeof line !== "object" ||
      !Number.isSafeInteger(line.line) ||
      line.line < 1 ||
      typeof line.text !== "string"
    )
      throw new Problem("validation", [
        {
          pointer: `/evidence/${index}`,
          detail: "must contain a positive line number and text",
        },
      ]);
    return { line: line.line, text: line.text };
  });
  return {
    decision: decision as ReviewDecision["decision"],
    evidence: parsedEvidence,
    reason: reason as string,
    expectedVersion: expectedVersion as number,
  };
}

function asProblem(error: unknown): Problem {
  if (error instanceof Problem) return error;
  if (error instanceof WorkflowError)
    return error.code === "invalid-input"
      ? new Problem("validation")
      : new Problem("workflow-conflict");
  return new Problem("internal");
}

export function createApp(options: AppOptions): Server {
  return createServer((request, response) => {
    let instance = "/v1";
    let allowedMethod = "POST";
    const requestStarted = Date.now();
    let observedSubmissionId: string | undefined;
    if (options.operations)
      response.once("finish", () => {
        options.operations?.record({
          stage: "http.response",
          service: "api",
          at: Date.now(),
          submissionId: observedSubmissionId,
          durationMs: Date.now() - requestStarted,
          httpStatus: response.statusCode,
        });
      });
    async function handle(): Promise<void> {
      const target = request.url ?? "/";
      const queryStart = target.indexOf("?");
      const rawPath = queryStart === -1 ? target : target.slice(0, queryStart);
      if (rawPath === "/v1/auth/bearer-role") {
        instance = rawPath;
        allowedMethod = "GET";
        if (request.method !== "GET") throw new Problem("method-not-allowed");
        const principal =
          request.headers.authorization && options.authenticate(request);
        if (!principal) throw new Problem("authentication-required");
        sendJson(response, 200, { role: principal.role });
        return;
      }
      if (rawPath === "/v1/operator/groq-credential") {
        instance = rawPath;
        allowedMethod = "GET, POST";
        const config = options.groqCredential;
        if (!config) throw new Problem("not-found");
        const now = (options.clock ?? (() => new Date()))().getTime();
        const auth = options.sessionAuthenticator;
        const identity = auth?.authenticate(request, now);
        if (!auth || !identity || request.headers.authorization)
          throw new Problem("authentication-required");
        if (
          identity.principal.role !== "admin" ||
          identity.principal.id !== config.operatorId ||
          auth.me(identity).demo
        )
          throw new Problem(
            "forbidden",
            undefined,
            "This account cannot manage provider credentials.",
          );
        if (request.method === "GET") {
          sendJson(response, 200, {
            accounts: config.accounts,
            currentAccount:
              readGroqCredential(config.path, config.accounts)?.account ??
              "default",
          });
          return;
        }
        if (request.method !== "POST") throw new Problem("method-not-allowed");
        auth.requireCsrf(request, identity);
        if (!auth.recentlySignedIn(identity, now))
          throw new Problem(
            "forbidden",
            undefined,
            "Sign in again before changing the provider credential.",
          );
        const { apiKey, account } = await readObject(
          request,
          new URL(target, "http://localhost"),
          512,
        );
        if (!validGroqKey(apiKey))
          throw new Problem("validation", [
            { pointer: "/apiKey", detail: "Invalid Groq key format." },
          ]);
        if (typeof account !== "string" || !config.accounts.includes(account))
          throw new Problem("validation", [
            {
              pointer: "/account",
              detail: "Quota account is not operator-approved.",
            },
          ]);
        const writeTime = (options.clock ?? (() => new Date()))().getTime();
        const active = auth.authenticate(request, writeTime);
        if (
          !active ||
          active.principal.role !== "admin" ||
          active.principal.id !== config.operatorId ||
          !auth.recentlySignedIn(active, writeTime)
        )
          throw new Problem("authentication-required");
        auth.requireCsrf(request, active);
        if (
          !replaceGroqCredential(config.path, apiKey, account, config.accounts)
        )
          throw new Problem("validation", [
            {
              pointer: "/account",
              detail:
                "A key already assigned to another quota account cannot be moved.",
            },
          ]);
        response.writeHead(204, securityHeaders);
        response.end();
        return;
      }
      const trace = /^\/v1\/ops\/traces\/([0-9a-f-]{36})$/.exec(rawPath);
      if (rawPath === "/v1/ops/metrics" || trace) {
        const operations = options.operations;
        if (!operations) throw new Problem("not-found");
        const session =
          !request.headers.authorization &&
          options.sessionAuthenticator?.authenticate(request, Date.now());
        const adminSession =
          session &&
          session.principal.role === "admin" &&
          !options.sessionAuthenticator?.me(session).demo;
        if (!adminSession && !options.observerToken)
          throw new Problem("not-found");
        if (
          !adminSession &&
          !(
            options.observerToken &&
            observerAuthorized(
              request.headers.authorization,
              options.observerToken,
            )
          )
        )
          throw new Problem("authentication-required");
        allowedMethod = "GET";
        if (request.method !== "GET") throw new Problem("method-not-allowed");
        const params = new URL(target, "http://localhost").searchParams;
        const labId = params.has("labId")
          ? Number(params.get("labId"))
          : undefined;
        if (labId !== undefined && (!Number.isSafeInteger(labId) || labId < 1))
          throw new Problem("validation");
        sendJson(
          response,
          200,
          trace
            ? operations.trace(trace[1]!)
            : operations.snapshot(Date.now(), labId),
        );
        return;
      }
      const publish = /^\/v1\/labs\/([1-9][0-9]*)\/publish$/.exec(rawPath);
      const submission = /^\/v1\/labs\/([1-9][0-9]*)\/submissions$/.exec(
        rawPath,
      );
      const reviews = /^\/v1\/labs\/([1-9][0-9]*)\/reviews$/.exec(rawPath);
      const lab = /^\/v1\/labs\/([1-9][0-9]*)$/.exec(rawPath);
      const labWorkspace = /^\/v1\/labs\/([1-9][0-9]*)\/workspace$/.exec(
        rawPath,
      );
      const status = /^\/v1\/submissions\/([0-9a-f-]{36})$/.exec(rawPath);
      const publishedResult =
        /^\/v1\/submissions\/([0-9a-f-]{36})\/result$/.exec(rawPath);
      const studentAppeal =
        /^\/v1\/submissions\/([0-9a-f-]{36})\/(published-grade|published-source|appeals)$/.exec(
          rawPath,
        );
      const appealDecision = /^\/v1\/appeals\/([0-9a-f-]{36})\/decision$/.exec(
        rawPath,
      );
      const labAppeals = /^\/v1\/labs\/([1-9][0-9]*)\/appeals$/.exec(rawPath);
      const reviewDecision = /^\/v1\/reviews\/([0-9a-f-]{36})\/decision$/.exec(
        rawPath,
      );
      const submissionDetail =
        /^\/v1\/submissions\/([0-9a-f-]{36})\/detail$/.exec(rawPath);
      const submissionRetry =
        /^\/v1\/submissions\/([0-9a-f-]{36})\/retry$/.exec(rawPath);
      const classes = rawPath === "/v1/classes";
      const classRoute = /^\/v1\/classes\/([1-9][0-9]*)$/.exec(rawPath);
      const members = /^\/v1\/classes\/([1-9][0-9]*)\/members$/.exec(rawPath);
      const taAssignment = /^\/v1\/classes\/([1-9][0-9]*)\/tas$/.exec(rawPath);
      const enrollment =
        /^\/v1\/classes\/([1-9][0-9]*)\/students\/([^/]+)$/.exec(rawPath);
      const labVerdicts = /^\/v1\/labs\/([1-9][0-9]*)\/verdicts$/.exec(rawPath);
      const humanGate = /^\/v1\/labs\/([1-9][0-9]*)\/human-gate$/.exec(rawPath);
      const quota = /^\/v1\/labs\/([1-9][0-9]*)\/quota$/.exec(rawPath);
      const accounts = rawPath === "/v1/accounts";
      const account = /^\/v1\/accounts\/([^/]+)$/.exec(rawPath);
      const isCreateLab = rawPath === "/v1/labs";
      const authRoute =
        /^\/v1\/auth\/(login|logout|me|csrf|change-password|register)$/.exec(
          rawPath,
        );
      const route =
        publish ??
        submission ??
        reviews ??
        lab ??
        labWorkspace ??
        labVerdicts ??
        humanGate ??
        labAppeals ??
        quota;
      const labId = Number(route?.[1]);
      if (
        (!route &&
          !authRoute &&
          !status &&
          !publishedResult &&
          !studentAppeal &&
          !appealDecision &&
          !reviewDecision &&
          !submissionDetail &&
          !submissionRetry &&
          !classes &&
          !classRoute &&
          !members &&
          !taAssignment &&
          !enrollment &&
          !accounts &&
          !account &&
          !quota &&
          !labWorkspace &&
          !isCreateLab) ||
        (route && !Number.isSafeInteger(labId))
      )
        throw new Problem("not-found");
      const expectedMethod =
        appealDecision || submissionRetry || studentAppeal?.[2] === "appeals"
          ? "POST"
          : authRoute?.[1] === "me"
            ? "GET"
            : enrollment && request.method === "DELETE"
              ? "DELETE"
              : (classRoute || account) && request.method === "PATCH"
                ? "PATCH"
                : publish ||
                    (submission && request.method === "POST") ||
                    reviewDecision ||
                    (isCreateLab && request.method === "POST") ||
                    authRoute ||
                    (classes && request.method === "POST") ||
                    taAssignment ||
                    enrollment ||
                    (humanGate && request.method === "POST")
                  ? "POST"
                  : "GET";
      allowedMethod = expectedMethod;
      instance =
        studentAppeal || appealDecision || labAppeals || submissionRetry
          ? rawPath
          : publish
            ? `/v1/labs/${labId}/publish`
            : authRoute
              ? `/v1/auth/${authRoute[1]}`
              : submission
                ? `/v1/labs/${labId}/submissions`
                : reviews
                  ? `/v1/labs/${labId}/reviews`
                  : lab
                    ? `/v1/labs/${labId}`
                    : reviewDecision
                      ? `/v1/reviews/${reviewDecision[1]}/decision`
                      : publishedResult
                        ? `/v1/submissions/${publishedResult[1]}/result`
                        : status
                          ? `/v1/submissions/${status[1]}`
                          : submissionDetail
                            ? `/v1/submissions/${submissionDetail[1]}/detail`
                            : account
                              ? `/v1/accounts/${account[1]}`
                              : accounts
                                ? "/v1/accounts"
                                : classes
                                  ? "/v1/classes"
                                  : classRoute
                                    ? `/v1/classes/${classRoute[1]}`
                                    : members
                                      ? `/v1/classes/${members[1]}/members`
                                      : taAssignment
                                        ? `/v1/classes/${taAssignment[1]}/tas`
                                        : enrollment
                                          ? `/v1/classes/${enrollment[1]}/students/${enrollment[2]}`
                                          : labWorkspace
                                            ? `/v1/labs/${labId}/workspace`
                                            : labVerdicts
                                              ? `/v1/labs/${labId}/verdicts`
                                              : humanGate
                                                ? `/v1/labs/${labId}/human-gate`
                                                : quota
                                                  ? `/v1/labs/${labId}/quota`
                                                  : "/v1/labs";
      const url = new URL(target, "http://localhost");
      if (request.method !== expectedMethod)
        throw new Problem("method-not-allowed");
      const now = (options.clock ?? (() => new Date()))();
      const sessionIdentity = options.sessionAuthenticator?.authenticate(
        request,
        now.getTime(),
      );
      if (authRoute) {
        const auth = options.sessionAuthenticator;
        if (!auth) throw new Problem("not-found");
        if (request.headers.authorization && sessionIdentity) {
          const bearer = options.authenticate(request);
          if (!bearer || bearer.id !== sessionIdentity.principal.id)
            throw new Problem("authentication-required");
        }
        const action = authRoute[1]!;
        if (action === "login") {
          requireSameOrigin(request);
          const body = await readObject(
            request,
            new URL(target, "http://localhost"),
          );
          const result = auth.login(
            { username: body.username, password: body.password },
            now.getTime(),
          );
          sendJson(
            response,
            200,
            { ...result.account, csrfToken: result.session.csrfToken },
            { "Set-Cookie": auth.cookieHeader(result.session.token) },
          );
          return;
        }
        if (action === "register") {
          requireSameOrigin(request);
          const body = await readObject(
            request,
            new URL(target, "http://localhost"),
          );
          sendJson(
            response,
            201,
            auth.register(
              {
                username: body.username,
                password: body.password,
                displayName: body.displayName,
              },
              now.getTime(),
            ),
          );
          return;
        }
        if (!sessionIdentity) throw new Problem("authentication-required");
        if (action === "me") {
          sendJson(response, 200, auth.me(sessionIdentity));
          return;
        }
        if (action === "csrf") {
          requireSameOrigin(request);
          sendJson(
            response,
            200,
            auth.refreshCsrf(sessionIdentity, now.getTime()),
          );
          return;
        }
        auth.requireCsrf(request, sessionIdentity);
        if (action === "logout") {
          response.writeHead(204, {
            ...securityHeaders,
            "Set-Cookie": auth.logout(sessionIdentity.sessionId, now.getTime()),
          });
          response.end();
          return;
        }
        if (action === "change-password") {
          const body = await readObject(
            request,
            new URL(target, "http://localhost"),
          );
          const session = auth.changePassword(
            sessionIdentity,
            {
              currentPassword: body.currentPassword,
              newPassword: body.newPassword,
            },
            now.getTime(),
          );
          sendJson(
            response,
            200,
            { status: "password-changed", csrfToken: session.csrfToken },
            { "Set-Cookie": auth.cookieHeader(session.token) },
          );
          return;
        }
        throw new Problem("not-found");
      }
      const bearerPrincipal = options.authenticate(request);
      if (
        request.headers.authorization &&
        sessionIdentity &&
        (!bearerPrincipal ||
          bearerPrincipal.id !== sessionIdentity.principal.id)
      )
        throw new Problem("authentication-required");
      const authenticated = sessionIdentity?.principal ?? bearerPrincipal;
      if (!authenticated) throw new Problem("authentication-required");
      const cookieAuthenticated = Boolean(
        sessionIdentity && !request.headers.authorization,
      );
      if (cookieAuthenticated && request.method !== "GET")
        options.sessionAuthenticator?.requireCsrf(request, sessionIdentity!);
      const principal: Principal = authenticated;
      if (publish) {
        if (principal.role !== "ta") throw new Problem("forbidden");
        options.repository.assertAccess(labId, principal);
        await readObject(request, url);
        const result = options.repository.publish(
          labId,
          principal,
          (options.clock ?? (() => new Date()))(),
        );
        response.writeHead(200, {
          ...securityHeaders,
          "Content-Type": "application/json",
          ...(result.replayed ? { "Idempotent-Replayed": "true" } : {}),
        });
        response.end(result.receipt);
        return;
      }

      const repository = workflow(options.repository);
      if (studentAppeal || appealDecision || labAppeals) {
        const appeals = new AppealsRepository(repository.db);
        if (studentAppeal && principal.role !== "student")
          throw new Problem("forbidden");
        if (!studentAppeal && principal.role !== "ta")
          throw new Problem("forbidden");
        if (labAppeals) sendJson(response, 200, appeals.list(principal, labId));
        else if (appealDecision) {
          const body = await readObject(request, url);
          sendJson(
            response,
            200,
            appeals.decide(principal, appealDecision[1]!, body, now.getTime()),
          );
        } else if (studentAppeal?.[2] === "published-grade") {
          sendJson(response, 200, appeals.grade(principal, studentAppeal[1]!));
        } else if (studentAppeal?.[2] === "published-source") {
          sendJson(
            response,
            200,
            appeals.publishedSource(principal, studentAppeal[1]!),
          );
        } else {
          const body = await readObject(request, url);
          const result = appeals.open(
            principal,
            studentAppeal![1]!,
            body,
            now.getTime(),
          );
          sendJson(response, result.created ? 201 : 200, result.appeal);
        }
        return;
      }
      if (accounts || account) {
        if (principal.role !== "admin") throw new Problem("forbidden");
        if (accounts) {
          sendJson(response, 200, {
            items: repository.listAccounts(principal),
          });
          return;
        }
        if (request.method === "GET") {
          const item = repository
            .listAccounts(principal)
            .find((entry) => entry.id === decodeURIComponent(account![1]!));
          if (!item) throw new Problem("not-found");
          sendJson(response, 200, item);
          return;
        }
        const body = await readObject(request, url);
        repository.updateAccount(
          principal,
          decodeURIComponent(account![1]!),
          {
            ...(typeof body.role === "string"
              ? { role: body.role as Principal["role"] }
              : {}),
            ...(typeof body.displayName === "string"
              ? { displayName: body.displayName }
              : {}),
            ...(typeof body.disabled === "boolean"
              ? { disabled: body.disabled }
              : {}),
          },
          now.getTime(),
        );
        response.writeHead(204, securityHeaders);
        response.end();
        return;
      }
      if (classes || classRoute || members || taAssignment || enrollment) {
        const classId = Number(
          (classRoute ?? members ?? taAssignment ?? enrollment)?.[1],
        );
        if (classes && request.method === "GET") {
          sendJson(response, 200, { items: repository.listClasses(principal) });
          return;
        }
        if (classes) {
          if (principal.role !== "admin") throw new Problem("forbidden");
          const body = await readObject(request, url);
          if (typeof body.name !== "string") throw new Problem("validation");
          sendJson(response, 201, {
            classId: repository.createClass(principal, body.name),
          });
          return;
        }
        if (members) {
          sendJson(response, 200, {
            items: repository.listMembers(principal, classId),
          });
          return;
        }
        if (taAssignment) {
          const body = await readObject(request, url);
          if (typeof body.taId !== "string") throw new Problem("validation");
          repository.assignTa(principal, classId, body.taId);
          response.writeHead(204, securityHeaders);
          response.end();
          return;
        }
        if (enrollment) {
          const studentId = decodeURIComponent(enrollment[2]!);
          if (request.method === "DELETE")
            repository.removeStudent(principal, classId, studentId);
          else repository.enrollStudent(principal, classId, studentId);
          response.writeHead(204, securityHeaders);
          response.end();
          return;
        }
        if (request.method === "PATCH") {
          const body = await readObject(request, url);
          if (typeof body.name !== "string") throw new Problem("validation");
          repository.renameClass(principal, classId, body.name);
          response.writeHead(204, securityHeaders);
          response.end();
          return;
        }
        sendJson(response, 200, repository.getClass(principal, classId));
        return;
      }
      if (labVerdicts) {
        if (principal.role !== "ta") throw new Problem("forbidden");
        sendJson(response, 200, repository.getAllVerdicts(principal, labId));
        return;
      }
      if (humanGate) {
        if (principal.role !== "ta") throw new Problem("forbidden");
        if (request.method === "POST") {
          await readObject(request, url);
          repository.getAllVerdicts(principal, labId);
          repository.finalizeHumanGateSample(labId, now.getTime());
        }
        sendJson(response, 200, repository.humanGateSummary(principal, labId));
        return;
      }
      if (quota) {
        if (principal.role !== "ta") throw new Problem("forbidden");
        sendJson(response, 200, repository.quotaSummary(principal, labId));
        return;
      }
      if (submissionDetail) {
        if (principal.role !== "ta") throw new Problem("forbidden");
        sendJson(
          response,
          200,
          repository.getSubmissionForTa(principal, submissionDetail[1]!),
        );
        return;
      }
      if (submissionRetry) {
        await readObject(request, url);
        repository.retryFailedSubmission(
          principal,
          submissionRetry[1]!,
          now.getTime(),
        );
        response.writeHead(204, securityHeaders);
        response.end();
        return;
      }
      if (labWorkspace) {
        sendJson(response, 200, repository.getLab(principal, labId));
        return;
      }
      if (
        (reviewDecision ||
          (isCreateLab && request.method === "POST") ||
          lab ||
          reviews) &&
        principal.role !== "ta"
      )
        throw new Problem("forbidden");
      if (
        (status ||
          publishedResult ||
          (submission && request.method === "POST")) &&
        principal.role !== "student"
      )
        throw new Problem("forbidden");
      if (reviewDecision) {
        repository.reviewConstraint(
          principal,
          reviewDecision[1]!,
          reviewDecisionInput(await readObject(request, url)),
          (options.clock ?? (() => new Date()))().getTime(),
        );
        response.writeHead(204, securityHeaders);
        response.end();
        return;
      }
      if (isCreateLab) {
        if (request.method === "GET") {
          sendJson(response, 200, { items: repository.listLabs(principal) });
          return;
        }
        const created = repository.createLab(
          principal,
          labInput(await readObject(request, url, 512 * 1024)),
        );
        sendJson(response, 201, { labId: created });
        return;
      }
      if (submission) {
        if (request.method === "GET") {
          const limit = Number(url.searchParams.get("limit") ?? "50");
          const offset = Number(url.searchParams.get("offset") ?? "0");
          if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 100 ||
            !Number.isInteger(offset) ||
            offset < 0
          )
            throw new Problem("validation");
          sendJson(
            response,
            200,
            repository.listSubmissions(principal, labId, limit, offset),
          );
          return;
        }
        const receipt = repository.submit(
          principal,
          labId,
          submissionInput(request, await readObject(request, url, 524_288)),
          (options.clock ?? (() => new Date()))().getTime(),
        );
        observedSubmissionId = receipt.submissionId;
        sendJson(response, 202, receipt);
        return;
      }
      if (status) {
        const result = repository.getSubmissionForStudent(
          principal,
          status[1]!,
        );
        sendJson(response, 200, {
          submissionId: result.submissionId,
          status: result.status,
          judgeVerdict: result.judgeVerdict,
          testVerdicts: result.testVerdicts,
          createdAt: result.createdAt,
        });
        return;
      }
      if (publishedResult) {
        sendJson(
          response,
          200,
          repository.getPublishedResultForStudent(
            principal,
            publishedResult[1]!,
          ),
        );
        return;
      }
      if (lab) {
        sendJson(response, 200, repository.getLabForTa(principal, labId));
        return;
      }
      sendJson(response, 200, repository.getReviewQueue(principal, labId));
    }
    void handle().catch((error: unknown) => {
      sendProblem(response, asProblem(error), instance, allowedMethod);
    });
  });
}
