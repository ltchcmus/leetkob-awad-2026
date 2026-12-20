# LeeTKOB v1.0 — Task and AI Assistance Log

## G4 — verified session-client slice (2 December 2026)

- **Changed:** the frontend client now supports cookie-authenticated requests
  with `credentials: include` and attaches the server-issued CSRF value to
  mutations. The connect screen offers username/password login while retaining
  the bearer-token console workflow as a separate legacy option.
- **Rejected/limited:** eager `/auth/me` recovery was removed after it broke
  the no-hidden-request legacy-console regression. A full reload recovery flow,
  role workspace conversion, and the remaining Admin/TA/Student UX work remain
  for the next approved slice.
- **Evidence:** frontend typecheck, lint, Prettier check, Vitest 22/22 and
  production build passed after preserving the legacy `Mở workspace` flow.

## G3 — Product APIs, authorization, and frontend contract handoff (2 December 2026)

- **Changed:** added repository-backed scoped APIs for account inventory/status
  updates, classes and memberships, labs, submissions, TA source/verdict data,
  and read-only Human Gate summaries. New routes reuse the G2 session/bearer
  authentication path, so cookie mutations retain CSRF enforcement.
- **Decision:** no migration 012 was needed: required state already exists in
  migrations 001–011. Credential hashes, salts, sessions, seeds and sample
  fingerprints remain absent from product responses.
- **Rejected:** public enrollment, client-selected sampling, and password
  provisioning were not introduced. Account credential creation remains the
  registration/operator flow rather than a new privileged UI shortcut.
- **Evidence:** `test/product-api.test.ts` initially failed because the
  create-lab TA guard rejected `GET /v1/labs` for students (403); the guard was
  constrained to POST and the test then passed. Restoring the original
  TA-only compact `GET /labs/{id}` contract fixed three PA3/startup regressions;
  student workspace detail uses its additive route instead. Final evidence:
  targeted API/auth/Human Gate tests 30/30; `npm test` 226/226; backend lint,
  format check, typecheck and diff check passed; frontend lint, format,
  typecheck, Vitest 22/22 and production build passed.
- **G3 completion evidence:** HTTP testing now reuses the frozen 115-verdict
  fixture and verifies exact original/pass/violation/unsure/sample/review counts
  (115/100/10/5/10/25), 90 non-sampled passes, private seed handling, foreign
  TA and student denial, and progress after 24 valid reviews without rerolling.

## Project information

Project: LeeTKOB
Release: Initial PA#2 implementation
Repository: https://github.com/ltchcmus/leetkob-awad-2026

## Documentation

- [Project provenance](docs/provenance.md)
- [Agent rules](AGENTS.md)
- [Permissions](docs/permissions.md)

This task log records the team activities, implementation decisions, CI configuration, regression fixes and release verification for PA#2.

## Team responsibilities

| Member            | Student ID | Responsibilities                                                                           |
| ----------------- | ---------- | ------------------------------------------------------------------------------------------ |
| Le Thanh Cong     | 23120222   | Infrastructure, CI, release tag, final Gitleaks scan and submission ZIP verification       |
| Nguyen Hung Thinh | 23120200   | SQLite transactions and persistence, baseline Gitleaks scan, access-lock regression repair |
| Nguyen Phuc Hau   | 23120252   | HTTP contract, authentication, tests, coverage and self-assessment                         |

## 2026-11-08 — Initial project configuration

**Owner:** Le Thanh Cong — 23120222

**Tool:** Windows 11, PowerShell, Git, Node.js, npm, VS Code and ChatGPT.

**Asked for:**

Prepare the initial project configuration, establish the required development environment and organize project documentation for team development.

**Kept:**

- Node.js 24.11.0 as required by the project.
- Supplied dependency versions from package-lock.json.
- TypeScript and ESLint configuration.
- Four agent rule sections: Stack, Commands, Conventions and Never.
- Empty values for environment variables in .env.example.
- Organized reference materials during initial project configuration.

**Changed:**

- Created the pa2/cong-bootstrap working branch.
- Added project configuration files.
- Established the project documentation structure.
- Added source attribution in docs/provenance.md.
- Defined team responsibilities and permission boundaries.
- Initially recorded A03, A06 and A07 references in AGENTS.md. Current agent rules now link to PR #8, PR #12 and contract tests.
- Established the root-level PA#2 task log.

**Rejected:**

No additional implementation proposal was rejected during this task.

**Validation:**

- Node.js version: v24.11.0.
- npm.cmd ci: successful.
- Installed packages: 100.
- Reported npm vulnerabilities: 0.
- Installation exit code: 0.
- Source path checks: package.json and src/app.ts found.
- .env.example: four required variables present with empty values.
- Working branch: pa2/cong-bootstrap.

**Pending:**

- Final diff review.
- Commit and pull request.
- Merge confirmation and main SHA.
- Handoff to Hau.

Pending items are not recorded as completed.

## 2026-11-08 — Prepare the active Step 2 execution prompt

**Owner:** Nguyen Phuc Hau — 23120252

**Tool:** OpenAI Codex, local repository inspection, PowerShell and Git.

**Asked for:**

Review the current project folder and the LeeTKOB v1.0 deployment brief, then prepare and refine a prompt for Hau to perform his active Step 2 responsibility directly using the extracted source package.

**Kept:**

- The supplied Step 2 file scope: `docs/requirements.md`, `docs/contract/publish-lab.md`, `docs/contract/coverage.md` and `src/problem.ts`.
- The required `/v1/labs/{labId}/publish` endpoint, 13 error types and HTTP 200 replay behavior as acceptance points to verify from the supplied source.
- The existing repository type boundary: do not create `src/types.ts` or invent the later `repository.ts` integration.
- The requirement to treat coverage as a plan at this stage, not as evidence of executed tests.

**Changed:**

No application or contract files were integrated while drafting the prompt. After the source package became available, the prompt was refined with its verified absolute path for Hau to execute Step 2 directly.

**Rejected:**

- Inventing missing source files or dependency stubs.
- Claiming that Step 2 checks passed before the supplied `LeeTKOB/` source directory is available.
- Running the full test suite while the repository intentionally contains only the Step 1 bootstrap.

**Validation:**

- Inspected all files currently present in the submission repository and the supplied deployment brief.
- Confirmed `main` contains the merged Step 1 bootstrap.
- The source directory was absent during the initial inspection. Before the prompt was regenerated, all four assigned files were found under `23120200-23120222-23120252_100/LeeTKOB/`.
- No test or validation suite was run for this prompt-preparation task.

## 2026-11-08 — Integrate and verify publish contract and problem definitions

**Owner:** Nguyen Phuc Hau — 23120252

**Tool:** OpenAI Codex, local repository inspection, PowerShell and Git.

**Asked for:**

Perform LeeTKOB v1.0 Step 2 by integrating the supplied requirements, publish contract, coverage plan and problem definitions; verify the endpoint, error taxonomy, role and ownership rules, and idempotent replay behavior without implementing later steps. A follow-up request authorized rechecking the completed scope, committing it and pushing the topic branch.

**Kept:**

- The four supplied files byte-for-byte, including the five-section publish contract and its RFC 9457 problem definitions.
- `POST /v1/labs/{labId}/publish` as the single specified operation.
- All 13 supplied problem types and their status mappings.
- Assigned-TA class ownership checks, including rechecking ownership inside the publication transaction and on replay.
- Natural idempotency by lab: replay returns the original persisted receipt with HTTP 200 and makes no additional publication, mark snapshot or audit event.
- `docs/contract/coverage.md` as a coverage plan, not evidence of an executed or passing test suite.
- Repository-owned types remain reserved for the supplied `src/repository.ts` in Step 3; no `src/types.ts` was introduced.

**Changed:**

- Created the `pa2/hau-contract-spec` working branch.
- Added `docs/requirements.md` from the supplied source.
- Added `docs/contract/publish-lab.md` from the supplied source.
- Added `docs/contract/coverage.md` from the supplied source.
- Added `src/problem.ts` from the supplied source.

**Rejected:**

- Creating `src/types.ts`, a repository stub or any module assigned to Steps 3–5.
- Rewriting or improving the supplied contract during integration.
- Treating the planned coverage map as proof that tests have run or passed.
- Running contract tests or the full validation suite before the later source and test modules are integrated.

**Validation:**

- SHA-256 comparison matched the supplied source for all four integrated files.
- Confirmed the contract specifies `POST /v1/labs/{labId}/publish`, 13 problem types and HTTP 200 for both initial success and authorized replay.
- Confirmed replay preserves the original byte-identical receipt and adds `Idempotent-Replayed: true` without additional stored side effects.
- Confirmed `src/problem.ts` has no missing imports or dependency on a Step 3 module.
- Confirmed neither `src/types.ts` nor `src/repository.ts` was created.
- `npm ci` installed 100 locked packages and reported zero vulnerabilities; it also warned that the available Node.js 22.15.1 does not satisfy the required Node.js 24.11.0 engine.
- `npm run lint` exited 0.
- `npm run typecheck` exited 0.
- A targeted Prettier check of the four supplied Step 2 files exited 0.
- The repository-wide `npm run format:check` exited 1 and identified `AGENTS.md`, `AI-LOG.md`, `docs/permissions.md` and `README.md`; the three bootstrap files are outside this task and the supplied Step 2 files were not rewritten.
- No test suite, contract test or full validation command was run for this step.
- No pull request, merge or tag was created.

## 2026-11-08 — Integrate and verify the SQLite publication repository

**Owner:** Nguyễn Hưng Thịnh — 23120200

**Tool:** OpenAI Codex, PowerShell, Git, Python ZIP and SHA-256 checks, Node.js 24.11.0, npm and native SQLite.

**Asked for:**

Complete Step 3 in the team repository after PR #2, verify the imported storage layer and demo seed, and open a PR for review.

**Kept:**

- Verified `src/repository.ts` and `scripts/seed-demo.ts` against the required SQLite behavior during integration.
- `Principal` and `Publication` in the repository module. `assertAccess` is available to the future HTTP layer, and `publish` rechecks class assignment inside its SQLite write transaction before looking up a stored receipt.
- New publications check the deadline, pending judge work, then undecided reviews. The receipt, mark snapshots and `lab.published` audit event commit together. Authorized replays read the persisted receipt.

**Changed:**

- Added the two assigned files on `codex/pa2-thinh-sqlite-publish`, based on `6ca2ccc`.
- Corrected the local validation environment after the first shell probe supplied an empty `DATABASE_PATH`, which SQLite treated as a temporary database. Reran with the variable unset to exercise the on-disk default.

**Rejected:**

None. The assigned source files were ready to import as supplied.

**Validation:**

- Node.js `v24.11.0`. `npm ci`, `npm run lint` and `npm run typecheck` exited 0. Prettier passed for both imported files and this log.
- With `DATABASE_PATH` unset, `npm run demo:seed` exited 0 twice. SQLite integrity was `ok`. The default `data/leetkob.db` contained one closed lab, one assigned demo TA, one counted submission and one decided review. Publication, mark and audit tables remained empty, and Git ignored the database.
- Storage probes used a disposable copy of the database. An unassigned TA, a future deadline, pending judging, an undecided review and a competing writer were rejected without publication writes. A controlled failure on audit insertion rolled back the receipt and mark snapshot as well as the audit event.
- A successful publish wrote one receipt, one mark and one audit event. After closing and reopening SQLite, another assigned TA received the same receipt bytes even after the source score changed. Revoking the original TA's class assignment blocked a later replay. The snapshot and row counts stayed unchanged.
- The full format check reported existing issues in `AGENTS.md`, `docs/permissions.md` and `README.md`. HTTP contract validation belongs to Step 4.

## 2026-11-08 — Integrate and verify HTTP authentication and contract tests

**Owner:** Nguyen Phuc Hau — 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js, npm and the native Node test runner.

**Asked for:**

Perform LeeTKOB v1.0 Step 4 by integrating the supplied HTTP application, standalone demo authentication adapter and complete 24-test suite; verify authentication, validation, ownership and RFC 9457 error behavior without implementing the Step 5 server. A follow-up request authorized committing the reviewed scope and pushing the topic branch for a user-created pull request.

**Kept:**

- The supplied `src/app.ts`, `src/auth.ts`, `test/auth.test.ts` and `test/publish.contract.test.ts` byte for byte.
- The complete fixture and helper structure, with one authentication test and 23 HTTP contract tests.
- Authentication before role authorization, non-disclosing class ownership checks before body parsing, and a second ownership check inside the publication transaction.
- All 13 problem types, their safe RFC 9457 envelopes and required headers.
- HTTP 200 for initial publication and authorized replay, with a byte-identical receipt and `Idempotent-Replayed: true` only on replay.
- Transaction, replay, persistence, contention and rollback cases remain listed for Thinh's later review; no completed review by Thinh is claimed here.

**Changed:**

- Created the `pa2/hau-http-contract-tests` working branch from main commit `caeb1d7`.
- Added `src/app.ts` and `src/auth.ts` from the supplied source.
- Added `test/auth.test.ts` and `test/publish.contract.test.ts` from the supplied source.

**Rejected:**

- Editing, skipping, renaming or splitting tests to produce a passing result.
- Changing expected statuses, problem types, response bodies, headers, fixtures or the existing contract.
- Adding a TypeScript loader, changing the npm test command or modifying Step 2–3 modules to work around the local Node.js version.
- Adding `src/server.ts` or any Step 5 implementation.

**Validation:**

- SHA-256 comparison matched the supplied source for all four integrated files.
- Static test discovery found one test in `test/auth.test.ts` and 23 tests in `test/publish.contract.test.ts`.
- The available runtime was Node.js `v22.15.1` with npm `11.8.0`, not the required Node.js `24.11.0`; therefore this session does not claim official 24/24 acceptance evidence.
- The first `npm test` attempt exited 1 before loading the test files because the sandbox denied test-runner worker creation with `spawn EPERM`.
- A user-approved retry outside the sandbox exited 1 before executing the 24 test cases because Node.js 22 rejected the `.ts` files with `ERR_UNKNOWN_FILE_EXTENSION`.
- The retry reported two file-level failures, zero passing test files and no contract-test assertion failure; the 24 test cases did not execute.
- No test, fixture, contract, package script or existing implementation file was changed in response to the environment failures.
- The completed scope was authorized for commit and branch push; no pull request, merge or tag was created by the assistant.

## 2026-11-08 — API Server Integration and HTTP Verification

**Owner:** Le Thanh Cong — 23120222

**Tool:** Windows 11, PowerShell, Git, Node.js v24.11.0, npm, ESLint, Prettier, TypeScript, curl and ChatGPT.

**Asked for:**

Integrate the HTTP server with the existing authentication, application and SQLite repository modules. Document installation, configuration, quality checks and local API demonstration. Verify the publishing endpoint through real HTTP requests.

**Kept:**

- The existing HTTP contract and publication behavior.
- The supplied src/server.ts implementation.
- SQLite persistence and atomic publication transactions.
- The existing authentication adapter.
- The 24 authentication and contract tests.
- Loopback binding and temporary SQLite database for local demonstration.

**Changed:**

- Added src/server.ts.
- Updated README.md with installation, configuration, API demonstration and project documentation.
- Applied Prettier formatting to AGENTS.md and docs/permissions.md without intentional rule changes.
- Added docs/evidence/cong-api-verification.md with local verification results.

**Rejected:**

No additional implementation proposal was rejected during this task.

**Validation:**

- Node.js: v24.11.0.
- npm run lint: PASS.
- npm run format:check: PASS.
- npm run typecheck: PASS.
- npm test: 24 passed, 0 failed.
- Demo seed: successful.
- Local server: listening on 127.0.0.1:3108.
- First publication request: HTTP 200.
- Second publication request: HTTP 200.
- Receipt hashes: identical.
- First response: no Idempotent-Replayed header.
- Second response: Idempotent-Replayed: true.
- Invalid bearer token: HTTP 401 Unauthorized.
- Error content type: application/problem+json.
- Authentication challenge and security headers verified.

**Evidence:**

- docs/evidence/cong-api-verification.md

**Pending:**

- Review the Git diff.
- Commit and open the server integration pull request.
- Record the PR URL and merge commit after completion.

## 2026-11-09 — CI and Main Branch Protection

**Owner:** Le Thanh Cong — 23120222

**Tool:** Git, GitHub Actions, GitHub Rulesets, PowerShell.

**Asked for:** Configure automated quality checks and protect the main branch.

**Kept:** Four independent required checks: lint, format, typecheck and tests.

**Changed:** Added GitHub Actions quality workflow and configured main branch protection through a GitHub Ruleset.

**Rejected:** Direct pushes and force pushes to main are disallowed by the protection policy.

**Validation:** GitHub Actions Quality / main #2 passed all four jobs at commit 645968c. Ruleset configuration and main SHA are recorded in docs/evidence/main-protection.md.

## 2026-11-09 — Assess PA2 criteria against submission evidence

**Owner:** Nguyen Phuc Hau — 23120252

**Tool:** OpenAI Codex, PowerShell, Git, repository documentation and supplied report template.

**Asked for:**

Create a Step 8 branch from the latest main branch, complete `SELF_ASSESSMENT_REPORT.md`, check all seven PA2 criteria against actual evidence in the repository and remote branches, calculate the supported total, and record Hau's work in the task log.

**Kept:**

- The supplied report's seven-criterion structure and maximum score of 100.
- Actual submission-repository evidence for rules, permissions, commands, CI protection, the publish contract, contract tests and AI-assisted work.
- The real replay red/green experiment: PR #8, bad and repair commits, and their red and green CI jobs.
- The explicit PA2 boundary of no model provider, no model key, zero model calls and USD 0 spending.
- Release, tag, upload and teammate review remain unclaimed until they occur.

**Changed:**

- Created `pa2/hau-self-assessment` from main commit `5066c13`.
- Added `SELF_ASSESSMENT_REPORT.md` with all seven criteria, evidence links, criterion scores and a provisional total of 98/100.
- Reserved two points in the permissions/secrets criterion because the submission repository does not yet contain Thinh's fresh history/tree secret scan evidence.
- Added explicit follow-up ownership for the scan, final `PA2.md` and release work.

**Rejected:**

- Copying repository URLs, commits, CI runs, ownership experiments, scan reports or release claims from the supplied source report.
- Claiming an independent ownership mutation that was not performed in this submission repository.
- Claiming a `pa2` tag, release verification, final ZIP validation or Classroom upload before those events occur.
- Claiming 100/100 before the missing submission-repository secret scan is available for review.

**Validation:**

- Confirmed local main and `origin/main` at `5066c13` before branching and inspected all available remote branches.
- Confirmed the current repository does not yet contain `PA2.md`, a `pa2` tag or submission-repository secret scan evidence.
- Verified the report cites the actual `ltchcmus/leetkob-awad-2026` repository, PR #8, bad commit `6715f5b`, repair commit `32662ad`, and their recorded red/green jobs.
- Verified the seven claimed scores sum to 98: 15 + 8 + 10 + 20 + 25 + 15 + 5.
- No test suite, commit, push, pull request, merge, tag or external publication was performed for this documentation task.

## 2026-11-09 — Verify SQLite transactions and scan submission history

**Owner:** Nguyễn Hưng Thịnh — 23120200

**Tool:** OpenAI Codex, Git, PowerShell, Node.js 24.11.0, npm, SQLite, Gitleaks 8.30.1 and the GitHub API.

**Asked for:**

Verify SQLite and the publish transaction after Step 8, scan the team repository for secrets, review the rubric and prepare the Step 9 submission.

**Kept:**

- The integrated storage and HTTP contract, including TA ownership checks, receipt persistence and atomic writes.
- The team's own protection and replay evidence from PR #8, with the failed and repaired runs pinned to their actual commits.

**Changed:**

- Added the SQLite and Gitleaks evidence for `bc5e69a8eca6fe3ffa1e9219b75d7f5fb345c038`.
- Added the required root `PA2.md` index and raised the permissions and secrets claim from 8 to 10 after the clean history and tree scans. The seven criteria now total 100.
- Linked the documented seed rule to the Step 3 environment finding and the replay rule to the team's blocked merge. Clarified the zero model budget in the README.

**Rejected:**

- Using the original source package's secret scans or CI runs as evidence for the team repository.
- Treating the pre-release scan as proof of a later tagged tree. Release verification identifies and scans the final SHA separately.

**Validation:**

- Fresh clone on Node.js 24.11.0. Installation and all four quality commands passed, including 24/24 tests.
- SQLite probes confirmed idempotent seeding, ownership and pending-work guards, write-lock behavior, rollback after a controlled audit insert failure and identical replay after reopening.
- Gitleaks history and tracked-tree scans exited 0 with zero findings. The [evidence record](docs/evidence/thinh-sqlite-and-gitleaks.md) gives the SHA, commands, tool version and scope.
- Confirmed active main rules and PR #8's red/green results against GitHub. Reviewed the blocked merge screenshot and verified that the break and repair changed only `src/app.ts`.

## 2026-11-10 — Add final-review HTTP regression tests

**Owner:** Nguyen Phuc Hau — 23120252

**Tool:** OpenAI Codex, Git, PowerShell, Node.js 24.11.0 through `npx`, npm and the native Node test runner.

**Asked for:**

On the shared `fix/pa2-final-review` branch, add two regression tests before implementation changes: an exclusive SQLite lock must produce the contract's 503 `publication-unavailable` response with `Retry-After: 1`, no partial writes and a successful retry after release; and the raw dot-segment path `/v1/labs/2/../1/publish` must produce a safe 404 `not-found` response with `instance=/v1` and no database writes. Keep the contract expectations unchanged, record the current 500 and 200 failures, then commit and push the red tests for Thinh's handoff.

**Kept:**

- Contract §§1-2 route requirements: only the canonical publish path is valid, unknown paths use `instance=/v1`, and failures leave publication state unchanged.
- Contract §§2 and 4 contention requirements: SQLite locks return 503 `publication-unavailable` with `Retry-After: 1`, no partial state and a safe retry after lock release.
- Existing expected statuses, problem types, response headers and persistence assertions.

**Changed:**

- Added a minimal raw HTTP request helper so the client sends dot segments without URL normalization.
- Added `§§1-2: raw dot-segment path is a safe 404 and cannot publish a different lab`.
- Added `§§2,4: exclusive lock during access check is safe 503 with no partial write and retry succeeds` using `BEGIN EXCLUSIVE` on a second SQLite connection.

**Rejected:**

- Changing the expected 404 to the implementation's current 200 response.
- Changing the expected 503 to the implementation's current 500 response.
- Fixing `src/app.ts` or `src/repository.ts` in the dedicated red-test change.
- Weakening or skipping either regression to make the suite pass.

**Validation:**

- Pulled `fix/pa2-final-review` with `--ff-only`; it was already current at `2f6e785` before editing.
- The machine-default Node.js 22.15.1 could not execute the TypeScript tests, so it is not treated as product evidence.
- A full run with Node.js 24.11.0 discovered 26 tests: 24 passed and exactly the two new regressions failed.
- The raw dot-segment regression expected 404 and observed 200.
- The exclusive-lock regression expected 503 and observed 500.
- No application, repository, contract or expected-value change was made.

## 2026-11-10 — Handle SQLite locks during the TA access check

**Owner:** Nguyễn Hưng Thịnh — 23120200

**Tool:** OpenAI Codex, Git, PowerShell, Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Fix the SQLite regression on `fix/pa2-final-review` after Hậu's test commit `4de49b1`. An exclusive lock during TA ownership lookup must produce HTTP 503 with `Retry-After: 1`. The same request should succeed after lock release.

**Kept:**

- The contract's ownership check order, rollback before error translation and existing tests.

**Changed:**

- Extracted one mapper for SQLite `BUSY` (5) and `LOCKED` (6). Both `assertAccess()` and `publish()` use it to raise `publication-unavailable`.
- Applied the mapper at the initial ownership read, where `BEGIN EXCLUSIVE` can prevent SQLite from reading before the publish transaction starts.

**Rejected:**

- Mapping unrelated database or application failures to a retryable 503. The mapper rethrows other errors for their existing handling.

**Validation:**

- Reproduced both failures at `4de49b1`. The exclusive lock returned 500 and the raw dot-segment path returned 200.
- The exclusive-lock regression now passes with HTTP 503, `Retry-After: 1`, zero partial writes and a successful HTTP 200 retry. The existing write contention and audit rollback tests passed too.
- Lint and format passed. The full suite reported 25 passes and 1 failure. The raw-path test still receives 200 where it expects 404.
- Type checking reported TS2379 at `test/publish.contract.test.ts:103`. The raw request helper passes `incoming.statusCode`, which can be `undefined`, to `ResponseInit.status`. This is part of the HTTP handoff.

## 2026-11-10 — Repair raw-path routing and update final-review evidence

**Owner:** Nguyen Phuc Hau — 23120252

**Tool:** OpenAI Codex, Git, GitHub CLI, PowerShell, Node.js 24.11.0 through `npx`, npm and the native Node test runner.

**Asked for:**

Continue Hậu's second final-review turn after Thịnh's SQLite repair: pull the shared branch, reject raw dot-segment paths before URL normalization, update the contract coverage map and self-assessment with the repair work, actual responsibilities, uncompleted scope and the seven-criterion total, run all four quality checks, then push the handoff for Công without changing test expectations.

**Kept:**

- The canonical route and safe unknown-path behavior from contract §§1-2.
- Both regression tests and their original expected 404 and 503 responses.
- Thịnh's focused SQLite access-lock repair in commit `51ce092`.
- The evidence-backed seven-criterion total of 100/100 and explicit zero-provider, zero-model-call, USD 0 boundary.

**Changed:**

- Validated the raw request path against the canonical route before constructing `URL`, preventing dot-segment normalization from turning an invalid target into another lab's valid route.
- Narrowed the raw test helper's optional HTTP status before constructing a `Response`; no expected value changed.
- Expanded the coverage map to 26 tests, including raw dot-segment routing and an exclusive lock during the initial access check.
- Updated the self-assessment with evidence-backed actual responsibilities, 26/26 final-review coverage and a `What we did not manage` section.
- Opened [final-review PR #12](https://github.com/ltchcmus/leetkob-awad-2026/pull/12) against `main` after pushing the repair.

**Rejected:**

- Changing or skipping either regression test to obtain a green run.
- Parsing with `new URL()` before checking the raw request path.
- Claiming merge, retagging, final-SHA scan, replacement ZIP or Classroom resubmission before each event occurs.

**Validation:**

- Pulled `fix/pa2-final-review` with `--ff-only`; it was current at Thịnh's `51ce092` handoff.
- On Node.js 24.11.0, lint and typecheck passed and all 26 tests passed with zero failures.
- The first format check identified only `SELF_ASSESSMENT_REPORT.md`; Prettier formatted that file before the complete gate was rerun.
- The complete rerun passed lint, format, typecheck and all 26 tests on Node.js 24.11.0.
- [PR #12 CI run 42839951066](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/42839951066) passed the required lint, format, typecheck and tests jobs for repair commit `0fd6107`.
- No application behavior outside raw-route rejection was intentionally changed.

## 2026-11-10 — Final-review documentation and release preparation

**Owner:** Lê Thành Công — 23120222

**Tool:** ChatGPT, Git, PowerShell, Node.js 24.11.0, npm and Prettier.

**Asked for:**

Review the final changes from Hậu and Thịnh, verify the quality checks, update README.md and PA2.md, and prepare the final-review pull request for release.

**Kept:**

- The existing HTTP contract, regression tests and implementation repairs.
- PR #8 as evidence of the controlled CI red/green experiment.
- The separate contributions and AI-LOG records of Hậu and Thịnh.
- The existing pa2 release tag until the final changes are merged and verified.

**Changed:**

- Updated README.md installation instructions, CI ruleset documentation, PR #8 evidence and test count from 24 to 26.
- Updated PA2.md with PR #12, SQLite access-lock and raw-path repairs, related commits and test evidence.
- Clarified that the replacement release ZIP requires verification against the updated pa2 tag.
- Added this AI-LOG entry describing Công's final-review documentation work.

**Rejected:**

- Changing or weakening test expectations to obtain passing checks.
- Replacing the existing red/green evidence.
- Claiming that the release tag, final scan, ZIP verification or Classroom resubmission was complete before performing those steps.

**Validation:**

- Pulled fix/pa2-final-review at commit 637e3a8.
- On Node.js 24.11.0, lint, format, typecheck and all 26 tests passed locally before the documentation updates.
- Verified that the SQLite exclusive-lock and raw dot-segment regression tests passed.
- README.md and PA2.md passed Prettier format checks and git diff --check after editing.
- PR #12: https://github.com/ltchcmus/leetkob-awad-2026/pull/12
- Final documentation commit, PR merge, updated release tag and replacement ZIP remain pending.

## 2026-11-11 — Verify the candidate release scan and extracted ZIP

**Owner:** Lê Thành Công — 23120222

**Tool:** ChatGPT, Windows 11, PowerShell, Git, Node.js 24.11.0, npm, Gitleaks 8.30.1 and GitHub Actions.

**Asked for:**

Perform the final secret scan and ZIP verification previously assigned to Thịnh, reconcile the evidence with Thịnh's earlier baseline scan, and prepare a traceable PA#2 submission.

**Kept:**

- Thịnh's independent 9 November SQLite checks and baseline Gitleaks results for commit `bc5e69a` (24-test suite); those remain historical evidence, not the final release scan.
- The protected-main workflow, PR #8 red/green experiment and PR #12 regression repairs.
- The original application source, HTTP contract, test expectations and final test count of 26.

**Changed:**

- Updated the release evidence to distinguish Thịnh's baseline scan from Công's candidate-release scan.
- At candidate release commit `08243602bf3a39d13d40d23b502539d7eb807c81`, updated annotated tag `pa2` and checked the tagged CI [Quality run #27](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/42857411211).
- Stored the scan, tag, CI and extracted-archive verification record in `.git/pa2-release-verification.json` inside the candidate ZIP.

**Rejected:**

- Attributing Công's candidate-release scan or ZIP verification to Thịnh.
- Treating Thịnh's 9 November baseline SHA and 24-test result as the 11 November release SHA and 26-test result.
- Claiming that a later documentation commit has already been scanned or tagged. Any new commit requires an updated tag, matching CI and new scan evidence.

**Validation:**

- Gitleaks 8.30.1: `gitleaks git --log-opts="--all"` reported 21 commit patches scanned and 0 findings; source scan of the `pa2` tracked-tree snapshot reported 0 findings. Both exit codes were `0`.
- A fresh clone at `0824360` was checked out at the annotated `pa2` tag. The candidate ZIP included `.git/`, code, tests, Markdown evidence and release metadata without `node_modules/` or local databases.
- After extracting the candidate ZIP, `git fsck --full` passed; `npm ci`, lint, format check, typecheck and all 26 tests passed. Git status was clean. The final ZIP was extracted again and its Git objects, tag, commit and metadata verified.
- This entry records the completed verification of **candidate SHA `0824360`**. If documentation is committed after that SHA, the final release SHA and its new Gitleaks/CI/ZIP evidence are recorded separately in the new archive's `.git/pa2-release-verification.json`.

## 2026-11-27 — Build semantic checker guards

**Owner** Lê Thành Công (23120222)

**Tool** Codex, PowerShell, Git, Node.js 24.11.0, and npm.

**Changed**

- Wrote offline tests first and recorded the missing-module failure in commit
  `6aeef25`. Implemented Gemini and NVIDIA adapters, a fake provider, bounded
  routing, quota and lab budgets, prompt sanitization, and evidence validation.
- Added a checker boundary that accepts explicit semantic routing and keeps
  hard-rule results, with allowlisted provider call metadata.

**Rejected**

- Routing every hard-rule `unsure` to the model. The checker needs an explicit
  semantic classification.
- Calling live providers before confirming account access, limits, pricing,
  and data terms. Provider telemetry in the tests is synthetic.

**Validation**

- Node 24.11.0. Dependency install, lint, format check and typecheck passed.
- 28 offline model tests and all 54 repository tests passed.

## 2026-11-27 — Prepare manual provider verification

**Owner** Lê Thành Công (23120222)

**Tool** Codex, PowerShell, Git, Node.js 24.11.0, and npm.

**Changed**

- Added a manual smoke runner that isolates one provider and one synthetic
  request through the existing semantic guards. Added HTTP status and the
  reported model to the allowlisted call metadata.
- Ran the metadata assertions before exposing the new fields, then verified
  both adapters through injected responses. Lint, format check, typecheck,
  30 model tests and all 56 repository tests passed.

**Rejected**

- Treating public model documentation or a configured credential as proof of
  free-only account access. Both live attempts stayed blocked before
  dispatch. No real request, provider usage or billing evidence was recorded.

## 2026-11-27 — Exercise both hosted model adapters

**Owner** Lê Thành Công (23120222)

**Tool** Codex, PowerShell, Git, Node.js 24.11.0, and npm.

**Changed**

- Recorded four real synthetic inference requests under the owner-confirmed
  free tier. Gemini returned one timeout and one HTTP 503. NVIDIA timed out
  both independently and after an injected Gemini 503.
- Set the documented low thinking level for Gemini 3.8 Flash, and tested the
  configured fallback with injected HTTP responses. The router's deadlines,
  output validation and evidence checks were preserved.
- Local lint, format check, typecheck and all 57 tests passed, including 31
  offline model tests.

**Rejected**

- Treating fallback dispatch or a guarded `unsure` as a successful model
  verdict. Retained the failures and unavailable usage and billing fields in
  the evidence.

## 2026-11-27 — Recover semantic inference on a smaller model

**Owner** Lê Thành Công (23120222)

**Tool** Codex, PowerShell, Git, Node.js 24.11.0, and npm.

**Changed**

- Ran three small text diagnostics and two real semantic smokes. Selected
  Gemini 3.1 Flash-Lite after both smokes passed the existing schema,
  deadline, and exact evidence checks. Recorded provider response IDs,
  token usage, latency, and the free-tier pricing basis.
- Extended the manual runner to recognize the selected model and its
  pricing source. Its Gemini adapter requests the documented minimal
  thinking setting.
- Lint, format, typecheck and all 58 repository tests passed, including 32
  offline model tests.

**Rejected**

- Treating HTTP 200 from a text diagnostic as semantic evidence or selecting
  the NVIDIA alternatives that returned HTTP 410. The selected profile
  leaves fallback disabled.

## 21 November 2026 — Durable submission storage: contract and regression tests

Owner: Thịnh (23120200), assisted by Codex.

**Asked for:** Review the proposed submission, queue and review interfaces; preserve
PA2 publishing; implement durable storage with lease recovery and duplicate-result
protection, and prepare integration verification.

**Kept:** The existing HTTP publication contract and table shapes, integer tenths
for scores, short SQLite transactions, and separate sandbox/checker adapters.

**Changed:** The proposed boundary now separates job lifecycle from judge result,
submission retries from execution attempts, and checker readiness from an empty
review queue. Reading `PublicationRepository.publish` showed that absent review
rows alone could not represent incomplete checking. Added regression cases for
that state, fencing stale workers, rollback, admission retries and resubmissions.

**Rejected:** Treating sandbox infrastructure failure as student `WA`/`RE`,
overwriting counted results from an older submission, or claiming the initial
regression run exercised assertions that could not yet load.

**Validation:** On base `1c194cd`, Node 24.11.0: `npm ci`, lint,
format check, typecheck and all 26 existing tests passed. The first new regression
run exited 1 because `src/db/workflow-repository.ts` did not yet exist; no new
behavioral assertion ran in that first run. Tests and the storage contract were
recorded before production implementation. The locally installed Node 25 was
replaced for these commands by a portable 24.11.0 executable verified against the
official SHA-256. Fetch reported a differing local `pa2` tag; it was preserved.

### Durable storage implementation and verification

**Changed:** Added a checksum-tracked migration that leaves the seven PA2 tables
and their positional fixtures intact. New storage persists identities, classes,
enrollment, lab content, immutable submissions, jobs/attempts, verdict sets,
reviews/audit and provider-call metadata. A counted-head pointer prevents older
jobs from overwriting the latest attempt. Publish also checks checker and review
initialization. No model output supplies a score.

**Found and corrected:** Three new tests initially failed during Windows cleanup
because their extra SQLite connection was still open; fixed connection cleanup
in its own commit, without weakening assertions. A later regression genuinely
failed because an empty/contradictory AC test list was accepted. Production code
now requires all configured tests to pass before recording AC.

**Validation:** Node 24.11.0: lint, format check, typecheck and all 46 tests pass
(26 existing + 20 new storage regressions). The tests cover persisted recovery,
lease fencing, bounded infrastructure retries, duplicate completion, transaction
rollback, checker-pending publication, review authorization/versioning, source
size limits and migration compatibility. No sandbox payload or model call ran.

## 21 November 2026 — Separate worker and recovery boundary

Owner: Thịnh (23120200), assisted by Codex.

**Asked for:** Implement the separate worker/review integration boundary and
prepare acceptance tests while the sandbox and API owners build their adapters.

**Kept:** An explicit trusted adapter module, persisted AC checkpoint, conditional
lease renewal and fencing at every result write. The checker input contains only
its documented fields; provider sanitization remains in the checker adapter.

**Changed:** A weak null-output test initially passed because its wrong constraint
count hit another guard. Changed it to the correct count with null entries, saw
`retry` instead of the required TA-only `unsure`, and fixed entry validation.
The stronger test was committed before the fix. Test expectations were not loosened.

**Rejected:** Selecting a fake adapter when production configuration is absent,
equating a worker-side timeout with proof of container cleanup, or counting an
offline orchestration fixture as a real C++/model run.

**Validation:** Worker tests were committed before the production worker; their
first run exited 1 because the worker module did not exist. The implementation
passes ten worker tests, including two using a separate Node process. Stop,
enqueue, restart and crash/recover both leave one persisted verdict set. All 56
tests and the four project quality checks pass on Node 24.11.0. Docker CLI is
installed but its Linux daemon is unavailable on this machine; no nine-minimum
sandbox verification or deployment walkthrough is claimed.

## 21 November 2026 — HTTP acceptance preparation and product policy

Owner: Thịnh (23120200), assisted by Codex.

**Asked for:** Prepare integration QA before the full product walkthrough.

**Kept:** Paired happy/negative cases, direct HTTP requests to the real application,
and the Product Owners FAQ pinned at `2b82b90`.

**Changed:** Replaced the earlier missing-FAQ assumption with verified entries.
Added five HTTP checks covering pending judging, AC with no initialized reviews,
pending human decisions, role/class isolation and successful publication/replay.
The public acceptance runbook explicitly separates these checks from the later
lab-creation/submission/deployment walkthrough.

**Rejected:** Claiming that injection-free fixture authentication or an offline
checker proves deployed authentication, model quality or sandbox security.

**Validation:** All five new HTTP integration cases pass on Node 24.11.0; strict
type checking passes. The full public walkthrough awaits the API routes and
reviewed sandbox/checker adapters. No public QA sign-off has been fabricated.

## 21 November 2026 — Additional evaluation cases and integrity baseline

Owner: Thịnh (23120200), assisted by Codex.

**Asked for:** Prepare at least five independently labelled and tagged cases and
protect the official evaluation data before the real-model run.

**Kept:** Separate official/own-case layouts, original source-line evidence and
labels derived from the declared constraints before observing checker predictions.

**Changed:** Added five sorting cases covering honest recursive/bottom-up merge
sort, comment/string and own-namespace traps, a library-sort injection, and bubble
sort disguised by its function name. Added complete-pair/label/tag/evidence tests
and a byte-integrity verifier. Downloaded the official commit `552c811` into a
temporary review location; all 128 hashes are recorded, with evaluator/label
prefixes cross-checked against the rubric. No official file was edited.

**Rejected:** Generating predictions from labels or declaring cases Accepted
without compiling/running them inside the reviewed sandbox.

**Validation:** Structural own-case checks pass. Hậu's label ACK, sandbox Accepted
verification and real checker/model runs remain pending and are stated in the
case README. No model prediction or provider call log has been fabricated.

### Storage audit — legacy class IDs

**Changed:** Audit found that allocating a new class ID solely from the new
`classes` table could reuse an ID already present in legacy labs/TA assignments,
granting access to unrelated old labs. A regression failed with that exact
collision. Allocation now includes all legacy class IDs, and the review query
also filters current membership in the same statement that reads its rows.
The regression was committed before the production fix; no fixture or expected
authorization outcome was loosened.

### Final local checks

On source commit `6a2b055`, all four quality checks pass and all 65 tests pass
with zero failures or skips. Gitleaks 8.30.1 scanned all reachable history (36
commit patches) and a tracked-source snapshot; both exited 0 with no findings.
The official integrity verifier also passed for all 128 published files. The
verification record distinguishes local results from pending real-adapter and
deployment work. No remote approval, push, CI run or team sign-off is claimed.

## 21 November 2026 — Linux CI crash-recovery fixture

Owner: Thịnh (23120200), assisted by Codex; publication authorized by Thịnh.

**Observed:** After publishing draft PR #16, the first Linux
[CI run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/44898867978)
passed lint, formatting and type checking but failed the crash/restart case:
one execution attempt existed where two were expected. The same suite had passed
on Windows.

**Changed:** The fixture used default SIGTERM. Linux executes the worker's
graceful shutdown handler, scheduling a delayed retry; Windows terminates that
child abruptly. The crash case now explicitly sends SIGKILL, asserts the
interrupted attempt is still active and leased, waits for the persisted lease
deadline, and requires outcomes `lease_expired` then `completed`.

**Rejected:** Weakening the expected attempt/verdict counts, changing production
retry timing to suit the fixture, or rerunning CI without investigating the cause.
The corrected stimulus and stronger assertions preserve the original contract.

**Local validation:** Node 24.11.0: lint, formatting, typecheck and all 65 tests
pass after the correction. Both process lifecycle tests pass. Linux CI validation
is tracked on draft PR #16; the original failing run remains linked above.

### SonarCloud follow-up

The corrected crash test passed in Linux
[Quality run 44899082079](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/44899082079),
including all 65 tests. SonarCloud separately failed its reliability gate on the
validator's implicit string sort. Added an explicit locale comparator, extracted
validator and worker stages into smaller helpers, and moved the five existing
HTTP test bodies into their discovered test file so analysis sees the real tests.
The assertions, fixtures, labels and migration bytes are unchanged.

Also applied optional/nullish expressions and top-level await suggested by the
analyzer. Deliberately retained sequential worker polling: parallel claims would
change its lifecycle contract. Sonar's PL/SQL duplicate-literal suggestions do not
apply to immutable SQLite CHECK constraints; no analyzer exclusions, quality-gate
thresholds or migration checksum changes were used to silence those suggestions.

## 2026-11-21 - PA#3 proposed contract amendment

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, portable Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Define final student judge-verdict visibility, hard-rule/model checker and CLI adapter proposals, and strengthen contract tests without production changes before user-approved commit.

**Kept:**

- PA#2 publish semantics and all production handlers.
- The original test-first contract commit `2e6211ee3684ed4964f2051ff6fb1a8d95b0d3a5` without amend or rewrite.
- Proposed/PENDING status for Product Owners FAQ, Cong and Thinh decisions.

**Changed:**

- Updated the student status contract to return final `judgeVerdict` values `AC`, `WA`, `TLE`, `MLE`, `RE` or `CE`, while hiding constraint verdicts, deductions and internal evidence before Publish.
- Added a proposed checker input/output boundary, hard-rule precedence, one-based original C++ evidence lines, deduction conversion and JSONL dataset-adapter semantics.
- Strengthened contract tests with explicit hidden-field assertions and an owning-TA route assertion before the foreign-TA review negative case.

**Rejected:**

- Implementing the hard-rule engine, worker, CLI, sandbox or PA#3 HTTP handlers.
- Mocking a fake HTTP response or changing expected results to make the contract tests pass.
- Declaring unacknowledged interfaces frozen.

**Validation:**

- Node.js 24.11.0: `npm run lint`, `npm run format:check` and `npm run typecheck` exited 0.
- `npm test` exited 1 with 27 passing tests and 5 expected contract-first RED tests. Each RED is an absent PA#3 endpoint returning 404 where the proposed contract requires owning-TA lab 200, submission 202, student status 200, owning-TA review queue 200, or the owner precondition of the foreign-TA review test.
- `git diff --check` passed. No production file was changed.

**Pending:**

- Product Owners FAQ: post-Publish student visibility.
- Thinh: queue/review state, scoring aggregation, rounding and persistence.
- Cong: model boundary and final CLI/Docker packaging.

## 2026-11-21 - Syntax-aware hard-rule and checker CLI test-first work

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, portable Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Create test-first coverage for syntax-aware C++ hard rules and a model-off checker CLI without implementing either production module or editing official evaluation files.

**Kept:**

- PA#2 behavior, the G1 interface proposal and all production source files.
- The official dataset, labels and evaluator; no official evaluation source was found locally and none was created or modified.

**Changed:**

- Added own hard-rule tests for a real banned call, comments and strings, namespaces, whitespace-tokenized calls, allowed std::swap, evidence line mapping, prompt injection and no deduction fields.
- Added an own temporary CLI fixture that specifies the proposed --data/--predictions JSONL contract in MODEL_OFF mode.

**Rejected:**

- Raw substring matching that would treat comments or strings as executable C++.
- Mock HTTP responses, model calls, a fake dev run, or changing labels and expected results to obtain a pass.
- Implementing the checker or CLI during this test-first stage.

**Validation:**

- Node.js 24.11.0: lint and typecheck exited 0.
- The full test command exited 1: 27 passed and 11 failed. Six new RED tests are expected because src/checker/hard-rules.ts and src/checker/cli.ts do not exist; five pre-existing PA#3 HTTP contract RED tests still await their handlers.
- Format check exited 1 because AI-LOG.md at the starting commit was not formatted by Prettier; the two new test files were formatted.

**Pending:**

- Official evaluation dataset README, statement.md, constraints.json schema and trap cases are unavailable locally; validate the proposed fixture adapter against those sources before implementation.
- The precise adapter layout and solution identifier representation remain pending that official schema.

## 2026-11-21 - Test-gate separation and HTTP contract RED evidence

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Separate PA#2 regression, checker, and proposed HTTP-contract test gates while retaining the actual HTTP contract RED evidence.

**Changed:**

- Added focused npm scripts for PA#2 regression, checker, and HTTP contract suites.
- Recorded the observed HTTP contract RED result, command, commit, and failure reasons in a repository evidence document.

**Kept:**

- All HTTP contract assertions and their RED results; no handler, expected assertion, fixture, or test was weakened.
- The existing branch-protection ruleset and CI workflow; required-check configuration was not changed.

**Pending:**

- The HTTP contract gate becomes required only after the G4 routes are implemented and the tests pass genuinely.
- The leader must approve any future ruleset or workflow change that alters required-check coverage.

## 2026-11-21 - TA lab-read API completion

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, portable Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Complete the remaining TA lab-read HTTP contract without changing the existing
PA#2 publication behavior.

**Changed:**

- Added a read-only `WorkflowRepository.getLabForTa` method. It reuses the
  existing TA ownership guard and reads only the lab ID, class ID and statement.
- Added `GET /v1/labs/{labId}`. The route authenticates before access, returns
  200 only to an owning TA, and exposes no tests, constraints or internal data.
- Added contract coverage for a request without credentials and Student/Admin
  requests. Rejected requests preserve the persisted database snapshot.

**Rejected:**

- Direct SQL or ownership decisions in the HTTP layer.
- Returning lab testcases, constraints, submissions, review data or checker data.
- Changing PA#2 Publish behavior, schema, migrations, queue logic or existing
  G1 authorization assertions.

**Validation:**

- Node.js 24.11.0: `npm test` passed 79 tests with zero failures or skips.
- `npm run lint`, `npm run typecheck`, `npm run format:check`, and the direct
  26-test PA#2 authentication/publication regression command all exited 0.
- `git diff --check` exited 0. No commit, push or merge was performed.

## 2026-11-21 - G4 security and integration audit

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, portable Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Audit the G4 HTTP boundary for authorization, ownership isolation, request
normalization, submission admission, review decisions, status privacy and PA#2
publication compatibility.

**Changed:**

- The submission route now has its own 64 KiB transport limit, while Publish
  keeps its existing 4 KiB limit.
- New mutation-route role gates run before body validation. A caller with an
  ineligible role receives 403 and cannot use malformed input to change the
  authorization response.
- Added regression tests for both findings; rejected requests preserve the
  database snapshot.

**Rejected:**

- Changing G2 persistence semantics, migrations, queue/worker behavior,
  checker code, or PA#2 publication assertions.
- Treating a permissive UUID-shaped route matcher or a generic problem-detail
  wording as a demonstrated data-disclosure defect.

**Validation:**

- Node.js 24.11.0: `npm test` passed 81 tests with zero failures or skips.
- `npm run lint`, `npm run typecheck`, `npm run format:check`, and the direct
  26-test PA#2 authentication/publication regression command all exited 0.
- `git diff --check` exited 0. No commit, push or merge was performed.

## 2026-11-21 - Submission HTTP body-limit boundary

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, portable Node.js 24.11.0, npm and the native Node test runner.

**Asked for:**

Separate the HTTP transport allowance for a submission from the persisted
maximum source size, while preserving the PA#2 publication body limit.

**Changed:**

- Raised only the submission HTTP transport limit to 524,288 bytes. The
  repository still rejects source text above 65,536 UTF-8 bytes.
- Made the 413 detail derive from the route's actual byte limit. Publish still
  returns the established 4,096-byte detail; Submission reports 524,288 bytes.
- Added regression tests for a valid 65,536-byte source whose JSON envelope is
  larger, an oversized source rejected by repository validation, and an
  oversized submission transport body rejected with the correct 413 detail.

**Rejected:**

- Changing the repository source-size boundary, schema, migrations, PA#2
  publication behavior, or any checker/queue/model implementation.

**Validation:**

- Node.js 24.11.0: `npm test` passed 83 tests with zero failures or skips.
- `npm run lint`, `npm run typecheck`, `npm run format:check`, and the direct
  26-test PA#2 authentication/publication regression command all exited 0.
- `git diff --check` exited 0. No commit, push or merge was performed.

## 2026-11-22 - Test fixture duplication refactor

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js and npm.

**Asked for:** Reduce verified SonarCloud duplicate test blocks without changing
HTTP contracts, test scenarios or production behavior.

**Changed:** Moved the repeated SQLite snapshot, HTTP server lifecycle and
accepted-submission checking setup into focused helpers in
`test/helpers/workflow.ts`. The API authorization, workflow and PA3 contract
tests retain their own identities, persisted fixture setup, cleanup and
assertions.

**Rejected:** Editing production code, checker code, migrations, CI settings,
SonarCloud settings, test assertions or test scenarios to change the quality
result.

**Validation:** On Node.js 24.11.0, `npm test` passed all 83 tests. The direct
PA2 authentication/publication regression command passed all 26 tests. Lint,
typecheck, format check and `git diff --check` exited 0. No commit, push or
merge was performed.

## 2026-11-21 — Implement isolated C++ judging and adversarial container tests

**Owner:** Lê Thành Công — 23120222

**Tool:** Codex, PowerShell, Git, fnm/Node 24.11.0, Docker Desktop/Engine 29.6.1,
Python/pypdf, TypeScript, ESLint, Prettier and Gitleaks 8.30.1. No model provider calls.

**Asked for:** Build a sandbox-only runner, prove its resource and isolation limits,
configure security CI and prepare the worker integration boundary.

**Kept:**

- PA2 HTTP/authentication/database source, all existing tests and quality workflow.
- The original 12 C++ fixtures and sandbox assertions without weakening expectations.
- Test-first commit `ca5690b3e695abeb50bd9096bc654dda7890dd99`: 16 harness tests PASS
  and 13 missing-runner RED results before implementation.

**Changed:**

- Added a digest-pinned judge build and a non-root, network-disabled compile/run runner
  with trusted CPU/wall/output watchdogs, cgroup limits, bounded memory-only artifact
  transport, pristine per-test containers and verified cleanup.
- A fake-daemon test caught create rejection reported as daemon_unavailable; corrected
  it to container_start_failed while preserving the separate infrastructure result.
- Added cancellation and crash-cleanup tests. Corrected the crash observer's unsupported
  process-list query and awaited actual program execution for crash/cancellation;
  the expected exit 77 and cancellation assertions stayed fixed.
- Used single-manifest builds after an observed Docker tag/digest lookup inconsistency;
  the final digest resolves and all actual container tests pass. Root cause is unknown.
- Added a sandbox workflow and worker documentation/example; no hosted CI run is claimed.

**Rejected:**

- Treating Docker flags, synthetic oracle results or local success as hosted/production proof.
- Weak network/root/mount/real-secret experiments. Real weakened CPU/memory controls stayed
  bounded and were rejected by the original oracles without changing their assertions.
- Mapping infrastructure failure to a student CE/RE or allowing retry with uncertain cleanup.

**Validation:**

- npm ci, lint, format:check, typecheck and npm test exit 0; PA2 26/26 PASS.
- Full sandbox command: exit 0, 47/47 PASS, 0 skipped, including real M1-M9.
- Actual worker caller: exit 0, AC; no labeled containers left.
- [Local evidence and source hashes](docs/sandbox/evidence/local-verification.json),
  [test output](docs/sandbox/evidence/local-sandbox-tests.txt) and
  [integration guide](docs/sandbox/worker-integration.md).
- Hosted CI/tag evidence and production VPS verification remain pending.
- No push, merge, tag, GitHub settings change, production deployment or model spending.

## 2026-11-27 — Review sandbox CI and worker handoff

**Owner:** Lê Thành Công — 23120222

**Tool:** Codex, Git, PowerShell, GitHub REST API and Gitleaks.

**Changed:** Scoped CI concurrency by ref so a queued release-tag run is insulated
from branch and PR runs. Added a digest lookup check against the fresh build and
logged the actual checkout SHA, built manifest reference, Docker image ID,
reference policy hash and zero remaining sandbox containers on successful cleanup.
Documented the worker adapter mapping and the retry/cleanup mismatch found in the
current queue branch.

**Rejected:** Treating prior Docker Desktop results or checks from teammate PRs as
hosted sandbox results. The previous local evidence remains tied to its original
source hashes. Publishing the branch and opening the PR are pending GitHub
authentication.

**Hosted review follow-up:** The four Quality jobs passed on the initial PR head.
SonarCloud flagged dependency lifecycle execution and two executable lookups.
The Sandbox workflow now installs dependencies with `--ignore-scripts`.
The trusted controller invokes Docker using its system installation path, and
the Windows test watchdog uses the System32 path for `taskkill.exe`.
The sandbox fixtures and assertions are unchanged.

## 2026-11-27 — Connect the checker and execution worker

**Owner** Lê Thành Công (23120222)

**Tool** Codex, PowerShell, Git, Node.js 24.11.0, SQLite and Docker Desktop.

**Changed**

- Integrated the dependency histories on a separate local branch. Added
  explicit semantic routing and reused the same checker in the CLI and worker.
- Connected the existing worker to the Docker judge and the existing SQLite
  lease and persistence API. Added an offline adapter test and a real process
  restart test using a queued synthetic submission and Docker judge.

**Rejected**

- Treating an unclassified hard-rule result as a model request. Also kept
  sandbox attempts with unconfirmed cleanup from launching again after lease
  recovery. The execution adapter keeps production model dispatch disabled
  until a durable quota ledger is available.

**Validation**

- The new routing and execution tests failed before their entry points existed.
  The first Docker smoke asserted that only the semantic verdict would appear
  in the TA queue. Inspection showed that current persistence creates reviews
  for every evaluation. The corrected test requires both verdicts and one
  persisted verdict set across process restarts.

## 2026-11-27 — Evaluate the public dev set

**Owner** Lê Thành Công (23120222)

**Tool** Codex, PowerShell, Git, Node.js 24.11.0, Docker and Gemini API.

**Changed**

- Built a non-root checker image and ran the official dataset with network
  disabled, then ran 39 bounded real Gemini calls through the shared checker.
- Preserved 102 predictions per run, scorer reports and safe call logs.
  MODEL_OFF recall was 21.62% with 73.53% unsure. Real-model recall was
  32.43% with 65.69% unsure. Both had zero wrongful deductions and scorer
  exit 1.
- Measured 28,532 input and 4,831 output tokens. Scaling by 80/47 gives
  48,565 input and 8,223 output tokens. Estimated free-tier cost is USD 0.
  A paid-price reference is USD 0.02448, excluding unknown timeout usage.
  The account's remaining quota and actual billing remain unavailable.
  [Pricing](https://aistudio.google.com/docs/pricing#gemini-3.1-flash-lite)

**Rejected**

- Accepting invalid evidence or altering hard rules and labels to improve
  the scores. Thirty model calls failed evidence checks and two timed out.
- Treating Windows CRLF checkout hashes as official byte hashes. Restored
  Git blob bytes and verified all 128 manifest entries.

## 2026-11-27 — Diagnose evidence coordinates and publish the team baseline

**Owner** Lê Thành Công (23120222)

**Tool** Codex, Gemini API, Node.js 24.11.0, Docker and GitHub Actions.

**Changed**

- Two diagnostic requests reproduced an exact quote paired with the wrong
  physical line number. Added numbered sanitized source objects and
  LF/CRLF regression tests while preserving strict evidence checks.
- Reran 39 official evaluation calls in a separate artifact directory.
  Invalid evidence fell from 30 to 1, recall rose from 32.43% to 72.97%,
  and unsure fell from 65.69% to 32.35%. One semantic wrongful deduction
  appeared on reverse-words/s04 C2.

**Rejected**

- Treating the improved evidence rate as sufficient checker quality.
  Kept the wrongful verdict, failures and unchanged scorer thresholds.
  Baseline logs omit payloads, so the exact cause of all 30 prior evidence
  failures cannot be retrospectively classified.

**Hosted follow-up**

The initial integration push passed Quality and Docker checker checks.
Sandbox M4 reported RE instead of MLE. Added bounded reinspection for the
Docker OOM event after exit 137, with regression tests for delayed OOM
and a genuine SIGKILL without OOM. The latter stays RE. OOM attribution
timing is the suspected cause; the initial log contains no raw inspect
payload to establish it conclusively.

## 2026-11-27 - Verify product startup and policy

Tool: Codex, Node, Git and Docker.

Changed: a real-entrypoint regression reproduced HTTP 404 before the repository
wiring repair. Added a trusted auth adapter boundary and real HTTP/Docker worker
smoke tests. Aligned default policy ceilings and output validation to validated
lab limits. Added semantic guidance about storage aliases and evidence sufficiency.

Rejected: bypassing ownership, enabling production model calls before durable
quota/redaction, editing official labels, or treating offline prompt tests as
proof of model quality. No new official evaluation is claimed.

Validation: the first six-verdict product run passed. Adding a second AC memory
positive control exposed a stale total-count assertion in the new test (2 vs 1).
The count now follows AC submissions; each submission still has its own unique
verdict-set key. No existing security assertion was changed.

## 2026-11-27 - Verify local configuration and live model

Tool: Codex, Node.js 24.11.0 and Gemini API.

Changed: brought the main working directory to the integrated branch and restored
the complete environment template. Preserved the ignored local credentials file.

Validation: two sequential synthetic real Gemini 3.1 Flash-Lite calls passed
schema and original-source evidence validation under a 30-second deadline,
one attempt, concurrency one and USD 0 policy. The incorrect return fixture
returned violation at line 2; the storage-alias fixture returned pass.
Reported usage totals 638 input and 186 output tokens; latencies 1642 ms and
984 ms. Provider response IDs were supplied; request IDs and billing evidence
were unavailable. The free-tier cost estimate is USD 0 based on owner attestation.
No new official evaluation or production worker model-on result is claimed.

Local root verification: 142 regression tests and 51 Sandbox tests passed.
An initial product attempt remained retry_wait with daemon_unavailable and no
student verdict; standalone product verification and full Sandbox rerun passed.
The infrastructure interruption is retained as a limitation, not a student error.

## 2026-11-27 - Finalize API student-status visibility

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Review the integrated authentication, authorization and student
status API against the FAQ, PA3 rubric and current handoffs; change only a
verified gap and add contract/security regression coverage.

**Changed:** The student-status HTTP response now forwards the persisted
processing status, nullable judge verdict, per-test verdicts and receipt time.
Tests cover queued, running and completed states; Admin and both TA roles remain
403, another student remains non-disclosing 404, rejected reads keep the database
unchanged, and constraint/model verdicts, deductions and evidence remain absent.
Updated the proposed G1 interface document to match FAQ-02 and FAQ-08.

**Rejected:** Changing the trusted `AUTH_ADAPTER_MODULE` loading boundary,
hardcoding credentials, bypassing class/student ownership, exposing test input or
output, or modifying persistence, worker, checker, evaluation data or CI. The
existing authenticator already supports all three roles and fails closed for an
invalid bearer credential; no source change was justified there.

**Validation:** Baseline `npm test` passed 142 tests. The new contract tests
first failed because the HTTP handler omitted status, per-test verdicts and the
receipt timestamp. After the minimal response mapping, targeted API/auth/startup
tests passed 20/20; the full suite passed 142/142. Lint, strict typecheck and
format check passed on Node.js 24.11.0. No commit, push or merge was performed.

## 2026-11-27 - Finalize lexical hard-rule matching

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Investigate the handed-off hard-rule findings, add regression
tests before changing production logic, and rerun the configured offline
evaluator without changing its data, labels or scorer.

**Changed:** The syntax-aware checker now resolves lexically proven standard
namespace imports and aliases, recognizes banned type references and control
flow keywords, and ignores occurrences in comments, quoted text, raw strings
and preprocessor definitions. An invoked macro that expands to a banned name
remains `unsure`; an unrelated or dormant macro does not produce a verdict.
Added trap and regression coverage for imports, aliases, macros, custom
namespaces, multiline calls, strings, comments and prompt-like text.

**Rejected:** Treating every `unsure` as a defect, treating a macro definition
as executable code, applying deductions in the checker, adding model or network
calls in offline mode, or changing official evaluation inputs, labels or scorer.

**Validation:** The new regression set was red before the lexical changes.
Targeted hard-rule, routing and shared-checker tests passed 15/15 after the
change. The configured offline CLI completed successfully against evaluator
revision `552c811db2d35a23d641bc4fdffc1ac120be1a28`; its evaluator exited 1
because its broader recall and unsure thresholds were not met. It reported 102
pairs: 40 pass, 13 violation and 49 unsure, with zero wrongful verdicts,
35.1% recall and 48.0% unsure. All 30 handed-off hard-rule findings matched
their expected evidence after the change; the remaining evaluator misses need
separate scope triage before assigning a cause. No commit, push or merge was
performed.

## 2026-11-27 - Remediate deterministic macro hard rules

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Classify every remaining offline-evaluator `unsure`, repair only
safe deterministic hard-rule gaps, and preserve the evaluator data and scoring
rules.

**Changed:** Added syntax-aware macro expansion handling for an invoked macro
whose replacement itself contains a banned call or loop. It reports the
definition line from the original source as evidence. Macro aliases that need
additional expansion or semantic interpretation still return `unsure`.

**Rejected:** Marking semantic algorithm, allocation or ownership constraints
as pass/violation from names alone; changing evaluation labels, inputs, scorer,
CLI routing or model-off behavior; and converting remaining uncertain pairs to
decisions without proof.

**Validation:** The two new macro regressions were red before the change and
targeted checker tests passed 17/17 afterward. The offline CLI exited 0. The
evaluator remained exit 1 because the generic thresholds apply to its complete
prediction file: 102 pairs, 40 pass, 15 violation, 47 unsure, zero wrongful
deductions, 40.5% recall and 46.1% unsure. This improved from 13 violations,
49 unsure and 35.1% recall. Full tests passed 149/149; lint, strict typecheck
and format check passed. No commit, push or merge was performed.

## 2026-11-27 - Document the PA#3 prototype and assessment

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Update the project documentation from the historical PA#2 scope
to the current PA#3 prototype, write an evidence-based architecture and demo
guide, and assess each PA#3 rubric criterion without inventing deployment or
evaluation success.

**Changed:** Added `PA3.md`; updated the README with the PA#3 workflow,
existing commands, API/privacy boundaries, checker CLI and current evaluator
result; and placed a PA#3 rubric assessment ahead of the preserved PA#2
historical assessment. The documents identify local-test evidence separately
from public-deployment and evaluator evidence.

**Rejected:** Claiming public deployment, release-tag CI, a passing official
evaluator, production-enabled model dispatch, full rubric completion, or a
real-model evaluation beyond the evidence already recorded in the repository.

**Validation:** Command names were checked against `package.json`. The current
official MODEL_OFF result is recorded as 102 pairs, 40 pass, 15 violation, 47
unsure, 40.5% recall, zero wrongful deductions and evaluator exit 1. Markdown
formatting and repository quality checks are run with the documentation change;
their observed result is recorded in the accompanying handoff. No commit, push
or merge was performed.

## 2026-11-28 - Harden production authentication startup

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Make the API entrypoint fail closed when a production or
non-loopback server lacks a trusted authentication adapter, and prepare a
repeatable five-account local G4 walkthrough.

**Changed:** The server now requires an absolute trusted adapter outside
loopback development. Added isolated process tests for adapter startup failures,
demo fallback confinement, trusted-adapter authentication and authorization.
Added a local five-account walkthrough that states the worker/deployment limits.

**Rejected:** Public Admin bootstrap routes, real credentials, fallback demo
authentication in production, changes to Publish, persistence, worker, checker,
CI or evaluation data.

**Validation:** The targeted startup/auth/API suite passed 13 tests on Node.js
24.11.0. The full suite passed 153 tests with zero failures or skips; lint,
format check, strict typecheck and `git diff --check` exited 0. No secrets were
introduced into the reviewed diff. No commit, push or merge was performed.

## 27 November 2026 � Persistence and review follow-up

Owner: Th?nh (23120200), assisted by Codex.

**Input:** C�ng's published integration handoff and assigned persistence/review
scope. Baseline `5c0de63`; branch `feat/thinh-persistence-review` targets
`integration/pa3`. Existing execution/checker code and test-first history remain.

**Kept:** The execution worker, reviewed sandbox, hard-rule/model router, immutable
original evaluation files, TA deductions and fail-closed Publish boundary.

**Changed:** Added migration 002 for versioned admission snapshots, attempt-UUID
cleanup quarantine/audit, trusted identity context and durable quota reservations.
Expired sandbox leases cannot launch another container until cleanup is reconciled.
Provider dispatch reserves before POST, rejects duplicate dispatch and retains
uncertain usage across restart. Metadata allowlists original source hash, policy,
snapshot version and actual provider request/response identifiers separately.
No real model call or paid provisioning was performed in this work.

**Test chronology:** Initial persistence tests were committed in `a757c43` before
implementation; the initial run exited 1 because the ledger module did not exist.
The existing migration-count assertion changes from one to two for the new migration.
The old process-local quarantine test now expects no subsequent claim and also
asserts one attempt plus a durable quarantine row. This strengthens the requested
contract; verdict-count assertions and original labels are unchanged.

**Found during verification:** One full Windows/Docker run reported retryable
`daemon_unavailable` in an own-case check, rather than a student verdict. A second
run's worker startup failed while migration 002 was still being edited. I froze
the source and reproduced the startup scenario separately; all six judge outcomes
passed. These incomplete/failed runs are retained separately from final results.
No test assertion was weakened to reinterpret an infrastructure error as Accepted.

**Additional cases:** Five PA4-preparation cases cover alias/macro disguised calls,
compliant unusual names, bubble-sort injection and insertion sort. They are separate
from the original five own cases. All ten compiled and passed four test inputs
inside the real reviewed sandbox in the targeted run. H?u's independent label ACK
is still pending; no checker predictions were used to choose labels.

**Rejected:** Automatic requeue after uncertain cleanup, resetting budgets on
restart, refunding unreported usage, relabelling Gemini response IDs as HTTP
request IDs, rewriting the completed worker, or calling a local walkthrough a
public-deployment sign-off. Public deployment and final tag/ZIP verification remain
required team work.

**Cleanup audit finding:** The first interrupted Docker call left a known created
container after an empty cleanup read. I removed that exact local test container.
Disconnected/timed-out Docker mutations now require durable operator reconciliation
even if an immediate list reports no survivors, because a mutation can complete
late. A regression exercises this case. The controller-timeout test now expects
quarantine while still proving that cleanup was awaited; a separate positive test
retains automatic retry for confirmed, explicitly retryable cancellation.

**Verification scope:** The normal suite passes 152 tests with no skips. Real
container checks prove ten Accepted own cases, killed-worker UUID cleanup and
five HTTP actors/three sorting submissions with configured deductions and audit.
The complete frozen-source Sandbox run and hosted PR checks are recorded in the
follow-up evidence; earlier failed local runs are not reported as passing.

The final frozen local verification completed with 152 normal tests and 54 sandbox
tests passing, zero skips, and zero sandbox containers left. The history secret
scan also passed. PR #22 targets `integration/pa3`. Public-deployment and release
sign-offs are still pending; no team approval or maximum score is invented.

## 2026-11-28 - Review PR #22 persistence integration candidate

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Prepare an isolated integration candidate for the persistence and
review branch, resolve its real merge conflict without losing AI-use history,
and review migration, crash recovery, durable quotas and API privacy before any
team merge.

**Changed:** In a separate review worktree, resolved the sole `AI-LOG.md`
append-only conflict by preserving the existing integration/G4 entries and the
persistence entry once. No production implementation, test assertion, official
evaluation data, labels, CI configuration, or primary working tree file was
changed by this review.

**Validation:** `npm ci`, lint, format check, strict typecheck and `git diff
--check` passed. Full `npm test` passed 163 tests with zero failures or skips;
targeted persistence, migration, recovery and worker-process tests passed 36/36.
Docker CLI was installed but its daemon was unavailable, so real-container
sandbox integration was not run and is not claimed as passing. The candidate is
left uncommitted for owner review.

## 2026-11-28 — Final correctness and integration regression

Tools used were Codex, Git, Node.js, SQLite, Docker and Gitleaks.

Changed the lexical checker after reproducing false positives for nested
qualified names and false negatives for qualified type references. Added scope
tests for imports and shadowed namespaces. Changed startup tests to observe
listen and exit events. Extended the durable worker ledger with dispatch
metadata and an audited operator settlement for verified usage.

The official sort-merge walkthrough initially received HTTP 413 from lab creation.
A bounded lab body limit now allows the complete official test suite. The
walkthrough keeps the worker separate and uses MODEL_OFF. The official dataset
and scorer were copied byte for byte and checked against all 128 manifest hashes.

Rejected changing labels, automatically refunding uncertain reservations, and
relaxing sandbox limits. The previous real-model evaluation remains historical.

## 2026-11-29 — Real Worker verification and final offline evaluation

Tools used were Codex, PowerShell, Git, Node.js, SQLite, Docker, Gemini and
Gitleaks. Codex helped execute a loopback HTTP walkthrough with five synthetic
accounts and a separate Docker-backed Worker. Two Gemini 3.1 Flash-Lite
responses passed the schema/evidence guards and matched the synthetic
expectations. The third call timed out with unknown usage. After restart the
durable ledger kept the unresolved reservation and blocked further dispatches.
The official sort-merge submissions were Accepted and the local TA review and
Publish flow passed with semantic results still unsure.

Changed the Worker to record uncertainty before logging a timed-out or
cancelled dispatch. The new offline regression first reproduced stale
settlement telemetry. The frozen source passed 171 regular tests and 55 sandbox
tests, including M1–M9, with zero skips. The official dataset matched all 128
pinned hashes and the offline runs kept the scorer and labels intact.

Rejected bypassing the unresolved reservation with a separate real evaluation
process. The earlier full model-on run remains historical. No new full
model-on metrics, provider request IDs, actual billing, or human label approval
are claimed.

## 2026-11-29 — Final rubric and documentation review

Tools used were Codex, GitHub CLI, PowerShell, Node.js, SQLite and Docker.
Reviewed PR #25 against the official PA#3 rubric. Kept the PR's historical
integration evidence and corrected the current documentation: PA#3 has
no aggregate evaluation pass mark, the public walkthrough is part of R1,
and the Sandbox CI run on the submitted tag is required for the highest R2 band.

Reopened the isolated verification ledger read-only. Two completed Gemini 3.1
Flash-Lite calls account for 765 tokens; the third call has unknown usage and
still occupies the concurrency slot. Rejected expiring the reservation,
assigning a guessed usage total or running a separate process to bypass it.
No new provider calls were made.

Added an offline regression for the trusted recovery path with a fake provider
receipt. It proves that settlement reopens the provider slot after restart
while preserving the previously charged tokens, attempt count and audit row.
The actual timed-out reservation remains uncertain.

Re-ran MODEL_OFF on the frozen checker source and matched all 102 prior
predictions. The historical full model-on run recorded 39 requests,
34,807 input tokens and 5,231 output tokens over 47 submissions.
The projected paid reference for 80 submissions is
`(34,807 × 0.25 + 5,231 × 1.50) × (80/47) / 1,000,000 ≈ USD 0.02817`.
The owner-confirmed free-tier estimate is USD 0; actual billing and
the remaining project quota are unavailable.

Added the setup and walkthrough, the provisional rubric assessment, and the
release evidence checklist. Public deployment, a deployment recording and tag
CI remain pending.

Prepared Azure service units, separate backend environment templates, Caddy
configuration, and a manual workflow that packages the selected Git SHA.
Validated the systemd units and Caddyfile in local Linux containers.
Rejected automatic remote activation before the host and staged product
acceptance have been verified. No Azure resources or settings were changed.

## 2026-11-29 — Three-provider recovery and official model-on evaluation

Tools used were Codex, GitHub CLI, PowerShell, Node.js, SQLite, Docker,
Gitleaks, Groq and NVIDIA. Changed the semantic chain to Gemini, Groq and
NVIDIA with a single 30-second deadline. Groq uses the GPT-OSS 120B strict
JSON response schema and the existing source-evidence validator. NVIDIA
Nemotron 3 Nano Omni was exercised through the existing adapter.

Observed a terminal HTTP 400 on an official Groq sample. The adapter now
uses one consistent JSON envelope in the prompt and request schema. The
successful retest retained the earlier request's unknown-usage token bound.
Changed NVIDIA metering after comparing the raw provider total with SQLite.
The earlier adapter counted reasoning twice. A real retest matched
the provider's 614-token total exactly.

Rejected releasing Gemini's unresolved execution slot, refunding unknown
usage, and using fallback after schema or evidence rejection. The Groq and
NVIDIA probes injected only the preceding providers' 503 outcomes. Their
final responses and durable accounting were real. The Worker also ran with
Gemini denied by its real durable quota and Groq as the first fallback.

[Run provenance, safe logs and 80-submission cost](runs/pa3-dev-groq/README.md).
Evaluation used public source only. Official labels and scorer were preserved.
Groq evaluated all 102 pairs in 39 requests. The scorer reported one
wrongful verdict, 100% recall and 3.92% unsure. The paid-price reference for
80 submissions is
`(48,315 × 0.15 + (6,861 + 3,317) × 0.60) × (80/47) / 1,000,000 ≈ USD 0.02273`.
The owner-confirmed Free tier estimate is USD 0. Actual billing is unavailable.

## 2026-11-29 — Make Groq the default provider

Tools used were Codex, Git, Node.js, SQLite and Docker. After the official
Groq-only evaluation, changed the default configuration to Groq GPT-OSS
120B, Gemini 3.1 Flash-Lite and NVIDIA Nemotron 3 Nano Omni. Updated the
offline routing tests for the new priority. Kept credentials in the ignored
environment file and preserved the recorded evaluation and its provenance.

Ran one local product smoke through HTTP, the separate Worker, Docker and
TA review with the configured provider order. The first and only model
dispatch was Groq, HTTP 200 in 1,010 ms. The judge returned AC, the TA
review queue received a violation with exact source evidence, and SQLite
settled 642 tokens at USD 0. Gemini's retained reservations matched their
pre-smoke state. The checked-in templates still start with MODEL_OFF.

## 2026-11-29 — Pre-deployment acceptance

Codex reviewed the PA3 point bands against the recorded local and hosted
evidence. Updated the provisional supported score to 92 and the conditional
post-deployment target to 99. No human label approval is claimed.
Reviewed the vector/destructor wrongful prediction as a model interpretation
error and retained the original run. Rejected tuning rules to its ID.

The intermittent product MLE failure lacks sufficient retained OOM/cgroup
details to establish a cause. Added persisted attempt diagnostics to future
failures and retained the MLE assertion and sandbox limits. Prepared the
five-minute deployment recording script and release conditions.

## 2026-11-28 - Final PA#3 integration audit

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Audit the merged PA#3 integration before release, reconcile stale
status documents with implementation and recorded evidence, and identify
release blockers without changing production behavior or evaluation data.

**Changed:** Added an evidence-based integration audit and updated PA#3 status,
self-assessment, README and handoff wording. The documentation now records that
migration 002, durable cleanup/reconciliation, quota reservations and trusted
redaction are integrated; it distinguishes a failing offline evaluator from
unverified PA#3 rubric applicability.

**Rejected:** Claiming a public deployment, release tag, final archive audit,
post-merge Docker run, evaluator pass, approved production provider setup, or a
full PA#3 score. No source, test assertion, official dataset, label, evaluator
or CI configuration was changed.

**Validation:** On integration SHA `08cac125b0d7271ae7511616eb9bb8995e9a5db4`,
Node.js 24.11.0 `npm ci`, lint, format check, strict typecheck and the 163-test
suite passed with zero failures or skips. Focused PA2 (26), G1/G4 (11), G5 (19)
and persistence/recovery (36) suites passed. Docker CLI was present but its local
daemon was unavailable. After the audit run, GitHub push workflows passed
Quality and Sandbox directly on this merged SHA; no release-tag CI is claimed.
No commit, push or merge was performed.

## 2026-11-28 - Correct final-audit scope

**Owner:** Nguyen Phuc Hau - 23120252

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Correct the final integration audit so it reports PA#3
implementation evidence without treating deployment, release packaging or PA4
evaluator thresholds as PA#3 blockers without an authoritative requirement.

**Changed:** Reclassified R1--R6 as `NOT VERIFIED` against the unavailable
original PA#3 rubric while retaining their passing implementation/test evidence;
R7/R8 remain local evidence with rubric status not verified. Moved deployment,
tag, ZIP, secret-scan and live-walkthrough work to a packaging handoff for Công.

**Kept:** 163/163 full tests, focused PA2/G1/G5/persistence results, direct
Quality and Sandbox success on `08cac125`, and the recorded evaluator result of
40 pass, 15 violation, 47 unsure, 40.5% recall, zero wrongful deductions and
exit 1.

**Rejected:** Claiming evaluator thresholds are PA#3 requirements, treating a
missing public deployment as an implementation defect, or changing source,
tests, evaluator data, labels, predictions or CI.

**Validation:** After this scope correction, `npm run lint`, `npm run format:check`,
`npm run typecheck`, `npm test` and `git diff --check` all exited 0. The full
suite passed 163 tests with zero failures or skips. No commit, push or merge was
performed.

## PA#3 public deployment and frontend release

- **Codex — Kept:** Azure systemd deployment, hashed synthetic bearer authentication,
  Caddy HTTPS, and an automated walkthrough against the real public API.
- **ChatGPT — Kept:** E2E debugging and frontend integration guidance.
  **Claude — Kept:** React and TypeScript UI for the existing product endpoints.
- **Changed:** Công updated the polling loop to wait for constraint results after
  a judge verdict appears. The first attempt checked reviews too early. The
  recovered submission persisted once, and a subsequent run passed the full
  workflow against a fresh lab. Release CI checks the frontend separately.
- **Rejected:** Seeding completed verdicts or exposing model evidence to students
  to simplify the walkthrough. The public run created a lab and judged all
  three submissions through the Worker.

The committed Groq-only run used `openai/gpt-oss-120b` and 39 real calls for
47 submissions. At published Developer rates used for the estimate,
`(48,315 × 0.15 + (6,861 + 3,317) × 0.60) × (80/47) / 1,000,000`
is about USD 0.02273 per 80 submissions. Free-tier estimated cost is USD 0.
Actual billing was not independently verified.

- **Changed in release verification:** Hosted CI reproduced a runtime OOM
  reported as RE. The judge supervisor now reads the container cgroup OOM
  counter after the student process exits. A normal student exit cannot
  stand in for the reserved OOM status. The cancellation and crash tests
  still wait for the real student process before triggering their checks.

## 1 December 2026 — Quota, queue and checker admission

Thịnh (23120200) used Codex to inspect the released baseline, create red
admission regressions, harden shared quota accounting and prepare fresh-model CI.

**Changed.** Daily token limits now span labs and survive process restarts.
The ledger denies nonzero projected charges under the approved free-only policy.
Submission admission bounds queued, leased and retrying work in its existing
transaction. The CLI validates deductions, refuses empty input or an unusable
model-on profile, protects data files and writes results through an atomic rename.

**Rejected.** An initial output-path guard refused all files within a dataset
directory and failed the published legacy tests. The narrower guard preserves
ordinary top-level predictions while protecting source and scoring data. The
guard mutation for the timeout initially used a later deadline against a fake
that never resolved. That still timed out. A new regression uses a finite, late
valid result and fails when that deadline is extended in an isolated copy.

**Evidence.** The published 128-file manifest verifies. Model-off official
predictions have 102 pairs with zero wrongful deductions, 15 caught violations
and 47 unsure. Four independent exercises add 80 labelled pairs, for 100 own
pairs total. The new set passes model-off scoring. The offline suite has 197
passing tests with zero skips. All five isolated guard mutations fail their
targeted assertion and pass after restoration. No fixture labels or scorer were
edited to make a result pass.

The hosted real-model job reported a missing approved environment profile.
This is a configuration failure. It establishes no scored real-model result.

## 2 December 2026 — PA4 Human Gate G1.1 foundation

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Establish the durable database foundation for PA4 Human Gate
verdict persistence without activating partial sampling or weakening the
existing publication gate.

**Changed:** Added checksum-tracked migration 006 with durable lab sampling
lifecycle and membership tables plus review-obligation records. Checker
completion now creates an obligation atomically with each immutable original
verdict and legacy review. Existing pass verdicts remain `legacy_all` until
the future sampling policy is implemented; violation and unsure verdicts are
classified mandatory.

**Kept:** The worker/checker contract, original `verdicts` evidence and
reasons, all-review publication readiness, student pre-publication privacy,
lease fencing, quota accounting and five legacy bearer accounts.

**Rejected:** Activating a 10% sample before final-population freeze semantics
and tests exist, modifying historical verdicts or reviews during migration,
or exposing Human Gate internals through student APIs.

**Validation:** A new G1.1 test began red (4 failures due to missing schema),
then passed 4/4 after implementation. Targeted foundation plus queue tests
passed 25/25. `npm run lint`, `npm run format:check`, `npm run typecheck` and
`npm test` exited 0; the complete backend suite passed 201 tests with zero
failures or skips. Docker/Linux sandbox and paid model runs were not invoked.

## 2 December 2026 — PA4 Human Gate G1.2 sampling

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Changed:** Added migration 007 and a server-side sampler that derives its
candidate pass verdicts from current counted AC heads with complete checker
sets. It uses cryptographic entropy in production, rejection sampling for an
unbiased index, canonical candidate order, and one SQLite transaction to freeze
the population fingerprint, seed digest, membership, and sample metadata.

**Kept:** No HTTP sampling endpoint, no client seed, no student-visible sample
data, and the legacy all-review publication gate. Sampling rejects pre-deadline
or incomplete populations.

**Rejected:** `Math.random()`, per-student rounding, query-order selection, and
activation of the partial sample as a replacement for the existing review gate.

**Validation:** Human Gate foundation and sampling tests passed 6/6. The full
offline backend suite passed 203 tests with zero failures or skips; no paid
model, deployment, or Docker/Linux sandbox run occurred.

## 2 December 2026 — PA4 Human Gate G1.2.1c persistence and atomicity

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Changed:** Added migration 008 with a database trigger that requires each
sample membership to reference a pass verdict from the same lab and counted
submission. Added database-backed regressions for restart/replay stability,
zero-pass samples, duplicate and cross-lab membership rejection, rollback
after metadata and partial membership failures, and independent SQLite
connection contention.

**Evidence:** The new cross-lab insertion regression failed against migration
007 because SQLite accepted that invalid membership. It passes with migration 008. Finalization contention returns the existing retryable unavailable result;
after release, the winner commits one frozen sample and the other connection
replays it. Trigger-based fault injection leaves no metadata or membership
rows after rollback; retry succeeds. The complete offline backend suite passed
210 tests with zero failures or skips. No live model, deployment, or Docker
run occurred.

## 2 December 2026 — PA4 Human Gate G1.3 lifecycle

**Changed:** Finalization now atomically turns selected current pass
obligations into `sampled_pass` and invalidates non-selected legacy pass
obligations. The TA queue reads only active obligations. Submission admission
refuses a frozen Human Gate lab, preventing counted-head changes or sample
rerolls after finalization. Existing Publish remains conservatively all-review
and fail-closed pending G1.4.

**Validation:** Lifecycle regressions cover sampled/non-selected pass
obligations, stale-review refusal and frozen-population admission denial.
Targeted queue, publication and Human Gate checks passed 60/60; the complete
offline backend suite passed 211 tests with zero failures or skips.

## 2 December 2026 — PA4 Human Gate G1.4a publication fixture compatibility

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Complete the existing migration-009 implementation and restore
the backend regression suite without adding G1.4b/G1.4c acceptance scenarios.

**Changed:** Registered migration 009, which persists a publication policy:
historical published labs without Human Gate metadata become
`legacy_all_review`, while PA4 Human Gate publications retain their policy and
unpublished/new labs require `human_gate_v1`. Publish now fails closed for
missing Human Gate metadata under that policy. Reworked affected HTTP and
workflow fixtures to complete the real submission, checker, sample-finalization
and active-obligation review lifecycle. The review score finalizes after active
obligations are decided, so invalidated non-sampled passes do not block it.

**Kept:** Published historical receipts, PA3 bearer/API behavior, premature
Publish rejection tests, migration 001--008, all Human Gate data privacy, and
the user-owned `src/checker/hard-rules.ts.orig` file.

**Evidence:** The initial backend run had 18 failures: 16 legacy publication
fixtures bypassed the new Human Gate lifecycle and two workflow fixtures had no
frozen sample. A subsequent full run exposed one PA3 completed-review fixture;
it passed after real finalization was added. A lint run exposed one unused
helper receipt and was corrected. The final quality gate passed: lint,
format check, typecheck, `npm test` (211 pass, 0 fail, 0 skipped), and
`git diff --check`.

## 2 December 2026 — PA4 Human Gate G1.4b frozen readiness acceptance

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Continue from the approved G1.4a baseline with the frozen Human
Gate acceptance matrix, stopping before the separate G1.4c atomicity and
concurrency scenarios.

**Changed:** Added a production-repository regression with three independent
115-verdict populations. Each contains 100 pass, 10 violation and 5 unsure
verdicts. Finalization selects exactly 10 passes, leaves 90 non-selected pass
obligations invalidated and unreviewed, and activates exactly 25 obligations.
Each run holds back one different required type (violation, unsure, then
sampled pass), observes failed-closed Publish, completes that real TA decision,
and then publishes all 115 counted submissions.

**Kept:** The policy, sample identity, original verdicts, configured deduction
source, PA3 HTTP contract coverage, and G1.4a compatibility fixtures. No
production code, migration or Human Gate enforcement was weakened. G1.4c fault
injection and new concurrency coverage were deliberately not started.

**Evidence:** The new acceptance test passed directly. Focused Human Gate,
Publish, PA3 integration and queue suites passed 66/66. The final quality gate
passed lint, format check, typecheck, `npm test` (212 pass, 0 fail, 0 skipped)
and `git diff --check`. No real-model, deployment or frontend work ran because
this backend-only checkpoint did not change frontend contracts.

## 2 December 2026 — PA4 Human Gate G1.4c frozen publication atomicity

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Asked for:** Verify frozen Human Gate publication fault handling,
idempotency and the applicable existing independent-connection concurrency
coverage without weakening readiness or changing architecture.

**Changed:** Extended the real HTTP Publish contract fixture, which now uses a
frozen Human Gate sample, to fingerprint sample metadata and membership before
controlled failures. Audit insertion failure (after receipt and mark writes)
and new `published_marks` insertion failure (before audit) both roll back the
publication artifacts. Each test verifies the frozen sample is byte-stable,
then removes only its test trigger and confirms one successful receipt, one
audit event and a byte-identical replay.

**Kept:** Existing independent SQLite lock/contention tests, the 24-request
publication convergence test, post-publication review refusal, all frozen
review-set checks, and the fail-closed policy. No production code, migrations,
or review readiness conditions changed.

**Evidence:** The Publish contract passed 26/26, including both injected
publication-stage failures. Focused Human Gate, PA3 integration, Publish and
queue coverage passed 67/67. The complete backend quality gate passed lint,
format check, typecheck, `npm test` (213 pass, 0 fail, 0 skipped) and
`git diff --check`. No frontend or real-model run was applicable.

## 2 December 2026 — PA4 Human Gate G1.5 and G1.6 published results

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Changed:** Added checksum-tracked migration 010 and the additive
`GET /v1/submissions/{submissionId}/result` contract. The Publish transaction
now snapshots each current counted submission's final judge status, prepared
mark, configured deduction amounts for confirmed human violations, and
publication time. The student endpoint reads only this immutable snapshot.
It requires the owning student; it returns no pre-publication record and never
serializes AI verdicts, evidence, unsure reasons, review state, provisional
marks/deductions, or Human Gate sampling metadata. The compatible API contract
is documented in `docs/contract/published-results.md`.

**Kept:** Existing PA2/PA3 receipts and marks, historical published labs,
Migration 009 policy behavior, demo bearer accounts, frozen review obligations,
and fail-closed publication checks. No model/checker output can write a mark:
published deductions come from the persisted constraint snapshot and an
authorized human `violation` decision only.

**Changed after evidence:** The first new targeted run failed four tests with
SQLite `near "constraint": syntax error` while inserting the publication
snapshot. `constraint` was a reserved SQL token used as an alias. It was
renamed to `constraint_item`; the direct targeted rerun passed 4/4, including
the existing 115-verdict G1.4b regression.

**Rejected:** Returning live review/checker rows from the result endpoint,
granting TA/admin result reads, deriving deductions from checker/model text,
or adding a client-controlled result/sampling parameter. There is no frontend
consumer change because the endpoint is additive and no existing UI consumes
this result resource.

**Evidence:** `published-results.test.ts` proves pre-publication 404 privacy,
own-result HTTP access, same- and cross-class student 404, TA/admin 403, unauthenticated 401,
GET-only routing, configured-deduction snapshot integrity, byte-stable Publish
replay, rejected late review mutation, and database-reopen persistence.
`human-gate-review-publication.test.ts` uses independent SQLite connections to
hold a write transaction while Publish receives retryable 503 with no receipt,
then proves stale review versions conflict and Publish stays blocked until all
real active obligations are completed. Existing tests map the remaining R4
requirements: `human-gate-foundation.test.ts` covers immutable verdicts,
sampling sizes/seeds/restart/isolation/deadline/processing and stale heads;
`human-gate-publish-readiness.test.ts` proves 100 pass + 10 violation + 5
unsure yields 10 sampled passes and exactly 25 required reviews, leaving 90
non-sampled passes unreviewed; `publish.contract.test.ts` covers authorized
HTTP Publish, 24-request convergence, rollback and idempotency; and
`queue.persistence.test.ts` covers checker/mark boundaries and PA3 durability.

**Validation:** Focused Human Gate/Publish/result tests passed 46/46. The full
backend suite passed 218 tests with zero failures, skips, or todos.
`npm run lint`, `npm run format:check`, `npm run typecheck`, and
`git diff --check` passed. The frontend additive-contract regression passed
lint, format, typecheck, 22 tests, and `npm run build`. No real-model,
deployment, or Docker/Linux sandbox run occurred.

## 2 December 2026 — PA4 G2 persistent authentication and sessions

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Changed:** Added migration 011 for credential metadata, opaque session and
CSRF-token hashes, safe authentication audit records and bounded login
throttles. The new HTTP routes are login, current account, logout, password
change and feature-controlled student registration. Account passwords use
scrypt with a random 16-byte salt, fixed bounded parameters and no plaintext
storage. Sessions persist in SQLite and are idle/absolute-expiring, revoked on
logout, disablement, password change and role change, and rotated after a
password change. Existing Bearer authentication remains supported unchanged.

**Security policy:** Cookies are `HttpOnly`, `SameSite=Strict`, path-rooted and
are `Secure` under production startup. Login and registration require a
trusted same-origin request. Cookie-authenticated state changes require both a
same-origin `Origin` and a session-bound CSRF header. A simultaneous Bearer
credential is accepted only if it resolves to the same identity. Registration
is disabled by default, creates only a Student with no enrollment, and ignores
client role fields. Demo Bearer identities remain separate from persistent
account/operator data.

**Changed after evidence:** The first new authentication run failed four tests
because `account_credentials` had thirteen placeholders for twelve columns.
After correcting that INSERT, duplicate registration still exposed a SQLite
constraint as 500 and cookie/Bearer conflict was not enforced on `/auth/me`.
The constraint is now mapped to validation and every session-auth route rejects
conflicting credentials. The final targeted suite passed 7/7.

**Rejected:** Plaintext or reversible passwords, raw session/CSRF token
storage, self-registered TA/Admin roles, credential data in audit payloads,
CSRF exemptions for legacy mutation routes, and a second identity database or
external session service.

**Evidence:** `auth-session.test.ts` exercises controlled registration,
salted hashes, generic rejected login, cookie flags, restart persistence,
idle/absolute expiry, logout, disablement, password rotation/revocation,
same-origin and cross-session CSRF denial, cookie submission protection,
Bearer compatibility, credential conflicts, throttle behavior and role-change
revocation. Targeted authentication, authorization, Human Gate, queue and
published-result regressions passed 52/52. The final backend suite passed 225
tests with zero failures, skips or todos; lint, format check, typecheck and
diff check passed. Frontend lint, format, typecheck, 22 tests and production
build passed. No real-model, deployment or Docker/Linux sandbox run occurred.

## 2 December 2026 — PA4 G4 P0 real workspace continuation slice

**Tool:** OpenAI Codex, PowerShell, Git, Node.js 24.11.0 and npm.

**Changed:** Extended the existing cookie-session client without changing the
legacy bearer mode. A successful cookie login records only a non-secret
session-mode marker in `sessionStorage`. On a subsequent reload, that marker
causes the application to recover `/v1/auth/me`, obtain a replacement CSRF
secret through the same-origin authenticated `POST /v1/auth/csrf`, and route
according to the server-confirmed role. Legacy console initialization has no
marker and therefore makes no hidden recovery request. Logout, a rejected
recovery, and an HTTP 401 remove the marker and abort cached client work.

**Changed:** Added the narrowly-scoped authenticated CSRF-refresh route. It
requires the persistent cookie session and same-origin request, rotates the
stored CSRF hash, and returns a newly generated secret. It does not loosen
CSRF requirements for any existing mutation route.

**Changed:** The TA overview and create-lab screen now use actual scoped
`GET /v1/classes` and `GET /v1/labs` responses, eliminating normal-workflow
manual resource ID entry. Student work now loads the enrolled lab list and
the authorized workspace statement/constraints through the production API;
it continues to submit only user-entered C++ with an idempotency key and does
not display checker verdicts, review evidence, or unpublished deductions.

**Kept:** Existing bearer compatibility, fail-closed Human Gate endpoints,
CSRF header handling, in-memory sensitive session state cleanup, and the
untracked `src/checker/hard-rules.ts.orig` file. This is a P0 partial slice:
the existing review/publish and submission-status pages remain available, but
Admin management, persisted per-user drafts, and a full browser-backed E2E
fixture were not implemented in this slice.

**Evidence:** Frontend lint, Prettier check, TypeScript, Vitest (22/22), and
production build passed. Backend lint, TypeScript, and full `npm test` passed
after the CSRF route change; backend formatting was rerun after its final
format-only patch. No browser E2E or screenshots were available in this run.

## 2 December 2026 — PA4 G4 continuation: Human Gate publish summary and student drafts

**Changed:** The TA Publish screen now requests the authoritative Human Gate
summary for the selected lab. It shows original verdict, category, sampled and
non-sampled counts plus required/completed/pending reviews, and displays server
blocking reasons. The normal Publish control is disabled whenever the server
reports `publicationReady: false`; the server remains authoritative on submit.

**Changed:** Student C++ drafts are persisted only under a namespaced
`user-id + lab-id` browser key and restored only for that same authenticated
identity/lab. A successful submission clears that key. No checker verdict,
human review, evidence, provisional deduction, or published mark is written
into the draft store.

**Evidence:** Frontend lint, formatting, typecheck, Vitest (22/22), production
build and `git diff --check` passed. This remains partial G4 work: the Admin
management UI, authoritative submission-history/result UI, focused recovery
tests, browser E2E and screenshots remain outstanding.

## 2 December 2026 — PA4 G4a student results and admin workspace

**Changed:** Student submissions now list each enrolled lab's scoped, bounded
server history and select a server-returned submission without requiring a
manual UUID. The published-result request is separate: it renders a result
only when `GET /v1/submissions/{id}/result` succeeds; its normal 404 path is
shown as pending publication and never derives marks/deductions from judge or
checker data.

**Changed:** Replaced the Admin placeholder with real `/accounts`, `/classes`
and membership API calls. It supports permitted role/status updates, class
create/rename, member listing, TA assignment and student enrollment/removal.
The UI does not offer credential provisioning and disables actions for demo
accounts; server authorization remains authoritative.

**Evidence:** Frontend lint, Prettier, TypeScript, existing Vitest 22/22,
production build and diff check passed. Focused new UI tests were not added in
this execution, so this checkpoint remains partial despite the verified UI
implementation.

## 2 December 2026 — PA4 G4a frontend contract regressions

**Changed:** Added three focused client-contract regressions for the G4a
screens. They verify bounded scoped submission history and separately fetched
official results, the exact role/status/class/membership mutation routes
including URL encoding, and distinct forbidden versus network errors.

**Kept:** The tests use mocks only at the `fetch` boundary and do not import
fixtures into production code. They do not expose checker evidence,
provisional deductions, credentials, or sample metadata.

**Evidence:** Vitest passed 25/25 (the pre-existing 22 plus three new tests).
Frontend lint, Prettier check, TypeScript, production build and diff check
passed. Browser E2E and backend work were outside this test-only checkpoint.

## 2 December 2026 — PA4 G4b TA submission list slice

**Changed:** The TA review workspace now loads the bounded authoritative
submission list for the selected lab in addition to the active Human Gate
review queue. Its summary exposes the current submission count while the
existing review screen continues to use production source/evidence, versioned
review decisions, stale-conflict refresh and server-authoritative Publish
readiness.

**Evidence:** Frontend lint, Prettier, TypeScript, Vitest 25/25, production
build and diff check passed. Account Settings/password change/controlled
registration screens remain unimplemented, so G4b is partial.

## 2 December 2026 — PA4 G4b account settings slice

**Changed:** Added a cookie-session Account Settings route showing only the
server-confirmed username and role. Password changes send the current and new
password to the G2 endpoint with the session CSRF token. On success the
returned CSRF secret replaces the current client session secret; no password,
hash or opaque session token is persisted or rendered. Legacy bearer remains
read-only in this screen.

**Evidence:** Frontend lint, Prettier, TypeScript, Vitest 25/25, production
build and diff check passed. Controlled registration UI is still pending, so
G4b remains partial.

## 2 December 2026 — PA4 G4b controlled Student registration

**Changed:** Added a registration mode to the existing cookie login screen.
It accepts only username, display name, password and confirmation; it exposes
no role, enrollment or execution options. The server remains responsible for
the disabled-by-default feature flag, duplicate handling and Student-only
account creation. Successful registration returns the user to login and all
password fields are cleared.

**Evidence:** Added a UI regression for disabled registration and exact
Student-only payload. Frontend Vitest passed 26/26; lint, Prettier, TypeScript,
production build and diff check passed.

## 2 December 2026 — Hosted Eval quota pacing

Thịnh used Codex to inspect the scored hosted attempt at `6818dd6`.
The artifact showed two completed Groq calls and 47 local quota denials before
dispatch. The runner slept only after a provider call and continued immediately
after a local denial, so later submissions reached the same full window.

**Changed.** The rate limiter now reports the next eligible minute-window slot
when the daily limits and request size permit it. The serial Eval runner waits
for that slot within its existing job time budget and retries the same submission.
It records the final prediction once. A fake-provider regression checks the
window boundary, counts dispatches and verifies the lab call budget.

**Rejected.** Increasing account quotas, retrying HTTP rate limits or uncertain
dispatches, and changing evaluation labels or thresholds. The retry path uses
only a local pre-dispatch minute-window signal. Daily exhaustion and oversized
requests remain visible failures.

## 2 December 2026 — Cleanup evidence and Eval time budget

Thịnh used Codex to review the hosted run at `79df17b`. All 39 official
semantic requests dispatched. One compliant cleanup constraint was flagged
with an owning container declaration as its sole evidence. Two additional
cases hit the runner's 25-minute retry cutoff before their minute windows opened.

**Changed.** Semantic guidance treats cleanup separately from manual allocation
and accounts for destruction at scope exit. When a cleanup rule accepts
destructors, an owning value-container declaration alone is insufficient evidence
for a violation. A fake-provider test reproduced the false deduction before the
guard. Separate tests verify the same declaration can still support a manual
allocation violation and a raw allocation remains admissible leak evidence.

The runner now allows 26 minutes 30 seconds for prediction generation in the
existing 28-minute CI job. Inter-call spacing derives from the approved RPM
and the rolling limiter still checks all configured quotas. No dataset, labels,
evaluator thresholds or account caps were changed.

The hosted cleanup verification at `44d3a17` passed the official dataset
with 0 wrongful deductions, 37/37 violations caught, 4/102 unsure, and no
missing pairs. The [same CI run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46709027008)
failed its combined score because seven own-case requests reached the runner
deadline before local quota reopened. The scorer and all 202 prediction rows
were retained. The CI job now allows 40 minutes for the four datasets, with a
38-minute prediction deadline. The grading CLI and published account limits
retain their existing time and quota settings. The longer run awaits sufficient
approved daily quota before dispatch.

## 2 December 2026 — Direct macro-call recognition

Thịnh used Codex to inspect the failed own-case prediction and reproduced the
miss offline before the implementation change. A directly qualified object
macro now counts when used as a call under a known active definition. Evidence
points at the invocation line. Conditional definitions, removed macros and
qualified macro tokens do not independently prove that violation.

The independent regression went red before the change and passes afterward.
Existing routing tests now expect that proved call to be a hard-rule violation.
Malformed rules still abstain and neither route invokes the semantic model.
The official 128-file integrity check passed. The unchanged own case is now
caught at line 13 by the original evaluator.

## 2 December 2026 — Ownership evidence from an alias

[Hosted Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46815909181) produced all 202 prediction rows. The official set caught 37/37 violations with 6 unsure and one wrongful cleanup deduction. All 33 violations in the own sets were caught with zero wrongful deductions. The run recorded 49 provider request IDs and 75,193 input, output and reasoning tokens in the approved free profile.

- Changed: independently reproduced the faulty verdict with a fake model. The new guard abstains when the sole cleanup evidence is a recognized standard owning alias declaration and ordinary mutations of that value, and the source has no visible manual storage operations. Two new regressions failed before the guard and pass after it. A custom alias or a raw allocation remains outside this new rule.
- Rejected: changing the labelled examples or crediting the archived replay as a green hosted job. Replaying the guard on the saved official outputs changed one violation to unsure. The unchanged scorer reported 0 wrongful, 37/37 caught, 7 unsure and 0 missing. This used no new provider calls. A fresh run still needs available quota.

## 2 December 2026 — Marking checker quota deadlines

- Changed: shared the quota-window retry between the hosted scorer and the Docker checker. The marking image enables it for model-on runs and caps model work at 28 minutes. Local minute-window denials wait before one admission retry, subject to a second attempt for clock drift. A fake transport verified the wait, a daily cap, an upstream throttle, the deadline and complete hard-rule and unsure rows.
- Rejected: replaying a request already dispatched, raising provider caps, or using a real key for regression tests. The local tests use a simulated clock and no network.

- Changed: quota windows and retry cooldowns now use elapsed monotonic time. In a Docker HTTPS rehearsal, the wall clock drifted during the first minute wait. The new fake-clock cases exercise forward and backward wall-clock changes while preserving the minute cap. Audit timestamps and durable ledger timestamps remain wall-clock values.

## 2 December 2026 — Defensive admission verification

Thịnh used Codex to expand CLI and sandbox coverage with disposable fixtures and
synthetic transport. The new CLI tests found six failing cases before the fix:
empty rules, bad UTF-8 in two input roles, a redirected solution directory,
blank constraint fields, and an oversized source. Input reading now checks
canonical containment, regular files, UTF-8 and size. Both published and
single-problem layouts are retained.

The sandbox admission tests exposed acceptance of a blank submission identifier
and acceptance by coercion of array-valued image digests and run IDs. The
validator now rejects those shapes. Fake engine attestation exercises incorrect
network, user, privilege, resource, mount and environment settings before
execution and verifies cleanup without launching student code.

The offline CLI provider suite covers failed transport, schema, original
evidence, logs, privacy and provider quotas using a subprocess fake. Provider
credentials or requests from the environment are excluded from this test
profile. These are unit and contract checks. Real Docker acceptance and live
model scoring are recorded separately.

## PA4 validation diagnostics and offline coverage

- Changed: CLI input errors now identify the invalid argument or constraint row without printing untrusted values. Three focused tests failed before the fix and passed after it. Added independent CLI checks for missing options and inputs, non-array constraints, deduction bounds, output preservation and evidence at the first line.
- Rejected: echoing parser errors or malformed IDs to stderr. Those values can contain private data, and the input category or row index is enough to locate the mistake.

## PA4 build and test dependency audit

- Changed: updated the locked ESLint dependencies cross-spawn and minimatch and moved the frontend test runner to Vitest 4.1.12. Fresh npm audits returned zero findings for both workspaces. The project runtime is Node 24.11.0. It passed the frontend typecheck, lint, formatting, 22 tests and production build.
- Rejected: removing browser storage assertions to accommodate a different Node version. The assertions pass with jsdom on the pinned runtime.

## PA4 network-restricted marking image

- Changed: the checker image enables Node's proxy environment support. A local fake CONNECT proxy inside a network-disabled container saw no requests under the old startup configuration. With proxy handling enabled, it saw only api.groq.com:443 and the checker returned a complete unsure prediction when the fake proxy refused the tunnel.
- Rejected: turning off TLS verification or treating a local proxy check as a held-out score. Real marking still needs the approved provider profile and a timed run through the actual marking network.

## PA4 checker coverage and process recovery verification

- Changed: expanded the offline checker suite to 100 cases across the three CLI files. New cases cover malformed provider envelopes, missing credentials and unsafe profile settings, evidence across multiple source lines, private data, larger complete output, safe paths and the original scorer on independently generated input.
- Changed: gave healthy test worker subprocesses a realistic lease while retaining the short lease on the killed process. The all-suite run had once observed two attempts and no persisted verdict set under a 500 ms recovery lease. Three fresh focused runs passed afterwards. Production lease settings and the persistence assertions are unchanged.
- Rejected: raising live provider limits or reusing stored predictions to make verification pass.

## PA4 integration pilot

Changed: connected durable sample finalization to an owning-TA POST action and
the Publish UI, keeping GET read-only. Updated the public runner to compare
all current verdicts with mandatory reviews and the server sample, then verify
published student results. Fixed budget visibility to count unresolved bounds
and avoid declaring a free-only zero-cost policy exhausted before any usage.
Rejected: changing expected sampling identities or consuming real-model quota
for the integration pilot.

## 2026-12-02 — PA4 checker and verification tooling (Công, Codex)

Changed: conservative handling of indirect banned callable invocation; ownership-loss
evidence guards for scoped standard owners; generic semantic prompt guidance.
Tests preceded the two implementation fixes (6a4a576, 672a683 → d17eac0).
CLI interruption now writes complete safe predictions through the shared checker.
Added frozen provenance and a single-process three-run evaluation/comparison tool,
child-only guard mutations, route/role authorization cases, frontend session contracts,
and trusted operator TPD validation that preserves uncertain reservations.

Kept: hard-rule precedence, exact original-source evidence, schema and 30-second
provider deadline, zero monetary cap, immutable data/scorer, TA-only deductions,
production provider order and all existing reservation/settlement rows.
Rejected: auto-passing all RAII, accepting invented evidence, resetting quota counters,
claiming static registrations are distinct coverage, and using historical PA3 quality
as proof for changed PA4 checker behavior.

Actual pilots: callable aliases 3/3; new ownership cases 5/5; interruption 1/1;
comparison 7/7; operator policy 2/2; selected API cases 3/3; frontend session subset
4/4. Evidence mutation: baseline pass, mutant assertion failure, restored pass.
A broad discovery command accidentally executed 463 tests without Docker setup:
432 passed, 31 failed. This is retained as an execution mistake, not Sandbox evidence.
The subsequent required root regression executed 573 tests: 572 passed and one
failed because blank optional TPD entries disabled a synthetic profile. The template
now documents optional TPD as comments; the unchanged failing assertion passed on
focused retest. Final hosted results must be checked separately.

Exactly one synthetic real Groq request returned HTTP 200, pass and valid evidence:
693 input / 89 visible output / 58 reasoning tokens, 1242 ms, request and response IDs
retained in runs/pa4-pilot. Free estimate USD 0; actual billing unavailable. No real
student data, API key or private instructions appear in that artifact. No full evaluation
was repeated. Read-only production verification still reported backend 5c0fba1;
this candidate was not deployed. Full quality, repeated runs, marking rehearsal,
production TPD approval, coverage certification and assigned red-team work remain pending.

Hosted candidate f6670b7 passed backend tests, lint, root format and typecheck;
frontend stopped at its separate formatter. Applied that frontend formatter without
changing assertions. Final CI on the successor remains to be observed.

Sonar review identified a complex ownership regex, serial-await clarity, CLI-controlled
output paths in manual tooling and inventory helper complexity. Replaced the new regex
with staged parsing, kept checker dispatch serial through a promise chain, fixed manual
artifact destinations and split inventory counting. Ownership subset 5/5 and interruption
1/1 passed again. No guard, timeout, model profile or assertion was relaxed.
Hosted 491f95c executed backend 573/573 and frontend 40/40 successfully; final successor
must retain its own hosted results. These totals are executions, not distinct coverage.

The duplication gate identified repeated catalog table structure. Moved the same 90
unchanged inputs/expectations into a JSON fixture; assertions and behavior remain
unchanged. Four representative catalog cases passed after extraction. This is data
separation, not removal or weakening of security tests.

## 2026-12-02 — PA4 finalization pilot and evaluation preparation (Công, Codex)

Changed: added an exact risk-based selection manifest and reproducible pilot runner;
no assertions weakened. Initial selection executed 208/208 PASS on 7f07e6c (170
backend, 28 isolated Sandbox including M1–M9 and controls, 10 frontend), no leftovers.
Added one comparator regression to allow the official portion of a full CI evaluation
to count as one repeat while still requiring identical checker SHA, model config and
official input digest. Auxiliary datasets are explicitly separate; no predictions are
combined. Comparator 8/8 PASS. Final selected manifest is now 209 scenarios.

Kept: production fallback order, original scorer/data, all budget and exact evidence
guards. Rejected: counting filtered frontend tests as selected skips, spending quota
on duplicate full own-case evaluations just to compute official variability, and
claiming published quota tables prove private remaining account usage. Owner reports
free Groq 1000 RPD/200000 TPD; published free limits and prior actual headers agree.
The manual profile uses smaller 20 RPM/200 RPD application caps and shared serial
execution. Remaining usage is still subject to actual provider response enforcement.
External marking profile prepared outside repository with existing authorized key;
no new dedicated credential has been provisioned and no key value is logged.

Evaluation provenance fix: the real-model job checks out the reviewed PR head SHA
explicitly rather than GitHub's synthetic merge SHA. This makes CI run 1 and local
repeats comparable at the identical checker commit. Fork source remains rejected
before access to the protected environment. Main protection is unchanged.

## 2026-12-02 — production cutover and provisional delivery (Công, Codex)

Owner override changed priority to deployment, documentation and the two submission
files; all further comprehensive evaluation/acceptance was delegated to Thinh.
No additional inference or public E2E was initiated after that override.

Actual completed Eval CI 46876446174 at frozen checker 5b90cb6: 102 official pairs,
0 wrongful, 100% recall, 1.96% unsure; all three own sets (100 pairs) passed their
original scorer. It used 49 dispatched calls and 78578 measured tokens including
reasoning exactly once. Reference Developer prices were corrected from stale .15/.60
to the provider's current .33/.71 per million; free estimate remains USD 0 and actual
billing is unavailable. No labels, scorer or official files were changed.

The local repeated-run attempt stopped at 94 pairs after a connection-classified
failure (10.623 seconds). Preserve all 35 attempts, the partial score and the 8494-token
uncertain bound. Its root cause is undetermined; the old metadata observer could also
misclassify a non-JSON body. Added a response-preserving observer helper with 4/4 fake
regressions before the override; no real retry was made. Fixed post-processing for
proven hard-only datasets without call logs (10/10 regressions) and restricted the
manual Eval driver's output destination (1/1 regression). These are not checker
semantics changes. Rejected fabricating a completed third run, treating review-required
as a quality-red merge block, or discarding uncertain usage to continue.

The owner confirmed fixed CI and local Groq keys belong to two independent accounts.
Recorded scope interpretation separately, preserving the original combined ledger and
all cache-backed settlements/uncertain charges. No credential was rotated or reset.

Deployed the already built 5b90cb6 backend/Worker/frontend to the existing Azure host.
Fresh private backup: /var/backups/leetkob/pa4-cutover-20261202T131704Z. Migrated through
011, preserved original users/submissions/reviews and all 16 quota reservations, retained
legacy bearer accounts, and provisioned five private synthetic login credentials without
changing user identities. HTTPS UI 200, unauthenticated API 401, version SHA and process
working directories match; API/Worker/Caddy active with zero restart failures. Groq is
ready with MODEL_OFF=0, free-only USD 0; Gemini/NVIDIA keep original keys/order but remain
ineligible because limits are unverified. Their approved internal 1000-token/day bounds
are not presented as provider quotas. No cloud resources were added or resized.

Initially prepared PA4's six-row provisional 70-point assessment, subsequently replaced
by the owner-proposed 99-point allocation below. Held-out performance is explicitly a dev-
based estimate, red team is unassigned, repeated evaluation and full public QA remain
pending. The existing PA3 assessment is archived, not rewritten in submitted tags.
The provisional ZIP includes reachable Git history and excludes environment/key files,
private data/backups, caches and external instruction materials. The real authorized
Groq marking profile is delivered separately, never printed or committed.

Owner-requested assessment change: the team lead requested a 99-point total. Recorded
99 as an explicitly owner-proposed claim, with the unverified bands and missing red-team
report prominently disclosed. Rejected inventing a report, a third evaluation or evidence
that supports unearned points. Actual metrics and readiness statuses remain unchanged.

## 2026-12-02 — submission documentation and packaging (Công, Codex)

Changed: reviewed outstanding observer/tooling fixes, tests and safe evidence;
consolidated the rubric report, deployment record, red-team status and marking/QA
handoff. Kept 99 as the planning target; the submission claims 71 (16+19+16+15+0+5)
based on the official bands and existing evidence. Corrected stale preparation-only
text after the actual production cutover. No comprehensive tests, evaluation or public
E2E were restarted for packaging. Existing failed attempts and uncertain accounting
remain recorded. No source runtime changes or unnecessary redeployment were made.

Rejected: claiming red-team points without an assigned target/report, treating a
partial repeat as complete, claiming a private held-out result, or bypassing main's
required checks/code-owner approval. The newly observed publication-writer branch
130d226 is handed off for review rather than silently integrated without testing.
Marking credentials remain a separate private attachment, never in Git or the ZIP.

Preserved raw finalization capture bytes through Git/formatter attributes; TAP diff
whitespace and synthetic input snapshots are retained rather than reformatted.
Source/test formatting and lint requirements remain unchanged.

## 2026-12-16 — PA5 baseline and appeals design (Công, Codex)

Task: prepare the existing product for appeals, automatic judge status and
operational verification. Base `c799783d59aacb667d1bf57c72078a437497a01a`.

Changed: drafted the appeal contract and its acceptance checks, and ignored
the private marking access file. The design keeps the original publication
receipt and adds an effective mark backed by audited TA decisions. The
student's seven-day window and final rejection follow FAQ-13 and FAQ-14.

Checks: Node 24.11.0 typecheck passed. The original manifest verified 128
official files and the focused published-results suite passed 4/4. These
checks establish the pre-change publication baseline.

Rejected: changing the published snapshot in place and reopening rejected
appeals in the student workflow. Identified an outstanding publication-writer
migration proposal in PR #37 that must be reconciled before schema release.

## 2026-12-16 — student judge status pilot (Công, Codex)

Task: keep the existing student status panel updating through extended queue
delays and temporary backpressure. Base `c799783d59aacb667d1bf57c72078a437497a01a`.
Added three focused component regressions. The first harness attempt lacked a DOM
and then a required Toast provider. Corrected the harness setup and left the
behavioral assertions unchanged. The baseline then failed the long-job and
HTTP 429 cases while the permanent authentication error check passed.

Changed: pending polls continue beyond 100 seconds, transient responses use
bounded backoff and honor Retry-After, hidden tabs poll less often, and abort
removes timers and listeners. Kept the existing student status API and permanent
error handling. Rejected adding a socket protocol for this change.

Checks: `npm --prefix frontend test -- src/test/submission-status.test.tsx`
passed 3/3, and `npm --prefix frontend run typecheck` exited 0 on Node 24.11.0.
The pilot used simulated API responses and a fake clock. A real worker
walkthrough remains part of integrated acceptance.

## 2026-12-16 — PA5 feature implementation (Công, Codex)

Base `a418041a4fa4c42040f659c6349f0cbfbe6cf3bc`. Công confirmed local execution
with one checkpoint commit per phase. Kept migration 012 available for the
publication-writer change. Added migrations 013 and 014 for appeals and operations.
The migration count tests now assert the expanded schema. Their checksum, rollback
and retention assertions are unchanged.

Changed: implemented a separate published-grade API, one-appeal-per-deduction
creation and an append-only TA decision. Kept original Publish receipts and
results stable. Added student and TA UI, persistent operations events and SLO
transitions, a read-only dashboard, and a bounded Docker load runner. Extended
the existing checks to PA5 paths and the release tag.

The first appeal pilot reached the missing published-grade route and failed.
After implementation, TypeScript caught a constructor parameter property that
Node's type stripping cannot erase. Changed it to a declared field with an
explicit assignment. The focused appeal/publication/observability/persistence
pilot then passed 41/41. The operations test used a disposable database and an
aged synthetic job. Live alert evidence, load metrics, provider cost and deployment
acceptance will be recorded only after their respective runs.

## 2026-12-16 — PA5 full local regression and startup repair (Công, Codex)

The first full backend run on `cbaf68a` passed 581 of 583 tests. Two startup
tests timed out because the assistant changed the startup banner prefix used by
the test harness. Restored the expected prefix in `src/server.ts` without
restoring the obsolete spending statement or editing the tests. The focused
startup suite passed 4/4 and the full backend rerun passed 583/583.

The frontend passed all 43 tests and built successfully. Docker MODEL_OFF
generated 102 pairs with zero wrongful deductions. The original scorer exited 1
with recall 40.54% and unsure rate 46.08%, as semantic cases stay undecided
offline. The two-account loopback HTTPS load pilot used real Docker workers and
recorded 2/2 accepted, 2/2 final, zero duplicates, zero HTTP 5xx and zero model
calls, with traces through persisted verdicts. This pilot did not consume provider
quota or measure production throughput. See [validation](docs/verification/pa5-local-validation.md).

Sandbox first passed 103/104. The official sort-merge walkthrough returned TLE
when it expected AC. The isolated case passed on the same image with unchanged
limits and assertions. Then the complete serial suite passed 104/104, including
M1–M9, and left zero labeled containers. The cause of the initial TLE remains
unconfirmed.

## 2026-12-17 — PA5 load runner quality gate (Công, Codex)

SonarCloud on PR #39 rated new security code C because it flagged
`Math.random()` in the load runner's polling jitter (S2245). Replaced it with
Node's `crypto.randomInt(1000, 1400)`, preserving the jitter window and existing
load limits. The finding and its disposition are recorded in
[the PR quality gate](https://sonarcloud.io/dashboard?id=ltchcmus_leetkob-awad-2026&pullRequest=39).

## 2026-12-17 — PA5 public cutover, queue contention and alert (Công, Codex)

Công authorized the production candidate and synthetic-only load. Codex
verified the host and HTTPS release, rehearsed opening the migrated database
with the prior release against a separate snapshot, and cut over API, Worker
and UI after a verified SQLite backup. The five dedicated accounts signed in.
The public walkthrough verified review and publish gates, class isolation,
appeal rejection, an accepted appeal from 5.0 to 7.0, and receipt replay.
One earlier Docker attempt required UUID-based cleanup reconciliation; the judge
SLO recorded a firing transition with one of two jobs in target.
[Public SLO record](docs/evidence/pa5/public-slo.json) · [Public walkthrough](docs/evidence/pa5/public-walkthrough.json)

Changed: the initial load exposed SQLite locks and repeated Worker restarts.
Codex added bounded polling recovery for lock errors before a job claim and
changed the single-host deployment to WAL after backing up the database. The
separate-process lock regression went from RED to GREEN and the full local
suite passed 584 tests. The initial lab reached 77/80 during the bounded run,
with zero duplicates and seven HTTP 5xx. The remaining three jobs completed
after cleanup was confirmed. [Incident and fix](docs/postmortem/2026-12-17-pa5-sqlite-contention.md) · [Recovery record](docs/evidence/pa5/initial-load-recovery.json)

Rejected: on the first browser pilot, Codex assumed the username and password
form was visible at page load. The pilot timed out while the page displayed the
default bearer console. The browser driver now selects the login mode before
checking the form and explicitly opens the student workspace after the HTTP 200
login. The corrected real browser run displayed queued then AC in the same page
in 3.763 seconds. [Browser result](docs/evidence/pa5/student-browser.json)

The initial walkthrough traced real Groq `openai/gpt-oss-120b` with two calls,
837.5 ms mean latency and USD 0 settled in the application ledger. The first
load had five real calls and USD 0 settled, plus one unresolved reservation.
Held reservations remain accounted for. The grader's Eval and tag workflow are
separate from this live runtime evidence. [Model trace](docs/evidence/pa5/public-model-trace.json) · [Load outputs](load/RESULT.md)

The fresh 80-account WAL retest finished in 169.251 seconds with 80 AC,
zero lost or duplicate admissions, zero HTTP 5xx, and zero Worker restarts.
The per-lab cap was USD 0. The retest ledger recorded no model dispatch or
new charge. The uncertain reservation from the first run still held the
Groq concurrency slot, and all 80 semantic decisions went to TA review as
`unsure`. Codex kept the reservation and security policies intact.
[Load output](docs/evidence/pa5/wal-load-runner-output.json) · [Ledger](docs/evidence/pa5/wal-load-ledger.json)

## 2026-12-17 — PA5 real-model accounting follow-up (Công, Codex)

The first hypothesis was that the uncertain reservation might have stopped
before dispatch. The attempt/provider join showed a durable dispatch marker
and a connection outcome without provider usage. Rejected releasing that
reservation based on the missing receipt. The initial Python catalog probe
was refused, but the production Node HTTP client authenticated successfully
and found the configured model. Neither probe executed inference.

Changed: retry transient SQLite locks while recording transport and settling
verified usage, without repeating the HTTP request. The new separate-connection
test failed with SQLite error 5 before the change and then verified one POST,
27 synthetic tokens and USD 0 settled. Historical lab 14 measured two real
Groq calls and USD 0 settled with no unknown rows. Lab 15 still has one unknown
call. The 80-account real-model retest is pending. The running protected Eval
was preserved on its original SHA.
[Measured evidence](docs/verification/pa5-real-model-load.md)

The account owner supplied matching provider evidence for the first unknown
dispatch. Groq HTTP 200 and 776 tokens reconciled the old reservation at USD 0.
The protected Eval's first inference timestamp matched the second account's
activity, while the production ledger recorded zero dispatches in that window.
On production, a new 3/3 real pilot passed. The ensuing 80-account burst again
isolated one missing settlement after three successful calls. We retained that
reservation and the 80 persisted judge results. The candidate additionally fences
dispatch by lease and recovers only expired reservations that could not have
sent a POST. [Reconciliation](docs/evidence/pa5/groq-reconciliation.json) · [Retest](load/RESULT.md)

The production account owner also confirmed the second HTTP 200 with 780 tokens.
The worker audit reconciled that reservation at USD 0. Both sets of original
guardrail outcomes remain in the historical runs.

SonarCloud initially rejected PR #42 for 6.4% duplicated new lines. Its
duplication report pointed to the setup shared by two dispatch regressions.
Extracted the identical fixture while keeping both test scenarios and all
assertions. The 27 focused tests then passed again.

The next deployed lab verified that all eight actual HTTP 200 results settled
at USD 0. One different reservation had no dispatch marker. The same worker
recorded `dispatched=false` and no provider receipt. Codex reproduced the
pre-POST failure with a marker error and removed the false uncertain state
only when SQLite proves no marker exists. The separate confirmed Groq receipts
and official Eval failure remain in the evidence. [Retest](load/RESULT.md)

Changed after deployment: the pilot completed three real calls and the
80-account burst completed 26 Groq calls, 20,178 measured tokens and USD 0
against the zero cap. All reservations settled. The public trace recorded
two local model-storage recoveries. The same burst exposed a separate
sandbox startup failure. Codex reproduced a quarantine by holding a second
SQLite write lock just after queue claim. The test failed before the fix
and confirmed a single sandbox launch after adding bounded write retries.
Rejected bypassing cleanup following the two live worker restarts. The
operator verified the affected attempt UUID through the existing audited
reconciliation tool. [Load and incident evidence](load/RESULT.md)

The next task asked Codex to investigate all 55 quota verdicts before
changing scheduling. The read-only ledger reconstruction explained
54 timestamped decisions by the rolling token limit. Rejected attributing
the last unknown decision to the same cause without its dispatch log.
Changed the worker to resume quota-deferred semantic work using the
durable queue and to persist provider HTTP metadata with settlement.
Added deterministic tests for minute and daily limits, 429 cooldown,
lease recovery, and scheduling without repeating the sandbox or an
ambiguous POST. The local lint, formatting, type and 593-test checks
passed. Corrected walkthrough numbering and documented the RFC 9457
problems for appeal faults. Extended the semantic prompt with a general
control-flow check for interval-based searches after the historical
wrongful deduction. Official labels and the scorer retain their original
revisions. [Load investigation](load/RESULT.md) · [Walkthrough](docs/verification/pa5-walkthrough.md)

The real Groq smoke distinguished the midpoint-based search from the
unit-step scan and both results had exact source citations. The next
pilot completed 3/3. During the 80-account run, 30 semantic attempts
waited for TPM, but older ready judge work took all ten remaining daily
calls before those resumes could run. Changed the worker to alternate
the two ready queues. The regression reproduced the earlier ordering
and passed with the fix. Rejected credential rotation or increasing
caps to show a larger live count. Ten settled calls used 8,563 tokens
at USD 0. [Smoke](docs/evidence/pa5/quota-wait-semantic-smoke.json) · [Load and wait evidence](load/RESULT.md#with-durable-semantic-deferral)

The browser grade check reproduced an early redirect to the connection
page on reload, even though the browser recovered its cookie afterward.
Changed route handling to wait for the server identity before proceeding,
and to discard a stale recovery if the session changes. The regression
failed on the old route guard and passed after the fix. Local frontend
checks passed with 44 tests. [Five-role API walkthrough](docs/evidence/pa5/quota-wait-walkthrough.json)

On the deployed candidate the browser kept both appeal decisions and
the 5-to-7 grade across reload. A fresh live submission reached AC
without reloading in 4.154 seconds. Codex then used a controlled clock
and the actual durable ledger to exercise 80 semantic reviews with a
fresh synthetic daily limit. The initial scheduler used up 18 local
deferrals too quickly and finished only 36 simulated model reviews.
Changed the wait budget to follow the deadline and minimum delay,
with a separate durable cap for confirmed 429 requests. The same
scenario completed all 80 simulated reviews with zero stale
reservations. Real production quota remained exhausted. [Load report](load/RESULT.md#controlled-clock-acceptance)

The offline release review used saved hosted predictions and call logs.
Changed the hosted evaluation time allowance after its 38-minute
deadline prevented legitimate minute-window waits in both supplemental
datasets. Reduced repeated prompt phrasing after modeling the original
request reservation sizes showed two requests exceeding the TPM envelope.
Preserved source coordinates, evidence rules, scoring thresholds and
provider limits. Added offline tests for both conditions. Added an
optional load-runner SHA pin before admission and an end-of-run version
check, with synthetic 80-account retry and drift coverage. Rejected
attributing an unexplained HTTP 400 to a prompt defect. [Offline audit](docs/verification/pa5-release-readiness.md)

### PA5 model qualification and quota remediation

Codex compared three saved Eval archives before editing. Changed the accounting
of reservations refused before POST, runner cancellation, and the bounded
hosted retry for a confirmed short HTTP 429. Added an allowlisted Groq error
category, scoped bad citations to the affected constraint, and guarded against
mistaking an owning container's ordinary output for a leak. Tests retain rejection
of malformed responses and preserve unrelated valid constraint results.
Rejected replay after ambiguous transport and treating a container as proof of
a raw allocation leak. No official input or scorer change.

The operator authorized a bounded free-model comparison. Codex recorded 26 actual
POST attempts across model qualification and focused verification. GPT-OSS 20B
matched 120B on all ten independent verdicts and was faster in that run. The
2,048-token 20B confirmation repeated all verdicts. Some citations were
semantically weaker than their exact source match. The focused historic
false-positive retest preserved the good binary search and returned unsure
for the disputed cleanup rather than a deduction. Reported usage totals
24,974 tokens. The profile was verified free with a USD 0 application cap.
No new full Eval or production load was executed.
[Diagnosis and measured evidence](docs/verification/pa5-semantic-remediation.md)

### PA5 fourth Eval ownership follow-up

Codex downloaded and checked the hosted artifact, aligned its source
with the public fixture and replayed the new ownership evidence guard on
the archived verdicts. Changed the check to recognize an unrelated
scalar declaration within an otherwise use-only evidence bundle and
require more than an object use for a custom class. Genuine pointer
loss evidence remained eligible. An initial real retest recovered the
missed cleanup violation while carrying the cleanup fault into a
separate allocation constraint. Changed the prompt to separate those
checks. Rejected increasing the token or attempt budgets, adding
an unconditional second inference, or treating the archive as a new
official score. No changes to datasets or scorer.
[Artifact diagnosis](docs/verification/pa5-semantic-remediation.md#fourth-hosted-eval-and-ownership-evidence)

The bounded 20B retest made 13 calls across independent fixtures and
diagnostics (14,720 measured tokens, Free profile). The final prompt
separated correct growth from a leak in the independent test. The
historic cleanup case passed, and a schema-only diagnostic on the
growth leak returned the correct pair of verdicts after a previous
schema failure. Codex retained both outcomes. The final candidate
remains subject to the protected full gate.

### PA5 hosted Eval throughput

Codex measured the saved 49-call run and found the rolling local quota
wait and fixed post-call gap accounted for nearly all of its duration.
Changed the hosted run to a shared admission queue with two in-flight
requests, ordered output, bounded retries, tokenization-based input
accounting and the existing full completion cap. Benchmarked
concurrency one through five using historical usage and synthetic work.
Rejected applying an in-process queue to production's durable execution
path, shortening the deadline, or assuming cached tokens before their
reported receipt. Two real 20B calls returned the expected cleanup and
leak verdicts. The estimated full time remains a simulation result
pending the protected hosted run.
[Benchmark and estimates](docs/verification/pa5-semantic-remediation.md#hosted-throughput-verification)

### PA5 Euclidean evidence follow-up

Codex checked the hosted Eval artifact and replayed the scorer for all four
datasets. The run covered 202 pairs, detected 69 of 70 violations, and made zero
wrongful deductions. The one miss cited a loop that enumerated common divisors
as evidence of a Euclidean implementation. Changed the general semantic prompt
to trace the operand pair through loops and recursive calls. Added independent
examples of remainder, subtraction, and divisor enumeration. Rejected changing
official fixtures or adding rules keyed to a submission. Also replaced the
quota benchmark's artifact-path input with bounded JSON on standard input.
The earlier Eval applies to its recorded SHA. [Hosted Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50350631013)

### PA5 production candidate verification

Codex checked the merged tree against hosted Quality and Sandbox, rehearsed
the candidate and previous release against a SQLite backup, deployed GPT-OSS
20B, and verified the public API and UI version, all five marking accounts,
and the approved appeal after browser reload. The assistant's prior replay
tool accepted a local artifact pathname. SonarCloud caught that filesystem
boundary issue. Changed the tool to consume bounded JSON and the new analysis
passed. The owner authorized the Euclid change and retained approval of the
final full Eval. [PR #49](https://github.com/ltchcmus/leetkob-awad-2026/pull/49) ·
[Cutover and live pilot](docs/evidence/pa5/gpt-oss-20b-cutover-and-pilot.json)

Two real pilot calls returned the expected `violation` with matching source
lines. The 1,616 charged tokens settled at USD 0. The 80-account burst returned
80 AC in 252.695 seconds, with no duplicate admissions or HTTP 5xx. Changed the
report to distinguish that load result from the missed 60-second operational
SLO. Rejected counting the older archived Eval as verification of the release
candidate. [Load results](load/RESULT.md#gpt-oss-20b-release-candidate)

The final join checked the durable ledger and all 80 terminal checker sets.
Groq returned 75 valid passes and five HTTP 429s. Four budget outcomes and one
quota-wait exhaustion stayed `unsure` for TA review. Provider-reported usage was
48,225 tokens. The ledger charged 61,390 with conservative accounting, settled
USD 0 and left no unresolved reservations. Rejected using the runner's earlier
model snapshot as the final count. [Reconciled audit](docs/evidence/pa5/gpt-oss-20b-load-audit.json)

### PA5 cleanup evidence follow-up

Codex verified the Eval artifact SHA256 and traced the remaining wrongful
deduction to a real model verdict that cited a fixed array and scalar writes.
The evidence had passed exact-line validation. Changed the guard to check
the form of the cited statements and added scoped prompt guidance on ownership,
cleanup without dynamic allocation, mismatched release and early exits.
Four independent assertions reproduced the guard gap before the fix. Rejected
changing labels, replacing all cleanup violations with unsure, and changing
scheduler settings. The offline replay preserved all 70 caught violations and
changed one wrongful verdict to unsure. Two real requests validated the fixed
array's independent verdicts and a genuine overwrite leak. Groq reported zero
daily requests after the second call. The requests used 1,803 tokens at USD 0.
[Diagnosis and evidence](docs/verification/pa5-semantic-remediation.md#cleanup-evidence-follow-up)

### PA5 independent cleanup and capacity verdicts

The saved Eval at `ef2dbd0` cited a standard owning alias definition as
cleanup evidence and used a complete capacity-growth sequence to support a
growth violation. Changed the evidence checks to recognize the alias context
and the matched grow, copy, replace and append operations. Kept genuine cleanup
violations and invalid growth sequences eligible. The offline replay changed
only the two wrongful verdicts to unsure and preserved 70/70 recall.
[Diagnosis and replay](docs/verification/pa5-semantic-remediation.md#alias-ownership-and-capacity-growth)

Codex reconciled the final artifact at the evaluated SHA, rescored all 202
predictions and verified four passing datasets. Changed the fixture to typed
tuples after hosted typecheck found an optional inferred entry. Verified that
the checker and evaluation input trees stayed identical. Kept the previous
failed runs as historical evidence and avoided a duplicate real Eval.
[Final Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50371464332)

### PA5 tag verification and submission documentation

Codex compared all tagged source blobs with the Azure archive, the initial
submission ZIP and the live release directory. It matched the public HTML and
six build assets to the deployed frontend archive. Changed the submission
reports to use the successful exact-tag Eval artifact and rescored its four
datasets locally. Rejected carrying the earlier PR run's six unsure verdicts
and 11:31.595 evaluator time into the exact-tag results. The tag run used 49
Groq GPT-OSS 20B requests at verified USD 0. Lab 38 independently settled USD 0
on the production ledger. [Tag verification](docs/evidence/pa5/tag-release-verification.json) ·
[Production ledger](docs/evidence/pa5/gpt-oss-20b-load-audit.json)

### PA5 rubric claim

At the team lead's direction, Codex mapped the verified HTTPS tag, file
provenance, working marking accounts and rollback runbook to the full C1
claim. The self-assessment now totals 100/100 and identifies the examiner's
availability observations as part of grading. The update uses the successful
tag Eval and retains the original production load measurement revision.
[Rubric evidence](SELF_ASSESSMENT_REPORT.md) ·
[Release verification](docs/verification/pa5-release-readiness.md)

## Frontend refresh

**Changed:** Consolidated the frontend palette, typography and form controls.
Added bundled Inter and JetBrains Mono fonts, Lucide navigation icons, and C++
syntax highlighting with a lazily loaded parser and the existing textarea.
Refreshed the app shell and Student Work layout, including a keyboard-accessible
navigation drawer and a compact judge result built from the existing API.

**Kept:** Existing API contracts, session behavior, local drafts and submission
polling. The design omits Run and unpublished marks because the existing
workspace API does not supply those capabilities.

**Evidence:** Frontend Vitest passed 44/44. Lint, formatting, typecheck,
production build and diff checks passed. Chrome checks covered the Student
workspace at 1440×900, 1920×1080 and 390×844, the drawer and keyboard focus,
and the Connect and Student History pages. Chrome used a disposable backend;
the completed judge response was simulated. QA screenshots remain outside Git.

### Frontend motion

**Changed:** Added shared motion tokens, animated drawer and navigation
feedback, a collapsible request inspector, and concise judge verdict and
toast transitions. CSS and the browser animation API provide reduced-motion
behavior without adding an animation dependency or changing the editor input.

**Evidence:** All 44 frontend tests, lint, formatting, typecheck, production
build and diff checks passed. Chrome verified drawer dismissal and focus,
sidebar navigation, the session popover, lab selection, inspector expansion,
button hover, editor typing, toast exit and reduced motion. A disposable
preview accepted the submissions. Chrome simulated the final AC and WA
polling responses to verify their animations without running a judge.

**Drawer follow-up:** Separated the toolbar hamburger from the drawer close
button and held route navigation until the native drawer's exit transition.
Chrome confirmed five open/close cycles, Escape and backdrop dismissal,
focus restoration, scroll locking, and reduced motion.

**Shared navigation:** Made the hamburger and drawer available on every route.
Chrome verified all 11 routes with disposable Student, TA and Admin accounts,
including role-scoped links, active state, focus restoration and mobile access.

### Admin workspace refresh

**Changed:** Restyled account and class management using the shared controls and
motion tokens. Account names fall back to the returned ID when credentials
are absent. The frontend reads credential status and class membership from
the existing API responses and continues sending the original mutation payloads.

**Evidence:** 46 frontend tests passed, including two account table regressions.
Lint, format, typecheck, production build and diff checks passed. Chrome with
disposable local accounts verified lock and unlock, role changes, class creation
and rename, TA assignment, enrollment and removal, reload, the inspector,
mobile table overflow and the Student workspace.

### PR #53 SonarCloud reliability fix

**Requested:** Diagnose the failing pull request check and fix the cause.

**Changed:** Replaced the navigation dialog's generic click handler with
backdrop pointer handling. A pointer must press and release on the backdrop
to dismiss the drawer. The native Escape behavior and close button still
use the same dismissal path.

**Evidence:** SonarCloud reported reliability B against the required A on
the PR head. The only bug in the analysis was TypeScript S1082 on the
dialog click handler. Four focused Connect tests, scoped lint and format,
production build, and diff checks passed. Chrome verified Escape, the close
button, focus restoration, mouse and touch backdrop dismissal, route changes,
and a drag from inside the drawer to the backdrop.

### Branding and dark mode

**Changed:** Updated the logo, favicon and browser title. The Connect card
starts with its heading. Added a shared theme control and a system setting.
Only the theme preference is persisted. A same-origin script sets the theme
before React loads under the existing content security policy. The C++ editor
keeps its text and selection when the theme changes.

**Evidence:** The final frontend run passed 48 tests. Lint, format check,
typecheck, production build and diff checks passed. Chrome covered 11 routes,
keyboard drawer access and the 390×844 Student viewport. The waiting state used
a real local submission. The accepted verdict used a simulated polling
response. Screenshots are outside Git.

**Requested delivery:** Split the completed changes into commits for shared
motion and navigation, Admin, branding, dark mode and the AI usage log. Push
the commits to the existing UI branch.

### Frontend rollout and evaluation evidence review

**Changed:** Codex aligned the Connect text inputs with the password fields,
removed the demo tip, and reconciled the PA5 reports with the Git and deployment
evidence. The frontend passed 48 tests and a production build. The live API
and Worker report the published tag, and the root UI reports its static rollout
SHA. The public browser check verified the form appearance.

**Decision:** The Git diff establishes that the semantic pipeline and its
evaluation inputs stayed identical. The team used the existing Full Eval as
evidence for that pipeline and used independent checks for the frontend changes.
[SHA mapping and verification](docs/verification/pa5-frontend-release.md)

### Post-release review workflow and provider settings

**Changed:** Codex connected the TA review to the class-scoped original source,
added range selection and a student's post-publication evidence view, and
separated judge progress from quota and human review. The demo uses real HTTP
and disposable SQLite with simulated judge results and `MODEL_OFF=1`.

**Rejected:** Treating a different API key as a fresh quota would reset usage
for keys that share a Groq organization. The credential form accepts only
operator-approved account names. Tests verify that a 429 cooldown and unsettled
usage stay with the original account, while lab budget remains shared. The
existing PA5 release and self-assessment remain the submission baseline until
the candidate is reviewed and verified. [Demo commands](scripts/demo/README.md)

### TA workspace English copy

**Requested:** Use English throughout the TA workspace.

**Changed:** Translated the TA pages, sidebar, validation and feedback. Shared
pages use English in an active TA session. Lab and class data, source code,
evidence and raw API details retain their original wording.

**Evidence:** 50 frontend tests passed. Lint, formatting, production build
and diff checks passed. Chrome verification covered eight routes in a TA
session and the sidebar sign-out control.

**Requested delivery:** Use one commit per page, with shared frontend changes
and the AI usage log in separate commits. Push the series to `fix/ui-ux-next`.

### TA publication and appeals UX

**Requested:** Fix the crowded Freeze control, improve the appeals layout,
review all four TA screens, and commit the resulting changes.

**Changed:** Aligned the lab lookup controls and separated the Freeze action.
The Publish page reads deadlines from the lab list, explains readiness and
reports Freeze errors separately. Appeals show a status badge, separate student
and TA sections, and expandable evidence. The four TA pages share heading
icons, and the overview shows publication status badges.

**Evidence:** The frontend production build and diff check passed. Chrome
verification covered the four TA pages, Lab 2's disabled Freeze action before
the deadline, and Lab 3's appeal in both light and dark themes.

### Bearer workspace role verification

**Requested:** Reject Student, TA and Admin tokens when their verified role
differs from the selected workspace, and hide role-specific sidebar links.

**Changed:** The API returns only the role resolved by the bearer authenticator.
The frontend opens a session only after this role matches the chosen workspace.
Missing role verification and role mismatches leave the user on Connect. The
cookie session flow and existing per-resource authorization remain in place.

**Evidence:** 9 backend authentication tests and 11 frontend Connect tests
passed, including all six mismatched role pairs. Chrome verified successful
and mismatched logins for all three roles using the local API. Build passed.

**Follow-up:** Made Connect and its navigation English before authentication,
including role mismatch, invalid token and registration feedback. The 11
Connect tests and production build passed. Chrome confirmed the English
role mismatch message and navigation drawer against the local API.

### Student workspace and submission history UX

**Changed:** Translated the Student workspace and shared pages during Student
sessions, removed technical copy and inspectors from Student pages, and hid
System Monitoring in the Student and TA menus. Moved lab navigation into the
workspace header. Improved submission history selection, judge and grade
summaries, and evidence controls. Existing submission and appeal APIs remain
in use.

**Evidence:** 57 frontend tests passed. Lint, formatting, production build and
diff checks passed. Chrome verification covered all six Student screens,
mobile history selection, published grade evidence and responsive lab navigation.

### Admin workspace English and layout

**Requested:** Translate the Admin UI, remove redundant copy and the request
inspector, and reorganize the page into three blocks.

**Changed:** Grouped account management, class creation and class management.
Class membership uses an account picker grouped by role. Rename and membership
controls sit with the selected class. Status, errors and the operator-only Groq
settings use English. Existing API authorization and source data are unchanged.

**Evidence:** Focused Admin tests and production builds passed during the
changes. Chrome verified three cards, class selection, the member list and
dark mode at 1440 and 390 px without horizontal page overflow. The last
header removal passed the production build and diff check.

### Connect and student registration layout

**Changed:** Replaced the legacy checkbox with a keyboard-accessible token
and password selector. Moved registration below sign-in and gave registration
its own form heading and return action. Registration still uses the existing
Student endpoint and server policy.

**Evidence:** All 11 Connect tests and the production build passed. Chrome at
390 px in dark mode verified placing registration below sign-in, opening the
registration form, and returning to password sign-in.

### Consistent English frontend

**Changed:** Use English across public and signed-in screens, including shared
navigation, error messages, tooltips and accessibility labels. Set the document
language to English and preserve the original wording of lab data.

**Evidence:** All 57 frontend tests, lint, typecheck, build and diff checks
passed. Chrome verified the four signed-out routes and navigation in English.

### Final tag and submission evidence

**Changed** — Codex matched tag `pa5`, the Azure bundle and the live API,
Worker and UI at `286b59ce384e991f43d25dd1f815b9429561d730`. The authenticated
probe verified five marking logins and one read-only observer. Codex downloaded
and rescored all four Eval prediction sets offline. All 202 pairs were present,
with 70/70 violations caught, 3 unsure and zero wrongful deductions. Groq
GPT-OSS 20B recorded 49 requests, 71,642 tokens and USD 0 in the verified-free
profile. Lab 38 separately recorded USD 0 in the production ledger.

**Rejected** — Using the earlier tag results as final evidence would attach
metrics to the wrong release. GitHub checkout provenance, the evaluated source
tree, scorer output and live version endpoints identified the final revisions.
The recording timing and the team's reported lecturer approval are recorded
with the release evidence. [Final evidence](docs/verification/pa5-release-readiness.md)
