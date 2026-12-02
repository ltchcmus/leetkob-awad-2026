# LeeTKOB — PA4 submission

**CSC13114 — Advanced Web Application Development (2026–2027)**

LeeTKOB helps TAs review C++ lab submissions before publishing marks. The API
stores submissions and jobs in SQLite. A separate Worker judges code in Docker
and sends Accepted submissions to hard rules and semantic review. The model
returns verdicts and evidence. The TA configures deductions and reviews
verdicts before Publish.

- [Setup, official walkthrough and release evidence](PA3.md)
- [Rubric self-assessment](SELF_ASSESSMENT_REPORT.md)
- [Frozen official evaluation and telemetry](runs/pa3-dev-groq/README.md)
- [Engineering decisions and AI use](AI-LOG.md)

## Public PA#3 deployment

Open the [React UI](https://lethanhcong.click/ui/) or [API console](https://lethanhcong.click/).
The [PA#3 walkthrough](PA3.md#public-walkthrough) provides synthetic accounts,
setup and expected results. The API and Worker run separately and share a
persistent SQLite database. Docker compiles and runs student C++ in isolation.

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
See [deployment verification and known limits](runs/pa3-public-e2e/README.md).

## PA#3 setup and checks

Use Node.js 24.11.0. The automated quality suite requires no provider key.
Use a Linux Docker engine for the separate sandbox and product walkthrough.

```powershell
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
```

[Start the API and Worker and run the five-account walkthrough](PA3.md#local-setup-and-official-walkthrough).
Both processes use the same explicit SQLite path. [.env.example](.env.example)
lists settings. The entrypoints read their process environment.

## Checker and official evaluation

```powershell
New-Item -ItemType Directory -Force output | Out-Null
node test/eval-cases/verify-official.ts datasets/official-dev
$env:MODEL_OFF = '1'
node src/checker/cli.ts --data datasets/official-dev --predictions output/pa3-predictions.jsonl
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions output/pa3-predictions.jsonl
docker build --provenance=false -f Dockerfile.checker -t leetkob-checker:pa3-local .
```

The CLI reads statements, constraint definitions and source. The scorer reads
labels after predictions are generated. PA#3 accepts offline scorer exit 0 or 1.
The aggregate thresholds apply in PA#4. [Docker reproduction](PA3.md#checker-and-evaluation)

The default semantic router uses Groq GPT-OSS 120B first, Gemini 3.1 Flash-Lite
second and NVIDIA Nemotron 3 Nano Omni third when each is eligible. All
attempts share one 30-second deadline and the worker reserves quota in SQLite
before provider dispatch. [Provider profile and eligibility](src/ai/README.md)

The official run used a fixed Groq-only profile. It evaluated 102 pairs in 39 calls for 47
submissions. It measured 48,315 input, 6,861 visible output and 3,317
reasoning tokens. Scaling by 80/47 gives about 67 calls, 82,238 input,
11,678 visible output and 5,646 reasoning tokens. At published developer
rates the projected cost is
`(48,315 × 0.15 + (6,861 + 3,317) × 0.60) × (80/47) / 1,000,000 ≈ USD 0.02273`.
Estimated cost on the owner-confirmed Free tier is USD 0. Actual billing
was unavailable. [Groq run](runs/pa3-dev-groq/README.md) ·
[Published rates](https://console.groq.com/docs/models)

### PA4 marking command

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

## PA#2 historical contract and release record

### Team Members

| Member            | Student ID | Responsibilities                                                  |
| ----------------- | ---------- | ----------------------------------------------------------------- |
| Nguyễn Hưng Thịnh | 23120200   | SQLite, publication transactions, data integrity and verification |
| Lê Thành Công     | 23120222   | Project infrastructure, API server integration, CI and release    |
| Nguyễn Phúc Hậu   | 23120252   | HTTP contract, authentication, contract tests and self-assessment |

## 1. Project Overview

LeeTKOB is a teaching assistant support system designed to help manage and verify programming lab assessments.

PA#2 establishes the publishing boundary for lab results, including HTTP authentication, class ownership validation, transactional publication, persistent receipts, error handling and automated contract tests.

The implementation uses Node.js, TypeScript, native HTTP and SQLite.

**Current scope:** The system handles the publication of previously prepared assessment results. Student C++ execution, AI-based grading, full user interfaces and production authentication are outside the PA#2 implementation.

## 2. Requirements

- Windows 11, Linux or another compatible development environment
- Node.js 24.11.0
- npm
- Git

No external database server, Docker environment or model API key is required for the PA#2 local demonstration.

## 3. Installation and Quality Checks

Clone the team repository:

```bash
git clone https://github.com/ltchcmus/leetkob-awad-2026.git
cd leetkob-awad-2026
git checkout pa2
```

Use Node.js 24.11.0 and install dependencies:

```bash
node -v
npm ci
```

Run the four required quality checks:

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
```

| Check     | Purpose                                        |
| --------- | ---------------------------------------------- |
| lint      | Validate source code against ESLint rules      |
| format    | Verify code formatting                         |
| typecheck | Validate TypeScript types                      |
| tests     | Execute authentication and HTTP contract tests |

The test suite contains 26 tests covering authentication, authorization, publishing behavior, concurrency, persistence and error handling.

Each quality check must exit successfully before its corresponding pull request is merged.

## 4. Configuration

Application configuration uses environment variables. The `.env.example` file lists the supported variables without storing credentials.

| Variable          | Default           | Description                                            |
| ----------------- | ----------------- | ------------------------------------------------------ |
| `HOST`            | `127.0.0.1`       | Server bind address                                    |
| `PORT`            | `3000`            | HTTP server port                                       |
| `DATABASE_PATH`   | `data/leetkob.db` | SQLite database file                                   |
| `DEMO_AUTH_TOKEN` | Required          | Local demo authentication token, minimum 32 characters |

The application reads process environment variables directly. It does not automatically load a `.env` file.

Do not commit authentication tokens, local databases or other secrets.

## 5. Local HTTP Demonstration

The following commands are intended for Windows PowerShell.

Create a temporary SQLite database, configure the server and generate a secure demo token:

```powershell
$D = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))

$env:DATABASE_PATH = "$D/demo.db"
$env:HOST = '127.0.0.1'
$env:PORT = '3108'

$env:DEMO_AUTH_TOKEN = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"

npm.cmd run demo:seed
```

Start the API server in the same PowerShell session:

```powershell
$server = Start-Process node -ArgumentList 'src/server.ts' -NoNewWindow -PassThru
```

After the server reports that it is listening, send two publication requests:

```powershell
$url = "http://127.0.0.1:$env:PORT/v1/labs/1/publish"

foreach ($i in 1,2) {
    curl.exe -sS -D "$D/h$i" -o "$D/b$i" -w '%{http_code}\n' -H "Authorization: Bearer $env:DEMO_AUTH_TOKEN" -H 'Content-Type: application/json' -d '{}' $url
}
```

**Expected behavior:**

- Both requests return HTTP 200.
- Both responses contain identical receipt bodies.
- The second response contains `Idempotent-Replayed: true`.
- The first response does not contain the replay header.

Check the responses:

```powershell
Get-FileHash "$D/b1","$D/b2"
Select-String -Path "$D/h1","$D/h2" -Pattern 'Idempotent-Replayed'
```

Verify authentication failure with an invalid token:

```powershell
curl.exe -i -H 'Authorization: Bearer invalid' -H 'Content-Type: application/json' -d '{}' $url
```

The expected response is HTTP 401 with an RFC 9457 problem JSON body.

Stop the server and clear sensitive environment variables:

```powershell
Stop-Process -Id $server.Id

Remove-Item Env:DEMO_AUTH_TOKEN,Env:DATABASE_PATH,Env:HOST,Env:PORT
```

The demo uses synthetic lab data and does not require real student information.

## 6. Architecture

| File                            | Responsibility                                  |
| ------------------------------- | ----------------------------------------------- |
| `src/server.ts`                 | HTTP server initialization and configuration    |
| `src/app.ts`                    | HTTP routing, validation and response handling  |
| `src/auth.ts`                   | Authentication adapter                          |
| `src/problem.ts`                | Standardized API error responses                |
| `src/repository.ts`             | SQLite persistence and publication transactions |
| `scripts/seed-demo.ts`          | Prepare synthetic demo data                     |
| `test/auth.test.ts`             | Authentication tests                            |
| `test/publish.contract.test.ts` | HTTP and publication contract tests             |

Publication follows the documented HTTP contract.

It validates authentication and class ownership, checks publication requirements and persists results in SQLite.

Publication receipts, marks and audit records are committed atomically. Repeated valid publication requests return the original receipt without creating duplicate records.

## 7. API Contract

**Endpoint:**

```http
POST /v1/labs/{labId}/publish
```

Authentication uses a Bearer token.

Important response statuses include:

| Status | Meaning                                             |
| ------ | --------------------------------------------------- |
| 200    | Published successfully or existing receipt replayed |
| 400    | Invalid JSON or request validation                  |
| 401    | Authentication required                             |
| 403    | Insufficient role permissions                       |
| 404    | Lab not found or inaccessible                       |
| 405    | HTTP method not allowed                             |
| 409    | Publication prerequisites not satisfied             |
| 413    | Request body exceeds allowed size                   |
| 415    | Unsupported media type                              |
| 500    | Internal server error                               |
| 503    | Publication temporarily unavailable                 |

Detailed requirements and expected behavior are documented in:

- [Requirements](docs/requirements.md)
- [Publish Lab Contract](docs/contract/publish-lab.md)
- [Coverage Map](docs/contract/coverage.md)

## 8. CI and Development Workflow

Each team member works on a separate task branch and submits changes through a pull request.

GitHub Actions executes four required quality checks on pull requests to main, pushes to main, and the pa2 tag:

1. lint
2. format
3. typecheck
4. tests

The active `main` branch ruleset requires pull requests, up-to-date branches and passing `lint`, `format`, `typecheck` and `tests` checks before merging. Force pushes and branch deletion are blocked.

[PR #8](https://github.com/ltchcmus/leetkob-awad-2026/pull/8) demonstrates CI enforcement: an intentional HTTP replay regression failed the required tests check and blocked merging. After restoring the correct HTTP 200 response, all checks passed and the PR was merged.

## 9. Security and Resource Limits

The PA#2 implementation does not integrate a model provider.

- Active model provider: none
- Model API key: none
- Model budget and actual spending: USD 0 per lab and USD 0 total
- Model API calls: 0
- Production authentication: not implemented

The local demonstration uses a temporary authentication token and synthetic assessment data.

Permissions and secret-handling requirements are documented in [docs/permissions.md](docs/permissions.md).

## 10. Project Documentation

| Document                    | Purpose                                |
| --------------------------- | -------------------------------------- |
| `AGENTS.md`                 | Project development rules              |
| `AI-LOG.md`                 | Task decisions and AI assistance       |
| `docs/permissions.md`       | Permissions and secret handling        |
| `docs/provenance.md`        | Project information                    |
| `docs/contract/`            | HTTP contract and test coverage        |
| `PA2.md`                    | PA#2 implementation evidence           |
| `SELF_ASSESSMENT_REPORT.md` | Evaluation against assignment criteria |

The [dated evidence](docs/evidence/thinh-sqlite-and-gitleaks.md) distinguishes Thịnh's baseline SQLite/secret scan from Công's candidate-release Gitleaks scan and ZIP verification. The exact final commit SHA, tag CI, new scan results and archive verification are recorded in `.git/pa2-release-verification.json` inside the submitted ZIP.

## 11. PA#2 Submission

The PA#2 submission uses Git tag `pa2`, including the SQLite and HTTP routing repairs from [PR #12](https://github.com/ltchcmus/leetkob-awad-2026/pull/12).

After the final release tag has been updated and verified, it can be checked out using:

```bash
git fetch --tags
git checkout pa2
```

The final submission archive must include the repository history and required documentation while excluding `node_modules`, local databases and secrets.

**Submission deadline:** 11 November 2026, 22:00 (Asia/Ho_Chi_Minh).

The submission archive must be checked against the release tag, CI results and Gitleaks scan, then extracted and verified before upload.

## Historical PA2 roadmap

At the historical PA2 checkpoint, the following capabilities were future work. Current implementation and acceptance evidence are described in PA4.md:

- Isolated C++ execution and sandboxing
- AI-assisted grading and model integration
- Student and teaching assistant interfaces
- Production identity and account management
- Evaluation datasets and automated grading analysis
- Deployment, monitoring and performance evaluation

These capabilities are intended for subsequent development milestones.

## PA4 deployed candidate (current)

Production UI: https://lethanhcong.click/ui/ · Backend and frontend source:
`5b90cb6e714cc3ccabe216f90425a5fdcfb30ecc`. API, Worker and Caddy passed essential
health checks after migration 011. MODEL_OFF=0 enables eligible Groq inference;
configured priority remains Groq → Gemini → NVIDIA, with unverified fallbacks ineligible.
No provider key or uncertain reservation was reset. Post-cutover application acceptance
is delegated to independent QA; no new public E2E or model smoke was run after the
deployment cutover. Comprehensive acceptance is a separate verification step.

[PA4 report](PA4.md) records the completed real CI: official 102 pairs, zero wrongful,
100% recall, 1.96% unsure, all 100 own pairs passing. Three identical-checker repeats
and enforced RED→GREEN proof remain incomplete. The interrupted 94-pair local attempt
and its 8494-token uncertain bound are preserved. The 209-scenario pilot and prior
hosted backend 574/frontend 40/Sandbox 104 results are evidence at their recorded SHAs,
not a claim that final independent acceptance has run.

The delivery contains two separate files: the repository ZIP with `.git`,
and the actual `marking.env` beside it. Keep marking.env private and outside Git/ZIP.
It uses only Groq `openai/gpt-oss-120b`, MODEL_OFF=0, one attempt, 1024 output tokens,
30-second call timeout and USD 0/free-only. It targets only **api.groq.com**.
MODEL_OFF=1 disables model inference. The original `.env` is ignored and unchanged.

Use [final QA/marking commands](docs/verification/pa4-final-qa.md) and
[actual finalization/deployment evidence](docs/verification/pa4-finalization.md).
The [submission self-assessment](SELF_ASSESSMENT_REPORT.md) claims **71/100**.
The separate [planning target](docs/verification/pa4-score-target.md) is **99/100**.
The assessment explains each rubric band and the incomplete requirements. The ZIP
filename uses 71. See [tag workflow status](https://github.com/ltchcmus/leetkob-awad-2026/actions?query=branch%3Apa4)
and the [handoff](docs/verification/pa4-submission-handoff.md) for remaining verification.
Classroom upload is performed manually by the team.
