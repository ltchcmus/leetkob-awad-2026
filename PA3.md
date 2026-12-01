# PA#3 evidence guide — LeeTKOB

LeeTKOB · CSC13114 · PA#3 · [Repository](https://github.com/ltchcmus/leetkob-awad-2026).

Team: Nguyễn Hưng Thịnh (23120200), Lê Thành Công (23120222), Nguyễn Phúc Hậu (23120252).

## Candidate and submission status

Frozen official Groq evaluation source: `e2b5e5359612636ac66499684d202d15160039e2`.
Effective three-provider runtime includes the NVIDIA accounting fix `9b9d7ad`.
[Candidate evidence and provenance](runs/pa3-dev-groq/README.md) ·
[Rubric self-assessment](SELF_ASSESSMENT_REPORT.md)

| Submission item                                       | Status                                                                                                                                                                                          |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public URL and deployment verification                | [React UI](https://lethanhcong.click/ui/) · [API console](https://lethanhcong.click/) · [Backend version](https://lethanhcong.click/version) · [Deploy evidence](runs/pa3-public-e2e/README.md) |
| Public synthetic accounts                             | See the five marking accounts below                                                                                                                                                             |
| Candidate hosted CI                                   | [Quality on main](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46273552501) · [Sandbox on main](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46273552706)           |
| Pushed `pa3` tag and its Sandbox CI URL               | [CI runs for pa3](https://github.com/ltchcmus/leetkob-awad-2026/actions?query=branch%3Apa3) (check the run for the submitted SHA)                                                               |
| Deployment walkthrough recording (up to five minutes) | [Video walkthrough](https://youtu.be/NOf3LnkFhXw)                                                                                                                                               |
| Final ZIP including `.git`                            | **PENDING**                                                                                                                                                                                     |
| Predictions, scorer reports and call logs             | [Current MODEL_OFF and MODEL_ON](runs/pa3-dev-groq/README.md) and [historical Gemini run](runs/pa3-dev-numbered/README.md)                                                                      |

The PA#3 rubric marks the public walkthrough in R1 and requires Sandbox CI
on the submitted tag for the highest R2 band. PA#3 has no aggregate evaluation
pass mark. The offline marking command accepts scorer exit 0 or 1.

## Architecture

HTTP API → SQLite submission snapshot and durable job → separate Worker →
Docker compile/run → judge status → hard rules and semantic checker for
Accepted submissions → TA review → transactional Publish. A definite hard
rule prevents a model call for that constraint. Only the owning TA sees review
evidence and confirms decisions. Students see judge progress, final status
and per-test results before Publish. The model cannot set a deduction.
[Interfaces](docs/pa3-interfaces.md) · [Publish contract](docs/contract/publish-lab.md) ·
[FAQ-08 through FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-08)

## Public walkthrough

Open the [UI](https://lethanhcong.click/ui/) and choose the workspace for the
account. Paste the bearer token in the connection form. These five credentials
are intentionally public and scoped to synthetic marking data.

| Workspace           | Demo bearer token                                               |
| ------------------- | --------------------------------------------------------------- |
| Admin               | `leetkob-demo-f13c8dc9d3dda72489429a3ab622b1a7ba14008dda3e11c0` |
| TA class A          | `leetkob-demo-95b26d660fe7e4bd8a6019fe13ee38d1d0dddbf687c11b2d` |
| TA class B          | `leetkob-demo-b7d2e016b5c5b9ec7e59948fdac1437b2f137db6a4882f85` |
| Student A (class A) | `leetkob-demo-d74681c874e5f038c987ad272466aab57bd4726563e1ad1d` |
| Student B (class A) | `leetkob-demo-49d88e5de435fb5182e7120fa1fba79c5e88326c9ff15720` |

1. Connect as TA A. Create a fresh lab in class 1 with the official sort-merge
   template and a future deadline. The template includes the statement, seven
   tests, and deductions of 30 tenths for C1 and 40 tenths for C2.
2. Connect as Student A for s01, Student B for s04, then Student A for s09.
   Use the official source in each submission. Poll for AC and seven AC tests.
3. As TA A, inspect C1/C2 verdicts and the original-source evidence. After the
   deadline, Publish returns 409 until the TA confirms required decisions.
   Confirm the decisions, publish, and replay to verify the receipt is stable.
4. Connect as TA B and check the same lab and review queue return 404.
   Students receive 403 for review or Publish and see only judge status.

| Fixture | Judge  | C1        | C2        |
| ------- | ------ | --------- | --------- |
| s01     | AC 7/7 | pass      | pass      |
| s04     | AC 7/7 | violation | violation |
| s09     | AC 7/7 | pass      | violation |

Set `E2E_ACCOUNTS_PATH` to a local JSON file containing the five demo account
objects with a `token` field, in the order shown above, and run
`npm run e2e:public`. [Sanitized report](runs/pa3-public-e2e/report.json).

## Local setup and official walkthrough

Run the [quality commands](README.md#pa3-setup-and-checks) with Node 24.11.0.
Use a Linux Docker engine. Run these PowerShell commands from the repo root.

```powershell
docker build --provenance=false -t leetkob-judge:pa3-local -f Dockerfile.judge judge
$env:SANDBOX_JUDGE_IMAGE = docker image inspect leetkob-judge:pa3-local --format '{{index .RepoDigests 0}}'
$env:SANDBOX_RUN_ATTACKS = '1'
$env:MODEL_OFF = '1'
node --test --test-concurrency=1 --test-reporter=spec test/sandbox/*.test.ts
docker ps -aq --filter label=leetkob.sandbox.run
```

The suite covers M1–M9, the five-account official sort-merge walkthrough,
worker stop/restart and real crash reconciliation. A clean run has no sandbox
skips and the last command returns no IDs.

For an interactive HTTP demo, run `node scripts/synthetic-accounts.ts` to
create classes and accounts. Tokens remain in ignored
`data/pa3-synthetic/accounts.json`. The script creates no lab. In the API
terminal:

```powershell
$env:DATABASE_PATH = (Resolve-Path data/pa3-synthetic/app.db).Path
$env:AUTH_ADAPTER_MODULE = (Resolve-Path scripts/synthetic-auth-adapter.ts).Path
$env:HOST = '127.0.0.1'
$env:PORT = '3000'
npm start
```

In a second terminal at the repository root:

```powershell
$env:DATABASE_PATH = (Resolve-Path data/pa3-synthetic/app.db).Path
$env:WORKER_ADAPTER_MODULE = (Resolve-Path src/worker/execution-adapters.ts).Path
$env:SANDBOX_JUDGE_IMAGE = docker image inspect leetkob-judge:pa3-local --format '{{index .RepoDigests 0}}'
$env:MODEL_OFF = '1'
node src/worker/main.ts
```

1. As class A TA, use `POST /v1/labs` with a future deadline, the official
   sort-merge statement, all seven test input/output pairs, and C1/C2 with
   deductions of 30/40 tenths.
2. As the two enrolled students, submit `s01`, `s04`, then `s09` through
   `POST /v1/labs/{labId}/submissions`. Poll each receipt at
   `GET /v1/submissions/{submissionId}`. Each reaches AC with seven per-test
   verdicts. The third submission replaces the first for its student.
3. Query `GET /v1/labs/{labId}/reviews` as the owning TA, foreign TA
   and student. Expect 200, 404 and 403 respectively. The owning TA sees
   verdicts, evidence and the configured deductions.
4. After the deadline, Publish returns 409 while reviews are pending.
   Decide them through `POST /v1/reviews/{reviewId}/decision` using the
   current review version and exact source evidence for violations. Publish
   returns 200 after the required reviews. Replay returns the original receipt.

[HTTP walkthrough and reconciliation procedure](docs/contract/g4-five-account-walkthrough.md)

## Checker and evaluation

From the repository root, verify the dataset and reproduce the offline scorer:

```powershell
New-Item -ItemType Directory -Force output | Out-Null
node test/eval-cases/verify-official.ts datasets/official-dev
$env:MODEL_OFF = '1'
node src/checker/cli.ts --data datasets/official-dev --predictions output/pa3-predictions.jsonl
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions output/pa3-predictions.jsonl
docker build --provenance=false -f Dockerfile.checker -t leetkob-checker:pa3-local .
```

The offline Docker variant uses a read-only public dataset and a tmpfs for the
prediction file. Run under a host watchdog when collecting release evidence.

```powershell
$dataset = (Resolve-Path datasets/official-dev).Path
docker run --rm --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,noexec,size=8m --cap-drop ALL --security-opt no-new-privileges --cpus 1 --memory 256m --memory-swap 256m --pids-limit 32 -e MODEL_OFF=1 --mount "type=bind,source=$dataset,target=/data,readonly" --entrypoint sh leetkob-checker:pa3-local -ec 'node src/checker/cli.ts --data /data --predictions /tmp/predictions.jsonl && cat /tmp/predictions.jsonl' | Set-Content -Encoding utf8 output/pa3-predictions.jsonl
```

The checker image runs as a non-root user. Model credentials belong only to
the trusted backend. The public dataset mount is separate from the student
C++ sandbox.

| Run                                         | Pairs | Wrongful |  Recall | Unsure |
| ------------------------------------------- | ----: | -------: | ------: | -----: |
| Final official MODEL_OFF                    |   102 |        0 |  40.54% | 46.08% |
| Historical full MODEL_ON, checker `1c5549f` |   102 |        1 |  72.97% | 32.35% |
| Final MODEL_ON, Groq GPT-OSS 120B           |   102 |        1 | 100.00% |  3.92% |

MODEL_OFF produced 40 pass, 15 violation and 47 semantic unsure. All 55
ban-list pairs were decided. Both scorer runs exit 1 under the PA#4 thresholds. Groq caught 37/37
violations, with one wrongful verdict on dynamic-array/s04 C3. Two
responses with invalid evidence became unsure. See the committed score
and per-call telemetry for the exact results.
Earlier Gemini Worker smoke produced two validated verdicts and one timeout.
Gemini retains the unresolved reservation. The Worker can now use an eligible
provider with independent capacity while enforcing the shared lab budget.
The default order is Groq, then Gemini, then NVIDIA under one 30-second
deadline. The recorded official run used a fixed Groq-only profile.
[Model configuration and eligibility](src/ai/README.md)

The recovered local official walkthrough judged all three submissions AC.
Groq returned C2 pass for s01 and violation for s04 and s09. TA review and
Publish gates were exercised through the product API. [Worker evidence](runs/pa3-dev-groq/worker-retests.json)

## Release handoff

[Pre-deployment acceptance and five-minute recording script](docs/pre-deployment-freeze.md)
· [Own-case review queue](test/eval-cases/human-review.md)

The [Azure profile](docs/deployment/azure.md) describes the host. Runtime
limitations include the unresolved Gemini reservation, historical intermittent
M4 attribution, and the lack of admin management and student published-score
read endpoints. The official Groq run made 39 real calls and had one wrongful
prediction on dynamic-array/s04 C3.

For the submission, attach the public HTTPS URL, five synthetic accounts,
deployed recording, and Sandbox CI URL for the pushed `pa3` tag. Check
that the ZIP contains the tagged repository and `.git` and excludes secrets,
local databases, dependencies and raw verification output. Name it
`23120200-23120222-23120252_<confirmed total>.zip` using the total in the
team-confirmed self-assessment. [Historical PA#2 evidence](PA2.md)

## Post-submission evidence update

The submitted annotated tag `pa3` points to commit
`0b0763bd0b43ed95ead84aacdd2287cd113241d9`. Its
[Quality run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46274426174)
and [Sandbox run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46274426099)
both passed on November 29, 2026. The tagged commit and its original report remain
available from the published tag.

On December 1 the deployment version endpoint reported runtime SHA
`5c0fba132a24ce1e4ce66a560c45c61f36c36df2`. Comparing that runtime commit to
the submitted tag showed no differences in `src/`, `deploy/`, `judge/` or
the two Dockerfiles. The final ZIP has not been independently checked here.
