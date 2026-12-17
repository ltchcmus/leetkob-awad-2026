# Load test evidence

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
full 80-account real-model retest remains pending. The infrastructure run above
is preserved as its own baseline.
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
