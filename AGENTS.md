# LeeTKOB agent rules

## Stack

Node 24.11.0, strict TypeScript, native HTTP and SQLite, with a separate queue worker and a Docker C++ judge. The React/Vite frontend is served under `/ui/`. For local development the API defaults to `127.0.0.1:3000` and Vite to port `5173`. Use disposable local SQLite and synthetic accounts for tests.

## Commands

`npm ci`; `npm run lint`; `npm run format:check`; `npm run typecheck`; `npm test`.
Run all four checks before proposing a merge. CI must invoke these same commands.
Use focused checks during feature development. Before release, include the frontend checks, Linux Docker sandbox suite, official data integrity, and approved real-model evaluation. Preserve the command, result and exact source SHA for evidence.

## Conventions

Read `docs/contract/publish-lab.md` before source changes. Use RFC 9457 errors.
Keep class ownership checks inside the publication transaction, including retries.
Persist the receipt, marks and audit event atomically. Test through real HTTP.
Compare SQLite assertion values, not row prototypes. Verify persisted receipt, marks and audit values against contract test assertions.
Leave `DATABASE_PATH` unset to test the default seed path. An empty value created temporary SQLite storage during [Thịnh's Step 3 check](AI-LOG.md).
Record decisions and actual Changed / Rejected findings in `AI-LOG.md`.
Use PRs after main protection; never bypass a required check. Follow `docs/permissions.md`.
Keep confirmed marks and deductions private until Publish. Appeals on confirmed deductions use the owning student, a seven-day deadline and an assigned TA decision with a reason. Preserve the original receipt and marks snapshot. Review schema, authorization and production changes with a human maintainer.

## Never

- Put a secret in source, history, logs, fixtures or the sandbox. Preserve its non-root execution, network isolation, resource limits and prohibition on host mounts and Docker socket access. Keep `ACCESS.md` and credentials out of Git.
- Make real model calls in unit/contract tests. Approved runtime and evaluation profiles enforce the configured quota and budget. Preserve uncertain accounting and the TA's sole authority over deductions.
- Edit a test, eval datum or label to make an implementation pass. A real contract change needs its own explained commit and matching tests.
- Treat authentication as class ownership, or skip ownership on a replay. See the `published receipts do not bypass revoked class ownership` test in [test/publish.contract.test.ts](test/publish.contract.test.ts) and the access-lock repair in [PR #12](https://github.com/ltchcmus/leetkob-awad-2026/pull/12).
- Use an in-memory publication flag or change a replay's stored receipt/status. See the controlled CI regression in [PR #8](https://github.com/ltchcmus/leetkob-awad-2026/pull/8) and its [red/green evidence](docs/evidence/red-green/experiment-notes.md).
- Run student C++ outside the isolated judge, or publish with unresolved human reviews.
- Include student personal data, source, prompts or session material in operational telemetry. Log only allowlisted fields and opaque correlation IDs.
- Modify official datasets, labels or the scorer, weaken existing assertions, or approve your own test or workflow changes.
