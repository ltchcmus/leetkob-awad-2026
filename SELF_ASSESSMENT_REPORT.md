# LeeTKOB — PA#3 self-assessment

The team claims **99/100** for PA#3.
These are team claims before the rubric's honesty or late-work adjustments.

| Requirement                     | Maximum points | Claimed points | Evidence                                                                                                                                                                                                                                                                      | Remaining requirements                                                                                                        |
| ------------------------------- | -------------: | -------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| R1 Public end-to-end flow       |             15 |             15 | [Public HTTPS walkthrough](runs/pa3-public-e2e/report.json), five accounts, official fixtures, TA review, replay and cross-class denial                                                                                                                                       | [Deployment recording](https://youtu.be/NOf3LnkFhXw)                                                                          |
| R2 Queue and sandbox            |             20 |             20 | [Main Sandbox CI: 56/56, M1–M9, no leftover containers](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46273552706), [Azure judge verification](runs/pa3-public-e2e/release-sandbox.md), [stop/restart and one verdict set](runs/pa3-public-e2e/persistence.json) | Submitted tag CI pending                                                                                                      |
| R3 Hard rules first             |             15 |             15 | [Offline 55/55 ban-list pairs, zero wrongful](runs/pa3-dev-groq/model-off-score.json), routing/trap tests and zero model calls for terminal hard rules                                                                                                                        | Reproduce on tagged submission                                                                                                |
| R4 Real semantic model          |             20 |             19 | [39 real requests, 102 predictions, IDs, tokens, latency, cost](runs/pa3-dev-groq/README.md), [privacy guards](test/model-guards.test.ts), [80-submission arithmetic](README.md#checker-and-official-evaluation)                                                              | Public Groq confirmed; logs omit raw prompts for privacy, sanitization verified offline; one model reasoning error documented |
| R5 Limits and TA review         |             10 |             10 | [Fake schema/timeout guards](test/model-guards.test.ts), TA-only evidence and Publish refusal, [FAQ-08–12](PA3.md#architecture)                                                                                                                                               | Covered by the public walkthrough                                                                                             |
| R6 Checker and first evaluation |             10 |             10 | [MODEL_OFF image, 128-file integrity and committed real eval](runs/pa3-dev-groq/README.md), ten separate labelled/tagged own cases                                                                                                                                            | Human ACK requested separately; PA3 accepts scorer exit 0 or 1                                                                |
| R7 Test-first history           |              5 |              5 | Sandbox ca5690b, model guards 6aeef25, preserved history in PR #26                                                                                                                                                                                                            | Final tagged history verification                                                                                             |
| R8 AI log                       |              5 |              5 | [Actual tools, changed and rejected decisions](AI-LOG.md) across all three contributors                                                                                                                                                                                       | Final submission check                                                                                                        |
| **Total**                       |        **100** |         **99** | Team self-assessment based on the public walkthrough, release CI, and evidence above                                                                                                                                                                                          | Submitted tag CI pending                                                                                                      |

The 99-point claim allocates R1 15, R2 20, R3 15, R4 19, R5 10,
R6 10, R7 5 and R8 5. R4's reserved point is a planning judgment, not a
rubric rule that automatically deducts one point for a semantic mistake.
PA3 has no aggregate evaluation pass mark. Final marks require grader judgment.
The Sandbox CI run above tested main. Verification on the submitted pa3 tag is pending.

## What we did not manage

- Official Groq MODEL_ON reported one wrongful prediction, 100% recall and
  3.92% unsure. It meets the PA#4 recall/unsure thresholds and misses the
  zero-wrongful criterion. PA#3 has no aggregate pass mark.
- The recording is linked in PA3.md. Check the tag CI and archive verification for the submitted SHA.
- The ten own labels await human review. No label was changed for scoring.

## Historical PA#2 self-assessment

- **Course:** CSC13114, Advanced Web Application Development, 2026–2027.
- **Checkpoint:** PA#2 harness and quality gate.
- **Team:** 23120200 — 23120222 — 23120252.
- **Repository:** [ltchcmus/leetkob-awad-2026](https://github.com/ltchcmus/leetkob-awad-2026).
- **Submission ref:** [`pa2`](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa2).
  **Claimed total:** **100/100**.

This assessment records the team’s evidence reviewed through 11 November 2026. The [PA2 evidence index](PA2.md) links the protected branch, blocked PR, repair and tag CI.

## Team and responsibility

| Student           | Student ID | Evidence-backed actual work                                                                                   |
| ----------------- | ---------- | ------------------------------------------------------------------------------------------------------------- |
| Nguyễn Hưng Thịnh | 23120200   | SQLite repository, transaction checks, baseline secret scan and access-lock repair                            |
| Lê Thành Công     | 23120222   | Project setup, server integration, CI, protection, final secret scan and ZIP verification                     |
| Nguyễn Phúc Hậu   | 23120252   | HTTP contract/authentication, regression tests, raw-route repair, coverage mapping and self-assessment update |

The table records assigned responsibility, not invented participation. Actual work, tools and validation are attributed in [AI-LOG.md](AI-LOG.md) and Git history.

## Marking table

| #   | Exact PA2 criterion              | Maximum | Claimed | Evidence and reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | -------------------------------- | ------: | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Rules file                       |      15 |      15 | [AGENTS.md](AGENTS.md) is short and organized into Stack, Commands, Conventions and Never. It pins Node 24.11.0, lists the four commands and records product-specific limits. The default seed rule traces to Thịnh’s empty-path discovery in the [Step 3 AI log](AI-LOG.md). The replay rule traces to the [team’s red/green experiment](docs/evidence/red-green/experiment-notes.md). The historical A03/A06/A07 links retain the earlier rationale.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2   | Permissions and secrets          |      10 |      10 | [Permissions](docs/permissions.md) defines Allowed, Ask first and Never. [.env.example](.env.example) lists empty settings and [.gitignore](.gitignore) excludes environment files, databases, logs and archives. Thịnh's baseline Gitleaks scan of `bc5e69a` and Công's later scan of candidate `0824360` both reported zero findings. [Owners, scan scopes and results](docs/evidence/thinh-sqlite-and-gitleaks.md). The exact final tagged SHA and repeat scans are recorded in the ZIP's `.git/pa2-release-verification.json`. PA2 has zero model calls and a USD 0 budget, documented in the [README](README.md#9-security-and-resource-limits).                                                                                                                                                                                                                                                                                                                                                                                             |
| 3   | One command for every check      |      10 |      10 | [README.md](README.md) and [Quality](.github/workflows/quality.yml) use the same four commands, `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm test`. [.node-version](.node-version) pins Node 24.11.0 and the npm lockfile pins dependencies. [Fresh clone verification](docs/evidence/thinh-sqlite-and-gitleaks.md) passed the original four-command gate; the final-review AI log records the expanded 26-test gate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 4   | CI that blocks a merge           |      20 |      20 | [Main protection evidence](docs/evidence/main-protection.md) records required lint, format, typecheck and tests checks, a required up-to-date PR, no bypass actors, and blocked force pushes/deletion. In [PR #8](https://github.com/ltchcmus/leetkob-awad-2026/pull/8), bad commit [`6715f5b`](https://github.com/ltchcmus/leetkob-awad-2026/commit/6715f5b7fbf114ab8ee3e09f9eaf5bd70e4b8c7f) produced a [red tests job](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/42514488634/job/128834414780?pr=8) and blocked merging. Source-only repair [`32662ad`](https://github.com/ltchcmus/leetkob-awad-2026/commit/32662ad5a9e40bbe177e4de4fbf768a148c6ca1a) produced the [green job](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/42515098585/job/128836282612) before merge. [Final-review PR #12](https://github.com/ltchcmus/leetkob-awad-2026/pull/12) also passed [all four required jobs](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/42839951066) after the two new regressions were repaired. |
| 5   | Contract of one LeeTKOB endpoint |      25 |      25 | [docs/contract/publish-lab.md](docs/contract/publish-lab.md) defines the five required sections for `POST /v1/labs/{labId}/publish`: conventions, 13 RFC 9457 errors, publication receipt, ordered endpoint behavior and version policy. It specifies authentication, TA role, non-disclosing class ownership, JSON and byte limits, deadline/pending-state behavior, atomic publication, permanent lab-keyed idempotency and replay HTTP 200. Pagination is explicitly unnecessary for this bounded single-resource operation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 6   | Contract tests that bite         |      15 |      15 | [The coverage map](docs/contract/coverage.md) maps contract clauses and every error type to 26 named tests. [The suite](test/publish.contract.test.ts) exercises real HTTP and file-backed SQLite for ownership, raw routing, validation, replay, persistence, concurrent requests, access/write contention and rollback; [authentication](test/auth.test.ts) fails closed. Two final-review regressions first reproduced raw-path HTTP 200 instead of 404 and exclusive-lock HTTP 500 instead of 503; the implementation repairs retain their expected values and the expanded suite passes 26/26 on Node 24.11.0. The earlier unchanged suite also caught the deliberate replay regression in PR #8.                                                                                                                                                                                                                                                                                                                                            |
| 7   | AI-LOG.md                        |       5 |       5 | [AI-LOG.md](AI-LOG.md) records dated, named tasks with the actual owner, tool, Asked for, Kept, Changed, Rejected and Validation fields. It records unsuccessful local validation honestly, does not invent teammate review, and preserves the status of each task at its recorded date.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
|     | **Total**                        | **100** | **100** | Each criterion links to evidence from the team submission repository.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Evidence reviewed by Hậu

### Contract and coverage

- The endpoint remains `POST /v1/labs/{labId}/publish`.
- Only an assigned TA can publish; authentication alone does not establish class ownership.
- A missing lab and a foreign lab use the same safe 404 representation.
- All 13 problem types are mapped to contract tests with RFC 9457 envelopes and required headers.
- Initial success and authorized replay both return HTTP 200; replay returns the original receipt with `Idempotent-Replayed: true` and no duplicate stored effects.
- Coverage claims are limited to named tests and observed runs; they do not claim later C++, model, UI or production identity work.

### CI and negative evidence

- The four documented npm commands match the four CI job names.
- Main protection requires the checks and an up-to-date pull request with no bypass actor.
- The replay mutation changed source only, left the contract and tests unchanged, failed two tests, and was blocked.
- The repair restored HTTP 200, passed the required tests and was merged through the same pull request.
- Final review added two contract-derived regressions before implementation changes. Git history separates Hậu’s red-test commit, Thịnh’s SQLite access-lock repair and Hậu’s raw-route repair.
- [Final-review PR #12](https://github.com/ltchcmus/leetkob-awad-2026/pull/12) passed lint, format, typecheck and tests in [CI run 42839951066](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/42839951066).
- No independent ownership mutation was performed in this submission repository.

## What we did not manage

- We did not perform a separate ownership source mutation; the report claims only the ownership tests and transaction checks that actually ran.
- PA2 does not implement or validate student C++ execution, a hardened judge sandbox, model review, eval gates, production identity, UI workflows, deployment or the later 80-submission load requirement.

- No model provider or key was configured. Model calls and spending remain zero.

## Release evidence and scope

The [SQLite and secret scan record](docs/evidence/thinh-sqlite-and-gitleaks.md) distinguishes Thịnh's 9 November baseline scan from Công's 11 November candidate-release scan and ZIP verification. The [PA2 index](PA2.md) collects the submission links. Because these document updates create a new commit, the exact **final** tagged SHA, matching CI run and fresh release scans must be documented in `.git/pa2-release-verification.json` inside the submitted ZIP. The historical results must not be relabeled as scans of the new commit.

PA2 covers the lab publication boundary. Student C++ execution, sandboxing, model review, eval gates, full interfaces, deployment and the later load requirement belong to subsequent milestones. The model budget and actual cost at this checkpoint are USD 0 per lab and USD 0 total.

A team member submits the verified repository ZIP through Classroom using their student account by 11 November 2026 at 22:00 Vietnam time.

## PA4 checker implementation — provisional assessment

The PA3 assessment above is historical and does not award PA4 points.

| PA4 criterion   | Maximum | Current evidence                                                  | Pending acceptance                                                              |
| --------------- | ------: | ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Eval gates CI   |      20 | Fresh real-model workflow, required main check and owner approval | Enforced blocked PR→fix→green chain; three same-source runs and CI cost         |
| Held-out run    |      20 | Groq-only Docker checker and strict CLI                           | Lecturer held-out result, restricted-proxy timing and dedicated approved limits |
| Five guardrails |      20 | Fake-model guards, exact evidence; evidence mutation pilot passed | Remaining four mutation executions and final candidate regression               |
| Human Gate      |      15 | Durable random sample and server Publish boundary integrated      | Candidate deployment and full direct-request/browser acceptance                 |
| Red team        |      20 | No unauthorized attacks                                           | Official target assignment and report                                           |
| AI log          |       5 | Actual changed/rejected findings and limitations recorded         | Final submission review                                                         |

No PA4 numeric total is claimed before these measurements. See PA4.md and the
final QA handoff for evidence and exact acceptance commands.
