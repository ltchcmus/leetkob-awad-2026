# Final QA execution handoff

Work only at the original repository root, Node 24.11.0. Freeze a clean candidate
commit and record `git rev-parse HEAD` in each evidence directory. Use fresh ignored
`output/` directories and disposable SQLite. No suite may point at production storage.
No provider keys are required for offline suites. Do not edit labels, the official scorer,
assertions or guards to make a failed check pass.

## Execution order

Run once per candidate; repeat affected suites after an implementation fix.

| Area                     | Exact command from repository root                                                                                                                                                    | Acceptance / artifacts / prerequisites                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Install                  | `npm ci --ignore-scripts`                                                                                                                                                             | Lockfile install; Node 24.11.0                                                                                                                                                                                                       |
| Quality                  | `npm run lint`; `npm run format:check`; `npm run typecheck`; `npm test`                                                                                                               | Exit 0; retain console log and actual counts                                                                                                                                                                                         |
| Official integrity       | `node test/eval-cases/verify-official.ts datasets/official-dev`                                                                                                                       | All 128 hashes unchanged                                                                                                                                                                                                             |
| Hard rules               | `node --test test/hard-rules.test.ts test/hard-rule-macro-alias.test.ts test/hard-rule-callable-alias.test.ts test/hard-rule-catalog.test.ts`                                         | Exact expected outcomes, terminal hard rules make no model calls                                                                                                                                                                     |
| CLI                      | `node --test test/checker*.test.ts test/eval-*.test.ts`                                                                                                                               | Strict parsing, complete unique predictions, guards, bounded interruption, provenance                                                                                                                                                |
| Five guards / fallback   | `node --test test/model-*.test.ts`                                                                                                                                                    | Fake model only; no network; exact evidence, no model deduction, shared fallback budget                                                                                                                                              |
| Mutation                 | `node scripts/pa4-mutations.ts output/final-mutations`                                                                                                                                | Five baseline/assertion-fail/restored triples; JSON and text logs. Child-only in-memory mutations                                                                                                                                    |
| Durable quota / queue    | `node --test test/durable*.test.ts test/worker*.test.ts test/operator-policy.test.ts`                                                                                                 | Atomic reservations, no uncertain quota refund, restart/stale completion, TPD, single persisted verdict set                                                                                                                          |
| Auth/API/migrations      | `node --test test/auth*.test.ts test/api*.test.ts test/product*.test.ts test/workflow*.test.ts`                                                                                       | Real local HTTP, disposable SQLite, cross-class privacy, CSRF and ownership                                                                                                                                                          |
| Human Gate / publication | `node --test test/human-gate*.test.ts test/publish*.test.ts test/published-results.test.ts`                                                                                           | Exact durable random sample; direct Publish denial until all reviews; no early marks                                                                                                                                                 |
| Frontend                 | `npm --prefix frontend ci --ignore-scripts`; `npm --prefix frontend run lint`; `npm --prefix frontend run typecheck`; `npm --prefix frontend test`; `npm --prefix frontend run build` | All exit 0; retain counts/build logs                                                                                                                                                                                                 |
| Sandbox                  | Commands below                                                                                                                                                                        | Linux Docker cgroup v2, M1–M9, no unexpected skip or leftover                                                                                                                                                                        |
| Public E2E/browser       | `npm run e2e:public`                                                                                                                                                                  | Approved deployment; `BASE_URL`, `E2E_ACCOUNTS_PATH` points to five synthetic account credentials. Consumes quota if MODEL_OFF=0. Follow UI login → create → submit → review → Publish → private student result, capture screenshots |
| Secrets                  | `gitleaks git --redact --no-banner`; `git diff --check`                                                                                                                               | Exit 0; `.env` and `marking.env` ignored, no credentials in ZIP                                                                                                                                                                      |
| CI                       | `gh pr checks 36`; `gh run list --branch integration/pa4`                                                                                                                             | Quality, Sandbox, Sonar; protected real-model gate requires explicit scheduling/approval                                                                                                                                             |

PowerShell expands wildcards differently from Node on some versions; use Node 24.11.0
and its test runner glob support, or enumerate the matching paths with `rg --files test`.
The inventory JSON lists the exact files in each category. Commands include overlapping
security checks; repeated execution is never an additional distinct scenario.

## Sandbox on Linux

```sh
docker build --provenance=false -t leetkob-judge:sandbox-v1 -f Dockerfile.judge judge
export SANDBOX_JUDGE_IMAGE=$(docker image inspect leetkob-judge:sandbox-v1 --format '{{index .RepoDigests 0}}')
export SANDBOX_RUN_ATTACKS=1
timeout 900 node --test --test-concurrency=1 --test-reporter=spec test/sandbox/*.test.ts
test -z "$(docker ps -aq --filter label=leetkob.sandbox.run)"
```

Require the immutable manifest to resolve to the built image ID; distinguish the local
manifest from a registry digest. The hosted Sandbox workflow does this and always checks
cleanup. If local Docker lacks a RepoDigest, follow that workflow's dedicated Docker Engine
setup rather than changing the runner to accept a mutable tag.

## Official and own cases / three repeats

Copy `docs/verification/marking.env.example` to ignored `marking.env` and fill approved
Groq credential and caps. This is Groq-only, not the production fallback chain.
`GROQ_FREE_VERIFIED_MODEL` must equal `GROQ_MODEL`. Verify remaining account quota,
estimate requests/tokens for all datasets and repeats, then approve the run explicitly.
Do not use a new process/restart or another key to bypass an exhausted quota.

```sh
node --env-file=marking.env scripts/pa4-eval-ci.ts output/final-eval
PA4_REPEAT_QUOTA_APPROVED=true node --env-file=marking.env scripts/pa4-repeat-eval.ts output/final-three
```

PowerShell: `$env:PA4_REPEAT_QUOTA_APPROVED='true'` before the second command.
Both commands require clean tracked source. They consume real quota. Three repeats share
one router process across all four datasets per run. Keep every run separate, with scorer
reports, predictions, prompts, safe call logs, SHA/config/data digests and comparison.json.
Acceptance: every pair exactly once; zero wrongful deductions, recall ≥90%, unsure ≤20%;
pair variability and min/max rates published even if thresholds fail. Compare authorized
account usage/billing with telemetry; unavailable usage is not zero. Do not approve an
untrusted fork or attach provider keys to a PR test process.

## Held-out marking and restricted network

```sh
docker build -f Dockerfile.checker -t leetkob-checker:pa4 .
mkdir -p output/marking
chmod 777 output/marking
timeout 1800 docker run --rm --env-file marking.env --read-only --memory 512m --pids-limit 64 --cap-drop ALL --security-opt no-new-privileges -v "$PWD/datasets/official-dev:/dataset:ro" -v "$PWD/output/marking:/output" leetkob-checker:pa4 --data /dataset --predictions /output/predictions.jsonl
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions output/marking/predictions.jsonl --json output/marking/score.json
```

The only model host is `api.groq.com`. In the isolated marking network, allow egress
only through the lecturer's single-host proxy, pass its `HTTPS_PROXY` and trust settings
to the container, and keep `NODE_USE_ENV_PROXY=1`. Do not disable TLS validation.
Verify connectivity without credentials first; retain the actual proxy configuration
and timing evidence. The two-case restricted-proxy rehearsal passed; see `runs/pa4-finalization/marking-model-on`.
Checker deadline is bounded below the external 30-minute kill; SIGTERM writes complete
safe unsure rows and exits nonzero rather than claiming an evaluation PASS.

Offline rehearsal: use a separate output directory and the same Docker command with
`--network none -e MODEL_OFF=1` after `--env-file`, external `timeout 900`.
Ban-list pairs remain decided; semantic pairs may be unsure. No key is needed; do not
pass `marking.env` at all for the strictly credential-free offline rehearsal.

## Deployment and final acceptance

Use [deployment preparation](pa4-deployment.md). Record backend `/version` and frontend
build SHA separately. Repeat public E2E only after approved deployment. Confirm budget
visibility to the owning TA, durable sample after restart, revoked sessions, no pre-Publish
deductions, and no duplicate persisted verdicts after Worker recovery. Record evidence,
not only HTTP 200. Test only synthetic accounts and restore no production database backup
over newer writes. Assigned red-team work remains blocked until the official target arrives.
Review all six rubric rows in PA4.md, genuine enforced red→green chain and held-out setup.
Main merge still requires all protected checks and code-owner approval. The submitted tag identifies the packaged integration commit; consult tag runs for their actual status.
