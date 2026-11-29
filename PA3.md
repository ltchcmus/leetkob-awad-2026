# PA#3 evidence guide — LeeTKOB

## Candidate and submission status

Frozen checker/Worker source: `9bfa1e11b459ecf85917208b8044687a6bd56d56`.
[Candidate evidence and provenance](runs/pa3-dev-f2-f3/README.md) ·
[Rubric self-assessment](SELF_ASSESSMENT_REPORT.md)

| Submission item                                       | Status                                                                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Public URL and deployment verification                | **PENDING**                                                                                                       |
| Public synthetic accounts                             | **PENDING**. One admin, two TAs in separate classes and two students in the first TA's class                      |
| Final candidate hosted CI                             | **PENDING**                                                                                                       |
| Pushed `pa3` tag and its Sandbox CI URL               | **PENDING**                                                                                                       |
| Deployment walkthrough recording (up to five minutes) | **PENDING**                                                                                                       |
| Final ZIP including `.git`                            | **PENDING**                                                                                                       |
| Predictions, scorer reports and call logs             | [Final offline run](runs/pa3-dev-f2-f3/README.md) and [historical full real run](runs/pa3-dev-numbered/README.md) |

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

Build the checker and create the output folder using the [README commands](README.md#checker-and-official-evaluation).
The offline Docker variant uses a read-only public dataset and a tmpfs for the
prediction file. Run under a host watchdog when collecting release evidence.

```powershell
$dataset = (Resolve-Path datasets/official-dev).Path
docker run --rm --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,noexec,size=8m --cap-drop ALL --security-opt no-new-privileges --cpus 1 --memory 256m --memory-swap 256m --pids-limit 32 -e MODEL_OFF=1 --mount "type=bind,source=$dataset,target=/data,readonly" --entrypoint sh leetkob-checker:pa3-local -ec 'node src/checker/cli.ts --data /data --predictions /tmp/predictions.jsonl && cat /tmp/predictions.jsonl' | Set-Content -Encoding utf8 output/pa3-predictions.jsonl
```

The checker image runs as a non-root user. Model credentials belong only to
the trusted backend. The public dataset mount is separate from the student
C++ sandbox.

| Run                                         |   Pairs | Wrongful | Recall | Unsure |
| ------------------------------------------- | ------: | -------: | -----: | -----: |
| Final official MODEL_OFF                    |     102 |        0 | 40.54% | 46.08% |
| Historical full MODEL_ON, checker `1c5549f` |     102 |        1 | 72.97% | 32.35% |
| Final MODEL_ON                              | PENDING |        — |      — |      — |

MODEL_OFF produced 40 pass, 15 violation and 47 semantic unsure. All 55
ban-list pairs were decided. The scorer exits 1 under its PA#4 thresholds.
Earlier Gemini Worker smoke produced two validated verdicts and one timeout.
Gemini retains the unresolved reservation. The Worker can now use an eligible
provider with independent capacity while enforcing the shared lab budget.
The production order is Gemini, then Groq, then NVIDIA under one 30-second
deadline. [Model configuration and eligibility](src/ai/README.md)

## Release handoff

The selected future host is an Azure VM. The
[Azure profile and staging preparation](docs/deployment/azure.md) list the
configuration and prerequisites. The public endpoint remains pending.

For the submission, attach the public HTTPS URL, five synthetic accounts,
deployed recording, and Sandbox CI URL for the pushed `pa3` tag. Check
that the ZIP contains the tagged repository and `.git` and excludes secrets,
local databases, dependencies and raw verification output. Name it
`23120200-23120222-23120252_<confirmed total>.zip` using the total in the
team-confirmed self-assessment. [Historical PA#2 evidence](PA2.md)
