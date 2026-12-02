# PA4 integration verification

## Integration pilot

The integration preserves the defensive verification, checker quota/proxy
changes and product branches through normal merge commits. The official
dataset is unchanged. No deployment or model evaluation was requested for
this pilot.

The Human Gate finalization action is an owning-TA POST with an empty object
to /v1/labs/{id}/human-gate. It uses the existing durable sampling transaction.
GET remains read-only. The Publish screen offers finalization after the
deadline. A cookie-authenticated POST requires the session CSRF token.

The public runner checks all current counted verdicts through /verdicts,
including replacement of the earlier submission. It compares the active
review obligations against all non-pass verdicts plus ceil(P/10) passes.
It verifies stable sample membership on repeated reads and finalization,
Publish refusal, confirmed deductions and student-only published results.
Full execution of this runner is deferred.

## Deferred acceptance commands

Use Node 24.11.0. Start from the exact candidate SHA and a fresh local test
database. Keep provider credentials out of tests and Docker sandboxes.

| Command                                                                                                                                                            | Prerequisites                                                                                                | Acceptance                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| npm ci --ignore-scripts                                                                                                                                            | Dependency installation network                                                                              | Successful lockfile install                                                |
| npm run lint; npm run format:check; npm run typecheck                                                                                                              | Installed root dependencies                                                                                  | All exit 0                                                                 |
| npm test                                                                                                                                                           | No provider keys needed                                                                                      | Backend suites pass, no unexpected skips                                   |
| node --test test/checker-cli.test.ts test/checker-input-boundaries.test.ts test/checker-provider-boundaries.test.ts                                                | No network/model                                                                                             | CLI input/output and fake-provider controls pass                           |
| node --test test/human-gate-foundation.test.ts test/human-gate-publish-readiness.test.ts test/human-gate-review-publication.test.ts test/published-results.test.ts | Disposable SQLite                                                                                            | Exact sample, stable restarts, direct Publish denial and immutable results |
| node --test test/auth-session.test.ts test/product-api.test.ts                                                                                                     | Disposable SQLite                                                                                            | Login/logout, CSRF, revocation, roles and private data scopes              |
| node --test test/durable-quota-boundaries.test.ts test/checker-marking-quota.test.ts                                                                               | No real provider                                                                                             | Shared budgets, TPD, uncertain accounting and bounded waits                |
| node test/eval-cases/verify-official.ts datasets/official-dev                                                                                                      | Official data present                                                                                        | 128 hashes match                                                           |
| npm --prefix frontend ci --ignore-scripts                                                                                                                          | Dependency installation network                                                                              | Successful frontend lockfile install                                       |
| npm --prefix frontend run typecheck; npm --prefix frontend run lint; npm --prefix frontend test; npm --prefix frontend run build                                   | Frontend dependencies                                                                                        | All pass                                                                   |
| node --test --test-concurrency=1 --test-reporter=spec test/sandbox/*.test.ts                                                                                       | Linux Docker cgroup v2, freshly built approved judge manifest, SANDBOX_JUDGE_IMAGE and SANDBOX_RUN_ATTACKS=1 | M1–M9 pass, no unexpected skips, no leftover labeled containers            |
| npm run e2e:public                                                                                                                                                 | Approved deployment of this candidate, HTTPS BASE_URL, five synthetic credentials through E2E_ACCOUNTS_PATH  | All runner assertions pass                                                 |
| gitleaks git --redact --no-banner                                                                                                                                  | Gitleaks                                                                                                     | No real credentials in history                                             |

The public E2E consumes model quota when its deployment has MODEL_OFF=0.
The isolated tests above use fake or disabled models. Full evaluation and
three same-source repeats require separate explicit quota scheduling.

## Controlled restart check

After the submission deadline and completed judging, the owning TA finalizes
the sample and records /human-gate plus /reviews. The operator then restarts
the test API and Worker with the same persistent SQLite file. Repeating both
reads and finalization must return the identical sampled review identities
and counts. No restart endpoint is exposed over the public API.

Use the existing queue crash/recovery and sampling-reopen tests for automated
coverage. The public runner verifies read/re-finalization stability. The
restart procedure is deferred to final acceptance.

## Production policy preparation

Migration 005 adds the provider daily token cap without deleting ledger rows.
Existing operator policies with null TPD need an approved tokensPerDay value
before production model-on rollout. Update trusted policy configuration using
the existing DurableLedger.configure API, preserving every reservation and
settlement. Runtime deployment and policy updates were not performed here.
Use the approved Groq, Gemini and NVIDIA limits for their shared lab budget.

The assigned third-party target has not been announced. Red-team execution
is pending assignment and does not prevent checker integration work.
