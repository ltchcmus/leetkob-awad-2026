# LeeTKOB

**CSC13114 — Advanced Web Application Development (2026–2027)**

LeeTKOB is a teaching-assistant support system for C++ lab assessment. The API
stores submissions and jobs in SQLite; a separate Worker judges C++ in Docker
and checks Accepted submissions against hard rules and guarded semantic constraints.
The model provides verdicts and source evidence, while TAs control deductions,
review required verdicts and publish marks through an atomic publication gate.

See [PA5 release and verification](PA5.md) for appeals, judge status,
observability and load. [PA4 submission evidence](PA4.md) and its
[historical assessment](docs/evidence/pa4-self-assessment-historical.md) remain
available for the earlier milestone.

## Team

| Member            | Student ID | Responsibilities                                                  |
| ----------------- | ---------- | ----------------------------------------------------------------- |
| Nguyễn Hưng Thịnh | 23120200   | SQLite, publication transactions, data integrity and verification |
| Lê Thành Công     | 23120222   | Project infrastructure, API server integration, CI and release    |
| Nguyễn Phúc Hậu   | 23120252   | HTTP contract, authentication, contract tests and self-assessment |

## Public deployment and release

- [React application](https://lethanhcong.click/ui/)
- [API console](https://lethanhcong.click/)
- [Runtime version](https://lethanhcong.click/version) · [frontend version](https://lethanhcong.click/ui/version.json)
- [PA4 tagged source](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa4)

The version endpoints report the current PA5 deployment SHA. The PA5 report
links the public walkthrough procedure, verified runtime evidence, and the load
test results. Historical tag and deployment provenance is recorded in [PA4.md](PA4.md).

PA5 production uses Groq GPT-OSS 20B with a USD 0 model spending cap. The
public judge and guarded semantic checker report separate outcomes. TA review
controls every confirmed deduction and the publication of marks.
[PA5 production evidence](PA5.md#deployment-and-rollback)

## PA4 functionality

- Docker-based C++ judging and isolated execution; hard rules run before model inference.
- Strict model schema, exact source evidence, timeout, per-lab budget and model-independent deductions.
- SQLite-backed queue and durable quota accounting, including RPM/RPD/TPM/TPD and uncertain usage.
- Role-specific Admin, TA and Student workflows, session authentication, class/lab management and submissions.
- Human Gate: all violation and unsure verdicts, plus server-random 10% of eligible passes (rounded up), enter the TA review queue.
- Publish is enforced by the API and exposes finalized deductions only after authorized review.

See [PA4 report](PA4.md) for implementation evidence and [verification runbook](docs/verification/pa4-final-qa.md) for execution instructions.

## CI and evaluation evidence

**Latest release verification:** [Current `pa4` commit and source](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa4) · [Commit history of `pa4`](https://github.com/ltchcmus/leetkob-awad-2026/commits/pa4/) · [Latest PA4 CI runs, logs and results](https://github.com/ltchcmus/leetkob-awad-2026/actions?query=branch%3Apa4).
For the latest release, open the tagged source to obtain its commit SHA, then select the
workflow runs with that same SHA in the Actions listing. These links remain current when
`pa4` is updated. The fixed run links below are retained as historical evidence of the
recorded candidate; a successful historical run does not establish the result for a newer commit.

The following runs were triggered for the `pa4` tag at commit `069979baac919b96af501b6ca4a34ce787a9b77c`.

| Workflow     | Run                                                                                   | Last reported status                                      |
| ------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Quality #130 | [46895940726](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46895940726) | PASS (37 s)                                               |
| Sandbox #92  | [46895940713](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46895940713) | PASS (3 min 25 s)                                         |
| Eval #31     | [46895941014](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46895941014) | In progress at last observation; see run for final result |

The [completed real-model Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46876446174)
at checker commit `5b90cb6` generated fresh predictions for the official and own datasets.
It is separate from the tag evaluation.

| Dataset      | Pairs | Wrongful deductions | Recall | Unsure |
| ------------ | ----: | ------------------: | -----: | -----: |
| Official dev |   102 |                   0 |   100% |  1.96% |
| Own          |    10 |                   0 |   100% |     0% |
| Extra own    |    10 |                   0 |   100% |     0% |
| Baseline own |    80 |                   0 |   100% |     0% |

The original scorer exited 0 on all four datasets. Official dataset integrity: 128 verified hashes.
The full CI run used 78,578 tokens over 49 dispatched model calls; estimated free-tier cost was USD 0
(actual billing unavailable). At the reported Developer reference prices of $0.33/M input and
$0.71/M output including reasoning, the estimated equivalent was USD 0.03085.
See [raw evaluation evidence](runs/pa4-finalization/ci-eval) and [pricing](https://console.groq.com/docs/model/openai/gpt-oss-120b).

Earlier verification recorded a 209-scenario pilot, hosted backend 574/574, frontend 40/40
and Sandbox 104/104. All five guardrail mutation checks passed. These results are tied to
their recorded source SHAs; the tag CI links identify the later release separately.
The `real-model` evaluation is configured as a required check on `main`; required checks and
code-owner approval protect integration. Fork source is refused before provider secret access.

## Requirements and local setup

Use Node.js 24.11.0, npm, Git and a Linux Docker engine for sandbox and checker execution.
The automated offline quality suite does not require a model provider key.

```sh
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
```

For API and Worker startup, see the [setup walkthrough](PA3.md#local-setup-and-official-walkthrough)
and the [PA4 runbook](docs/verification/pa4-final-qa.md). Both processes use the same explicit
SQLite path. [.env.example](.env.example) lists configuration; never commit credentials.

### Frontend

From the repository root:

```sh
npm ci --prefix frontend
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
```

Serve `frontend/dist/` at `/ui/` under the same HTTPS origin as the API.
For local UI development use `npm --prefix frontend run dev`.
See [PA4 deployment evidence](runs/pa4-finalization/deployment.json) and the [final QA runbook](docs/verification/pa4-final-qa.md).

## Checker and offline verification

From the repository root (PowerShell):

```powershell
New-Item -ItemType Directory -Force output | Out-Null
node test/eval-cases/verify-official.ts datasets/official-dev
$env:MODEL_OFF = '1'
node src/checker/cli.ts --data datasets/official-dev --predictions output/pa4-offline-predictions.jsonl
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions output/pa4-offline-predictions.jsonl
```

The CLI reads statements, constraints and source; the original scorer reads labels only
after predictions are generated. The offline run produced all 102 pairs without model access;
its expected scorer exit is 1 (0 wrongful, 40.54% recall, 46.08% unsure).
This is an offline safety check, not a real-model evaluation pass.
See [PA4 execution commands](docs/verification/pa4-final-qa.md) for Docker, proxy and Sandbox reproduction.

## Model and quota configuration

Production uses `MODEL_OFF=0`. The configured order is Groq GPT-OSS 120B → Gemini 3.1
Flash-Lite → NVIDIA Nemotron 3 Nano Omni. At deployment, Groq was eligible and the
unverified fallbacks were fail-closed. All attempts share a bounded deadline and the Worker
reserves quota before dispatch. Existing provider credentials and uncertain reservations were preserved.
See [provider profile and eligibility](src/ai/README.md).

## Marking with the real model

Build the checker image with `Dockerfile.checker`. Set the three paths below to
the separate marking environment file, the dataset directory and a prediction
directory writable by the container's node user.

```sh
docker build --provenance=false -f Dockerfile.checker -t leetkob-checker:pa4 .
docker run --rm --env-file "$MARKING_ENV" --env HTTPS_PROXY --env NO_PROXY \
  --mount "type=bind,source=$DATA_DIR,target=/data,readonly" \
  --mount "type=bind,source=$PREDICTIONS_DIR,target=/results" \
  leetkob-checker:pa4 --data /data --predictions /results/predictions.jsonl
```

The marking profile uses `MODEL_OFF=0`, `LLM_PRIMARY=groq`,
`LLM_ALLOW_PAID=false`, `LLM_LAB_BUDGET_USD=0`, `LLM_LAB_MAX_CALLS` and
`LLM_LAB_MAX_TOKENS`. Supply `GROQ_API_KEY`, `GROQ_MODEL`,
`GROQ_FREE_VERIFIED_MODEL`, `GROQ_RPM`, `GROQ_RPD`, `GROQ_TPM`, `GROQ_TPD` and
`GROQ_CONCURRENCY` using the approved account limits. Leave the fallback
provider variables unset. The only provider host for that profile is
`api.groq.com:443`.

The image waits for a reported local minute window before retrying an
undispatched model request. The same configured quotas apply across the run.
Daily and lab denials return unsure immediately. The model phase is bounded by
28 minutes so the checker can finish hard rules and write predictions within
the marking budget. For offline verification use `MODEL_OFF=1` with
Docker's --network none and omit the environment file.

## Documentation

| Document                                                          | Purpose                                                                           |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [PA4.md](PA4.md)                                                  | Current milestone report, evaluation, guardrails, Human Gate and release evidence |
| [SELF_ASSESSMENT_REPORT.md](SELF_ASSESSMENT_REPORT.md)            | Criterion-level self-assessment                                                   |
| [AI-LOG.md](AI-LOG.md)                                            | Tools, changes and rejected suggestions                                           |
| [Finalization](docs/verification/pa4-finalization.md)             | Pilot, deployment and verification evidence                                       |
| [QA and marking runbook](docs/verification/pa4-final-qa.md)       | Reproducible commands and acceptance checks                                       |
| [Coverage ledger](docs/verification/pa4-coverage.md)              | Executable coverage and distinct-scenario tracking                                |
| [Submission handoff](docs/verification/pa4-submission-handoff.md) | Follow-up verification and release instructions                                   |
| [PA3.md](PA3.md)                                                  | Historical prototype, setup and synthetic-account walkthrough                     |
| [PA2.md](PA2.md)                                                  | Historical publishing contract and quality gate                                   |

Historical milestone snapshots are available at [pa2](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa2)
and [pa3](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa3). The current PA4 implementation
supersedes historical descriptions of missing C++ execution, AI integration and user interfaces.

## Submission

Submit the repository ZIP including `.git`, with the filename total matching the actual
self-assessment, and attach `marking.env` separately. The marking file contains the authorized
model credential and must remain outside Git and the ZIP. Exclude private databases, backups,
keys, local environment files and dependency caches. The submission snapshot must match the
`pa4` tag; the CI table above is tied to its explicitly recorded commit.

## Verification limits

The three full repeated evaluations, enforced RED-to-GREEN merge-block evidence, complete
public/browser acceptance and assigned red-team report are not yet established by the recorded
results. The lecturer's held-out score is estimated from dev-set performance, not observed.
See [PA4.md](PA4.md) for the interrupted evaluation, historical guardrail commit limitations,
and marking rehearsal scope. No red-team execution took place without an authorized target.
