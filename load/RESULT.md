# Load test evidence

## GPT-OSS 20B release candidate

Lab 38 ran on production `ec8623af28dc01124206747f678b0cd718d638ee` on
19 December 2026 at 01:11 ICT. All 80 synthetic accounts submitted within
23 ms, all 80 were accepted, and all 80 returned AC. The client observed no
duplicate admission or HTTP 5xx. The p50 and p95 receipt-to-judge times were
134.730 s and 242.938 s. The last result arrived 252.695 s after dispatch.
The runner checked the live SHA before and after the test. The metrics screenshot
is from the active burst, with 74 pending jobs and active model calls.
The benchmark remains tied to that workload revision. The final release audit
records the tagged application and its exact-tag evaluation separately.
[Final release verification](../docs/verification/pa5-release-readiness.md)
[Runner output](../docs/evidence/pa5/gpt-oss-20b-runner.json) · [Live dashboard](../docs/evidence/pa5/gpt-oss-20b-live-dashboard.png)

The burst missed the 60-second operational SLO even though it met the
15-minute load criterion. The service-wide alert fired at 01:12:37.239 ICT
with 20 of 82 eligible submissions within 60 seconds. It includes the two
pilot submissions. The model limiter first deferred work on the minute token
window. The durable retry policy released the worker lane for ready judge work
and resumed semantic work using the stored judge result.
[Queue-order fix](https://github.com/ltchcmus/leetkob-awad-2026/pull/48) · [Immediate and resumed traces](../docs/evidence/pa5/gpt-oss-20b-live-traces.json)

All 80 checker sets were persisted in 566.819 s (semantic p50 320.669 s,
p95 564.207 s). GPT-OSS 20B was requested 80 times. Groq returned 75 HTTP 200
responses with validated `pass` verdicts and five HTTP 429 responses. Four
`unsure` verdicts reached the lab's 80-call budget and one exhausted its bounded
quota wait. The worker logged 320 waits and resumes across 58 submissions. Of
those, 53 reached a validated model pass. The 160 TA reviews remained pending.

Groq reported 48,225 tokens, with 41,100 input (19,456 cached), 4,275 output and
2,850 reasoning tokens. For admission accounting the ledger charged 61,390
tokens, including conservative reservations for the five rate-limited calls
without reported usage. The verified Free profile settled USD 0 with no unknown
cost rows and no unresolved reservations. No sandbox containers remained. The
first local quota wait saw 8 requests and 5,474 tokens in the rolling minute.
The minute token limit accounted for 273 of the 320 deferrals.

The judge ran in a single worker lane. Across 114 host samples, CPU peaked at
55.56%, I/O wait at 49.29%, minimum available memory was 2,976.2 MiB, and swap
was unused. Neither application service restarted. The single judge lane and
disk wait constrained judge throughput. The minute token window constrained
semantic throughput. The load client was observed on bridge networking with
no mounts and no privilege. The separate judge kept its pinned image and
isolation policy.
[Final ledger, host and SLO measurements](../docs/evidence/pa5/gpt-oss-20b-load-audit.json)

## Earlier runs

The 17 December 2026 production retest passed at 02:18 ICT on
`e48ba53d517f1fc5baf877be9f001ef1b5acc09d`. The target was
[lethanhcong.click](https://lethanhcong.click/ui/) and the workload was one C++
submission each from 80 distinct synthetic accounts in lab 18. It ran in a
read-only unprivileged Docker client with network access, no host mounts and no
Docker socket. The judge ran with its existing pinned image and isolation policy.
[Full runner output](../docs/evidence/pa5/wal-load-runner-output.json) · [Live dashboard](../docs/evidence/pa5/wal-load-dashboard.png)

| Measurement                              | Initial lab 15, 02:01 ICT | WAL retest lab 18, 02:18 ICT |
| ---------------------------------------- | ------------------------: | ---------------------------: |
| Dispatch window                          |                     24 ms |                        23 ms |
| Accepted                                 |                     80/80 |                        80/80 |
| Final judge results before deadline      |                     77/80 |                     80/80 AC |
| Unfinished within test                   |                         3 |                            0 |
| Duplicate or lost admissions             |                         0 |                            0 |
| HTTP 5xx                                 |                7 HTTP 500 |                            0 |
| Client-observed p50                      |                 249.030 s |                     89.916 s |
| Client-observed p95                      |                 332.322 s |                    162.167 s |
| Queue drain                              |      Incomplete in 15 min |                    169.251 s |
| Worker restarts                          |               26 observed |                            0 |
| Submissions with real inference recorded |                         5 |                            0 |
| Recorded calls / mean latency            |                5 / 904 ms |              0 / unavailable |
| Model errors / timeouts                  |                     1 / 0 |                        0 / 0 |

The initial percentiles describe its 77 observed results. The initial client ran
against `22186b5cd2752ee122c04f391b3e6553db99e6e7`. The three quarantined attempts
were reconciled after the test ended and all 80 completed.
[Initial output](../docs/evidence/pa5/initial-load.json) · [Initial dashboard](../docs/evidence/pa5/initial-load-dashboard.png) · [Recovery](../docs/evidence/pa5/initial-load-recovery.json)

SQLite write contention surfaced first. The Worker startup probe reproduced
`SQLITE_BUSY` under the service identity and systemd restarted it repeatedly.
Memory remained above 3,059 MiB available and swap was unused in the first run.
The retest kept worker concurrency at one. It drained steadily with zero restart
and a peak virtual CPU utilization of 55.56%, peak I/O wait of 49.36%, and at
least 3,057 MiB of available memory. The main throughput limit after recovery
was the single sequential judge lane, with significant disk wait during polling.
[Reliability fix](https://github.com/ltchcmus/leetkob-awad-2026/pull/40) · [Incident](../docs/postmortem/2026-12-17-pa5-sqlite-contention.md) · [Retest samples](../docs/evidence/pa5/wal-load.json)

The initial ledger settled USD 0 and retained one unknown Groq reservation.
The retest dispatched zero recorded inference calls and added no model spend.
Its per-lab cap was USD 0 for all providers. The ledger still counted the unresolved
Groq reservation against the provider concurrency cap. All 80 semantic results
were `unsure` under the guards, with 79 tagged `quota` and one `rejected`.
The 80 C++ judge results were independent of those semantic decisions. TAs must
resolve required reviews before Publish. No provider invoice or request-level
usage was available for the unresolved reservation.
[Retest ledger](../docs/evidence/pa5/wal-load-ledger.json) · [Real-model public walkthrough trace](../docs/evidence/pa5/public-model-trace.json)

The follow-up audit also measured server-side checker completion. Lab 18
persisted all 80 checker sets at p50 87.844 s and p95 158.316 s. Those sets
contain guardrail decisions for all 80 semantic constraints. A separate public
walkthrough on the earlier candidate recorded two successful Groq calls, one
semantic pass and one violation, and USD 0 settled against the zero cap. The
following sections record the independent real-model load tests.
[Semantic timing and model evidence](../docs/verification/pa5-real-model-load.md)

Build the container from `load/` and run it with a private env file and no mounts.
Use a lab created through the TA workflow, a known safe compilable C++ fixture and
80 distinct synthetic students enrolled in that lab. Choose source and tests that
exercise the workload and record the mix in the run evidence. Set:

| Variable                           | Value                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `BASE_URL`, `LOAD_APPROVED_ORIGIN` | Approved bare HTTPS origin. The explicit approval value has no trailing slash. |
| `LOAD_LAB_ID`                      | Fresh dedicated lab open for the whole dispatch window.                        |
| `LOAD_STUDENTS_JSON`               | Array of distinct synthetic student IDs and their Bearer credentials.          |
| `LOAD_TA_TOKEN`                    | Assigned TA Bearer credential for checking the lab submission roster.          |
| `OPS_READ_TOKEN`                   | Dedicated observer credential.                                                 |
| `LOAD_CPP_SOURCE`                  | Single-line C++ fixture matched to the lab.                                    |
| `LOAD_PILOT_COUNT`                 | Optional integer from 2 to 5 for a labeled staging pilot. Omit for marking.    |

The runner's judge latency includes polling delay. Keep the JSON output,
timestamp, version, live dashboard capture and quota deltas when repeating the
run. Run only against the approved public origin and a fresh synthetic lab.

## Real-model burst on the deployed baseline

After a provider-verified reconciliation, a fresh three-account pilot returned
three real Groq responses and three source-validated semantic passes at USD 0.
The subsequent production burst admitted and judged 80/80, with zero HTTP 5xx
or duplicates. Its queue drained in 172.476 seconds. Client p50/p95 were
93.095/165.115 s and server semantic persistence p50/p95 were 92.047/161.965 s.
Three of the 80 constraints received a successful model verdict. The fourth
accounted dispatch had no provider result in the app, held the Groq slot, and
was followed by 76 `unsure/quota` verdicts. The load lab had 160 unresolved
human review items across the hard-rule and semantic checks. The measured
settled amount was USD 0, plus one unresolved charge record. Peak CPU usage
was 62.5%, peak I/O wait 47.46%, minimum available RAM 3,042.3 MiB and swap use
zero. The missing model settlement was the first observed semantic bottleneck.
[Runner output](../docs/evidence/pa5/model-load-runner-output.json) · [Semantic results](../docs/evidence/pa5/model-retest-semantics.json) · [Traces](../docs/evidence/pa5/model-retest-traces.json) · [Dashboard](../docs/evidence/pa5/model-load-dashboard.png)

## Retest after the settlement and lease fix

Lab 24 passed three of three real Groq requests and settled all three at USD 0.
The subsequent lab 25 used 80 distinct accounts and the same live pipeline on
`0e4b7cc380ae00d5a104319a7ee901a4081bf0fc`. It admitted all submissions in 34 ms
and returned 80 AC in 181.361 seconds, with no lost or duplicate admission or
HTTP 5xx. Client-observed judge times were p50 100.219 s and p95 173.386 s.
Persisted checker times were p50 97.661 s and p95 169.828 s.

Eight Groq calls returned HTTP 200 and all eight persisted verified usage.
They consumed 5,080 input, 664 output and 453 reasoning tokens at USD 0.
The app reported no provider timeout or HTTP 429 for those calls. There were
eight semantic passes, 71 quota-guard unsure results and one connection-guard
unsure. The first guard denial occurred with 5,437 tokens in the rolling window.
Adding the 3,260-token reservation would have exceeded the 8,000 TPM limit.
One separate reservation lacked the mandatory dispatch marker, and its attempted
call was never sent. The audit settled zero tokens for that attempt and left
its request charge recorded. No Groq reservations were unresolved after that
reconciliation.

Host peak CPU was 55.56%, peak I/O wait 50.20% and minimum available memory
3,042.3 MiB. Swap was unused. The Node worker used at most 2.38% of one core
and 123.375 MiB resident memory during the observed sampling intervals. It
held a lab lease in 92.11% of samples. Containerized compiler and judge CPU
contribute to host CPU and are outside the Node worker process measurement.

[Runner output](../docs/evidence/pa5/fixed-load-runner-output.json) · [Live dashboard](../docs/evidence/pa5/fixed-load-dashboard.png) · [Model accounting](../docs/evidence/pa5/fixed-load-semantics.json) · [Host samples](../docs/evidence/pa5/fixed-load-summary.json) · [Quota window](../docs/evidence/pa5/fixed-load-first-quota.json) · [Undispatched audit](../docs/evidence/pa5/fixed-load-reconciliation.json)

## Retest after pre-dispatch accounting fix

On production SHA `97848368d0ea079f64ab0eb78efb662ade401317`, lab 26
completed three of three real Groq calls. Lab 27 admitted 80 distinct
accounts in 37 ms and judged all 80 AC in 276.592 s including recovery.
No admission was lost or duplicated, and the load client observed no HTTP 5xx.
Client p50/p95 were 113.573/199.038 s. Server semantic completion p50/p95
were 113.275/196.798 s.

There were 26 real Groq HTTP 200 responses and 26 persisted model passes.
Groq reported 16,510 input, 2,132 output and 1,536 reasoning tokens.
Model p50/p95 were 777/1,591 ms, with no provider errors, timeouts or 429s.
All 26 calls have both provider IDs, verified usage and USD 0 settled.
The final ledger check found no outstanding reservations across labs.
The live sampler had recorded an in-flight reservation before settlement.

The remaining 54 semantic verdicts were `unsure/quota`. The first denial
occurred with seven rolling requests and 5,409 charged tokens. Another
3,260-token reservation would exceed the 8,000 TPM limit. The ledger
recorded 53 pre-dispatch quota decisions; the verdict tally includes one
additional quota outcome with no persisted model dispatch row.
All 80 checker sets persisted. The 160 human reviews remained open.

Host CPU peaked at 55.56%, I/O wait at 50.00%, available memory bottomed at
3,035.7 MiB and swap stayed unused. Worker RSS peaked at 120.98 MiB and a
lease was held in 82.46% of samples. Process CPU was unavailable across
the observed worker restarts. Two bounded model storage retries recovered.
An unrelated sandbox startup incident restarted the worker twice. The
operator verified an empty container set by attempt UUID and reconciled
one quarantine before the last submission completed. The separate
startup-lock regression reproduces the false quarantine and verifies a
single launch after the local write succeeds.

[Runner output](../docs/evidence/pa5/reservation-retest-runner.json) · [Live dashboard](../docs/evidence/pa5/reservation-retest-dashboard.png) · [Host samples](../docs/evidence/pa5/reservation-retest-host.json) · [Semantics](../docs/evidence/pa5/reservation-retest-semantics.json) · [Final ledger](../docs/evidence/pa5/reservation-retest-final-ledger.json) · [Storage retry traces](../docs/evidence/pa5/reservation-retest-traces.json)

## Why the lab 29 checker returned quota unsure

Lab 29 on `86621bfc3f0bdf0cf46a13d96f0804be429376e6` admitted 80 in
36 ms, judged 80 AC in 209.316 s and stored 80 checker sets. There were
25 successful semantic verdicts and 55 quota-guard unsure verdicts. The
ledger recorded 19,397 tokens and USD 0, with no stale reservations or
worker restarts. One successful response lacked the final log and exact
HTTP status, but an independent receipt and settlement established the
verified result, both provider IDs and 780 tokens.

The retrospective audit joined the guardrail verdicts to the attempt
dispatch log and reconstructed the rolling windows from charged
reservations at each refusal. For 54 timestamped refusals, every minute
window had seven calls and 5,407–5,454 tokens. Adding the existing
3,260-token bound crossed 8,000 TPM in all 54 cases. The recorded windows
did not cross the minute request, daily request or daily token limits. At
the fifty-fifth verdict the guard reason is `quota` but the dispatch
record is missing, so the exact quota dimension is unavailable. There
were no recorded provider 429s. The old worker converted the local quota
refusal directly to a terminal result. It had no semantic wake-up
schedule.

The follow-up changes the existing leased queue to release the worker
slot until the ledger's next admission time, with bounded jitter, at
most 18 deferrals, and a wake-up deadline of 14 minutes from submission.
The judge result is stored first. Daily limits, per-lab budgets and
invalid model outputs remain terminal. Explicit provider 429s store a
shared recovery timestamp and keep their conservative token charge.
Ambiguous earlier dispatches are never repeated by a restarted job.

## With durable semantic deferral

The 17 December burst on [the public service](https://lethanhcong.click/ui/)
ran at 13:57 ICT on `747541be3b95c56ec72969c1e476488a1de17316`.

| Measurement            | Infrastructure, lab 18 | Real-model baseline, lab 29 | Durable waiting, lab 32 |
| ---------------------- | ---------------------: | --------------------------: | ----------------------: |
| Accounts and final AC  |                80 / 80 |                     80 / 80 |                 80 / 80 |
| Dispatch window        |                  23 ms |                       36 ms |                   23 ms |
| Client judge p50 / p95 |     89.916 / 162.167 s |         107.717 / 200.435 s |     117.097 / 196.686 s |
| Semantic p50 / p95     |     87.844 / 158.316 s |         106.673 / 198.728 s |     181.265 / 205.226 s |
| Client judge drain     |              169.251 s |                   209.316 s |               204.001 s |
| Real-model results     |                 0 / 80 |                     25 / 80 |                 10 / 80 |

Lab 32 started with 90 charged requests in the Groq rolling day and used
all 10 remaining slots. Groq returned ten HTTP 200 responses and both
request and response IDs for all ten, with latency p50/p95 of
811/1,331 ms. Usage was 7,180 input, 830 output and 553 reasoning tokens
at USD 0. All ten reservations settled and there were no provider 429s,
timeouts, lost or duplicate admissions, HTTP 5xx, Worker restarts, or
leftover labeled sandbox containers. All 80 checker sets persisted.
The 70 unsure verdicts were explicitly `daily_requests`.

Thirty semantic checks deferred on the minute token limit and resumed
once. Their actual waits were p50 139.354 s, p95 197.594 s and 4,484.479 s
cumulative across the 30 submissions. The first bottleneck was Groq TPM.
The daily request cap became the terminal bottleneck. Ready resumes were
ordered behind newly admitted judge jobs, which used the remaining daily
slots. The follow-up alternates the preferred queue whenever both kinds
of work are ready. A regression reproduced the old ordering and verified
that a due resume can run ahead of an older judge job, with a turn for
the judge immediately after. A new production burst with enough free
daily quota is needed to measure its real-model completion rate.

The load container had no mounts, ran without privileged mode and used
bridge networking for the public HTTPS target. Host peak CPU was 55.56%
and peak I/O wait was 48.85%. Available RAM stayed above 3,026 MiB and
swap was unused. Worker peak CPU was 6.15% of one core, RSS was
111.36 MiB, and the worker held a lease in 88.37% of samples. SQLite was
in WAL mode with 2,908 allocated 4 KiB pages and 4,412,552 WAL bytes at
the post-run audit. Twenty of 80 judge results met the separate 60-second SLO.

[Runner output](../docs/evidence/pa5/quota-wait-load-runner.json) · [Live dashboard](../docs/evidence/pa5/quota-wait-dashboard.png) · [Host samples](../docs/evidence/pa5/quota-wait-load-host.json) · [Ledger](../docs/evidence/pa5/quota-wait-load-ledger.json) · [Deferred attempt trace](../docs/evidence/pa5/quota-wait-live-trace.json) · [Durable scheduling](https://github.com/ltchcmus/leetkob-awad-2026/pull/45) · [Queue fairness fix](https://github.com/ltchcmus/leetkob-awad-2026/commit/439b31b0d0309a22be91b829b6875b0e99007bb7)

## Controlled-clock acceptance

With 80 waiting submissions and a fresh daily allowance, the original
18-deferral counter expired early. One reproducible simulation finished
36 model reviews and produced 44 `quota_wait_exhausted` outcomes while
there was still time and daily capacity. This counter mixed quota
checks without an HTTP call with retry decisions after provider responses.

The final scheduler keeps the 14-minute waiting deadline and limits
quota checks to one per five seconds per submission, plus jitter.
Confirmed provider 429 responses have a separate durable allowance
of three per logical review; they retain their charged usage bounds.
The controlled-clock regression ran all 80 simulated reviews to
completion with one sandbox action and one transport per submission
and zero unsettled reservations. A measured pilot of that simulation
used 792.497 s of synthetic time. The production timings above come from
the public load runner. Another production burst needs renewed daily
quota. [Controlled-clock regression](../test/model-wait-load.test.ts)

For a marked run set "LOAD_EXPECTED_SHA" to the full release SHA. The runner checks it before submission and records the deployment SHA again after polling.

## Release comparison

The final semantic fix handles memory cleanup and capacity growth. This lab
checks a named helper function. The release kept the worker queue, sandbox
policy, provider profile and load runner. The persisted ledger records 76 distinct submissions reaching the model. The client snapshot was taken at judge drain while the checker queue was active. The final ledger supplies the settled counts and cost. The measured burst remains tied to
the runtime that served the 80 accounts.
[Exact-tag release verification](../docs/verification/pa5-release-readiness.md)
