# LeeTKOB PA5

[Open the application](https://lethanhcong.click/) · [API version](https://lethanhcong.click/version) · [UI version](https://lethanhcong.click/ui/version.json) · [Release source](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa5)

## Public release

The final `pa5` release is `286b59ce384e991f43d25dd1f815b9429561d730`.
Azure serves the API and UI over HTTPS. A Node.js API and a separate Worker use
SQLite in WAL mode. The Worker compiles and runs C++ in a digest-pinned Linux
judge, then routes constraints through hard rules and the guarded model checker.
The live API, Worker and UI match `pa5`. The release audit matched all **820**
tracked files and **23** public UI files. Five marking accounts and read-only
Operations access passed. The production judge smoke returned AC and left zero
containers. [Release verification](docs/verification/pa5-release-readiness.md)

Deploy from the checksummed [Azure release bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716079).
The runbook covers service configuration under `/etc/leetkob`, persistent
SQLite under `/var/lib/leetkob`, and separate local, staging and production
settings. The cutover verified the backup and rehearsed both releases against
a database copy. Rollback restores the previous release and UI while preserving
accepted writes on the compatible database. [Deployment and rollback](docs/deployment/azure.md)

## Publishing, appeals and real-time results

The TA creates a lab with a hard rule and a semantic constraint. Student pages
follow a queued job through its final judge result without reloading. A
student browser smoke observed queued to AC in **3.763 s**. The review gate
precedes Publish. Publication fixes a receipt and makes each mark, deduction
and recorded reason visible to its owner. The public walkthrough exercised
both a compliant and a violating submission, early appeal refusal and
cross-account refusal.

A student can appeal one confirmed deduction within seven days. An assigned TA
records a decision, reason, actor and time. The walkthrough rejected one appeal
and accepted a separate appeal, changing the effective mark from **5.0 to 7.0**.
Both outcomes persisted across a fresh login. FAQ-14 makes an appeal decision
final. See FAQ-02, FAQ-03, FAQ-08 and FAQ-11–14 for visibility and appeal policy.
[FAQ](docs/FAQ.md) · [Browser result](docs/evidence/pa5/student-browser.json) ·
[Walkthrough evidence](docs/evidence/pa5/quota-wait-walkthrough.json) ·
[Team walkthrough video (8:26)](https://youtu.be/QL2L4PFurwY) ·
[Six-step walkthrough](docs/verification/pa5-walkthrough.md)

## Logs, metrics and traces

The [Operations dashboard](https://lethanhcong.click/ui/#/operations) uses the read-only
credential supplied in the submission. A common opaque submission ID connects
the HTTP request, queue, compile and run, hard rules, model receipt and stored
verdict. The dashboard shows request rates and errors, queue depth and age,
judge and model timings, timeout and error counts, unsure share and spend
against cap.

The SLO is **95% of submissions receive a judge result within 60 seconds**.
The monitor samples the rolling 15-minute window every 30 seconds and records state changes. During the 19 December burst it fired at **01:12:37.239 ICT**, with
20 of 82 eligible submissions in target, including the two pilot submissions.
The trace and accounting evidence includes a model call that resumed after a
durable quota wait.
[Operations and access](docs/verification/pa5-operations.md) ·
[Traces](docs/evidence/pa5/gpt-oss-20b-live-traces.json) ·
[Dashboard](docs/evidence/pa5/gpt-oss-20b-live-dashboard.png)

## Load test and incident response

The public lab 38 burst used 80 distinct students and sent one submission each
in **23 ms**. All reached AC within **252.695 s**, with p50 **134.730 s**,
p95 **242.938 s**, zero duplicate admissions and zero HTTP 5xx. All 80 checker
sets persisted. Across 76 submissions that reached the model, 80 requests
produced 75 validated passes and five rate-limit responses. Five checker
results stayed unsure under the lab budget or quota wait limit. Reported usage
was 48,225 tokens and the ledger settled USD 0 with no pending reservations.
These measurements belong to `ec8623af28dc01124206747f678b0cd718d638ee`.
[Load report, measurements and screenshot](load/RESULT.md#gpt-oss-20b-release-candidate)

Run the client from the repository root with a fresh lab and the private
marking configuration. Docker runs the client with network access and no host
mounts. The separate judge uses network isolation and bounded resources.

```sh
docker build -t leetkob-load:pa5 load
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 64 --env-file /private/load.env leetkob-load:pa5
```

The incident report traces the initial SQLite contention through detection,
impact, recovery and a successful retest. The regression covers contention across
processes. WAL, bounded storage retries and durable quota settlement protect
admitted work through transient failures.
[Incident post-mortem](docs/postmortem/2026-12-17-pa5-sqlite-contention.md)

## Verified CI and semantic evaluation

| Tag workflow                                                                                   | Result                                                                                                                 |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [Quality](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716103)              | Lint, format, typecheck, backend and frontend regression and production build passed.                                  |
| [Sandbox](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716060)              | 104 tests passed, including M1–M9. Cleanup found zero sandbox containers.                                              |
| [Azure release bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716079) | The archive checksum and all 820 files matched the tag.                                                                |
| [Full Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716098)            | All four sets passed with 202/202 predictions, 70/70 recall (100%), 3/202 unsure (1.49%) and zero wrongful deductions. |

Official dataset integrity verified 128 files. GPT-OSS 20B reported **71,642
tokens across 49 HTTP 200 requests**, USD 0 and zero retries. The evaluator
completed in **11:36.044**. The shared quota queue
supported two concurrent requests with token reservations and receipt-based
settlement. The checker validates original-line citations and keeps cleanup,
allocation and capacity-growth obligations independent. Final deductions and
Publish remain under TA authority. [Exact-tag metrics and checksums](docs/evidence/pa5/final-release-286b59c.json) ·
[Historical comparison](docs/verification/pa5-semantic-remediation.md)

## Additional achievements

The assigned TA can open immutable source and select evidence across multiple
lines. Students can view their own published evidence. Per-lab progress keeps
judge, quota and review states visible. Operator-controlled Groq key updates
preserve quota history and the USD 0 cap. Companion HTTP and frontend tests
cover role boundaries and the full publish and appeal flow.
[Frontend and API verification](docs/verification/pa5-frontend-release.md) ·
[Offline walkthrough](scripts/demo/README.md)

The [self-assessment](SELF_ASSESSMENT_REPORT.md) maps the verified release,
production measurements and engineering evidence to all six PA5 criteria.
