# LeeTKOB PA5 self-assessment

**PA5_SUBMISSION_TOTAL = 100 / 100**

Team members in student ID order are Nguyễn Hưng Thịnh (23120200), Lê Thành
Công (23120222) and Nguyễn Phúc Hậu (23120252). This assessment cites the released
application at `286b59ce384e991f43d25dd1f815b9429561d730` and identifies earlier
measurements by their own revisions. The table records the team's claim
supported by its verification evidence.

| Rubric criterion                              | Maximum | Claimed | Verified result                                                                               |
| --------------------------------------------- | ------: | ------: | --------------------------------------------------------------------------------------------- |
| C1. A public deployment of pa5                |      10 |      10 | Verified exact-tag cutover, source comparison, five marking roles and documented rollback.    |
| C2. Publishing, appeals and real-time results |      20 |      20 | Six-step public walkthrough, live status, protected publication and audited appeal decisions. |
| C3. Logs, metrics and traces                  |      20 |      20 | Read-only dashboard, correlated end-to-end traces, spend and recorded SLO alert.              |
| C4. Load test: 80 submissions at once         |      20 |      20 | 80/80 AC within 252.695 s, zero duplicates or 5xx.                                            |
| C5. One incident post-mortem                  |      20 |      20 | Seven sections with dated evidence, mechanism, fix, retest and completed detection follow-up. |
| C6. AI-LOG.md                                 |      10 |      10 | PA5 decisions and corrections backed by checks, with measured USD 0 model spend.              |
| **Total**                                     | **100** | **100** |                                                                                               |

## C1. A public deployment of pa5 · 10/10

The tagged Azure cutover served matching API and UI versions over HTTPS. The release
audit compared all 820 deployed files with Git, verified the 23 served UI files,
checked the active Worker and exercised its pinned judge with an AC result.
Five dedicated marking accounts and the read-only Operations credential worked.
The cutover rehearsed migration and rollback against a verified backup. The
runbook separates environment settings and persistent storage from versioned
release directories. These verified deployment controls support the full C1
claim. The live API, Worker and UI match the same final tag. The examiner's two availability
observations take place during the marking window.
[Public API](https://lethanhcong.click/version) ·
[Deployment runbook](docs/deployment/azure.md) ·
[Release audit](docs/evidence/pa5/final-release-286b59c.json) ·
[Frontend verification and provenance](docs/verification/pa5-frontend-release.md)

## C2. Publishing, appeals and real-time results · 20/20

The reviewing TA creates both constraint types, resolves reviews and publishes
the persisted receipt and marks. Student status updates in place. The accepted
appeal removes its deduction from the effective mark while preserving the
published snapshot. Rejection shows its reason. The assigned TA decision
records the actor and time. The public rehearsal observed HTTP 404 for the
early and cross-account appeals and HTTP 409 for a changed reopen request,
consistent with FAQ-14. A fresh student session read the mark change from
5.0 to 7.0. The student status smoke observed queued to AC in 3.763 seconds.
[Student status source](frontend/src/pages/StudentSubmissionsPage.tsx) ·
[Appeal persistence](src/db/appeals.ts) · [FAQ](docs/FAQ.md) ·
[Walkthrough evidence](docs/evidence/pa5/quota-wait-walkthrough.json) ·
[Browser evidence](docs/evidence/pa5/student-browser.json) ·
[Team walkthrough video](https://youtu.be/QL2L4PFurwY)

## C3. Logs, metrics and traces · 20/20

The Operations observer can follow a submission ID through HTTP, queue and
judge phases, rules, model outcome and verdict storage. Service-labelled
structured events include timings. The dashboard shows request rate and
errors, queue depth and age, judge latency, model latency and outcome counts,
unsure share, and settled spend against the cap. The 95% within 60 seconds
SLO fired at 01:12:37.239 ICT during the measured burst, with 20 of 82 eligible
submissions in target. The matching audit and live dashboard preserve the
observation. Telemetry allowlists timing and outcome metadata. Published
marking access is read-only.
[Instrumentation](src/observability.ts) · [Operations](docs/verification/pa5-operations.md) ·
[Lab trace](docs/evidence/pa5/gpt-oss-20b-live-traces.json) ·
[Dashboard](docs/evidence/pa5/gpt-oss-20b-live-dashboard.png) ·
[SLO observation](docs/evidence/pa5/gpt-oss-20b-load-audit.json)

## C4. Load test: 80 submissions at once · 20/20

The Docker client sent 80 submissions from distinct synthetic accounts to
one lab in 23 ms. It observed 80 admissions and 80 AC in 252.695 seconds,
with zero failed submissions, duplicates or HTTP 5xx and p50/p95 of
134.730/242.938 seconds. The recorded run used `ec8623a`. The queue metric and
trace identify the single judge lane, disk wait and the minute token window
as the limiting stages. Durable retry scheduling and queue ordering let
ready judging work proceed while semantic requests waited. The result
separates the judge drain from model settlement, with 80 checker sets,
75 validated model passes, five unsure and USD 0 settled.
[Docker runner](load/Dockerfile) · [Load script](load/run.mjs) ·
[Exact command](PA5.md#load-test-and-incident-response) ·
[Results and corrective change](load/RESULT.md#gpt-oss-20b-release-candidate)

## C5. One incident post-mortem · 20/20

The incident report links the first public load, the restart and lock evidence,
the fix and the WAL retest. The log timestamps explain the delay of three
synthetic submissions without a mark change. A multi-process regression and
lock-specific events improve detection. The owning team and status are recorded
for each follow-up, and the retest completed all 80 judge jobs.
[Seven-section post-mortem](docs/postmortem/2026-12-17-pa5-sqlite-contention.md)

## C6. AI-LOG.md · 10/10

The PA5 AI log covers deployment, dashboard and alert work, load testing and
the incident report. It identifies changed and rejected work with test or log
evidence. For example, hosted typecheck caught an optional inferred fixture
entry and the follow-up used typed tuples. The production primary was Groq
GPT-OSS 20B and lab 38 settled USD 0 against its zero cap.
[AI decisions](AI-LOG.md) · [Runtime and ledger evidence](docs/evidence/pa5/gpt-oss-20b-load-audit.json)

The final tag Eval passed all four gates with 70/70 violation recall, 3/202
unsure, 202/202 predictions and zero wrongful deductions. The assessor's
independent marking-window checks and load rerun determine the awarded result.
[Exact-tag Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716098)

## What we did not manage

The team has completed the mandatory PA5 implementation and submission
evidence. The 60-second operational SLO fired during the historical load run,
as recorded in the results. The assignment's separate 15-minute load target
was met. [Load report](load/RESULT.md)
