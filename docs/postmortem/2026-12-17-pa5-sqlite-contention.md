# SQLite contention delayed the PA5 judge queue

## Summary

The first public PA5 load admitted 80 synthetic submissions to lab 15. The
worker repeatedly restarted under SQLite contention while the load client
polled those submissions. It used the same SQLite database as the API.

## Impact

All 80 submissions were assigned a persistent UUID. Within 15 minutes, 77 had
reached a result and three were still queued with quarantined attempts. The
client counted seven HTTP 5xx across admission and polling. The class was
dedicated to synthetic load, with no publication or mark changes. After the
run finished, the operator reconciled the three attempt UUIDs and all 80 jobs
completed. [First run output](../evidence/pa5/initial-load.json)

## Timeline

All times are 17 December 2026, UTC+07:00.

| Time              | Event                                                                                                                                                                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01:55–01:59       | An earlier lab 13 attempt was quarantined after a Docker error. The 60-second SLO fired at 01:57:05 with one of two submissions in target. Both jobs reached a result after reconciliation. [Alert and timings](../evidence/pa5/public-slo.json)                                                                                  |
| 02:01:23          | The first 80-account load created lab 15 and started dispatch. [Runner output](../evidence/pa5/initial-load.json)                                                                                                                                                                                                                 |
| 02:01:40          | The live Operations dashboard showed 80 pending and the candidate SHA. [Dashboard](../evidence/pa5/initial-load-dashboard.png)                                                                                                                                                                                                    |
| During load       | A separate bounded probe under the Worker identity hit SQLite error 5 at repository startup five times in 12 attempts. The startup and claim lock were reproduced in the regression test. [Diagnostic record](../evidence/pa5/sqlite-lock-probe.json) · [Regression](https://github.com/ltchcmus/leetkob-awad-2026/pull/40/files) |
| 02:12:36          | The reliability change merged into main. [PR #40](https://github.com/ltchcmus/leetkob-awad-2026/pull/40)                                                                                                                                                                                                                          |
| 02:16:16          | The run's last sample still showed three outstanding. [Runner output](../evidence/pa5/initial-load.json)                                                                                                                                                                                                                          |
| 02:16:56          | API and UI switched to the corrected candidate with SQLite WAL. [Cutover record](../evidence/pa5/wal-cutover.json)                                                                                                                                                                                                                |
| 02:18:41–02:21:31 | Retest accepted and judged 80/80, without duplicates, HTTP 5xx or Worker restarts. [Runner output](../evidence/pa5/wal-load-runner-output.json) · [Dashboard](../evidence/pa5/wal-load-dashboard.png)                                                                                                                             |

## Detection

The load report and Operations dashboard exposed growing queue age. Systemd
recorded 26 restarts by the first stable drain observation. The startup error
event was generic. The service-identity probe identified the SQLite lock and
the database reported `journal_mode=delete`. Sampled CPU utilization peaked
at 29.98%, while IO wait peaked at 53.06%. Available memory stayed above
3,059 MiB and swap was unused. Those samples and the reproducible lock point
to SQLite contention before CPU or RAM exhaustion.

## Root cause

The repository's synchronous open hit a transient lock while it checked the
schema. The worker process treated the SQLite lock as fatal and systemd waited
five seconds before starting it again. Queue claiming also needed a write lock.
Concurrent API transactions in rollback-journal mode made contention visible
while the load client continuously read submission status. The earlier Docker
failure had a separate cleanup restriction. The operator reconciled the load's
three quarantines using the attempt UUIDs after the first run. [Recovery record](../evidence/pa5/initial-load-recovery.json)

## Fix

The worker now retries a SQLite busy/locked startup error for at most five
seconds and repolls when the claim transaction cannot acquire the write lock.
It logs distinct startup and queue-claim contention. SQLite WAL is enabled
as a backed-up deployment change on the single host. WAL allows readers and
the writer to overlap. SQLite continues to serialize writers and the worker
continues to enforce lease fencing and sandbox quarantine. The separate-process
regression failed before the fix, then preserved exactly one persisted attempt
and verdict set after both induced locks. The deployed retest cleared all 80
jobs in 169.251 seconds. The 95%-within-60-seconds SLO alert can still fire
under a burst of this size, so the retest verifies queue recovery and the
15-minute load threshold while keeping the stricter SLO visible.

[Fix commit](https://github.com/ltchcmus/leetkob-awad-2026/commit/5a78a049f612f8b16bd027fd232dd732b40e1ec1) · [PR #40](https://github.com/ltchcmus/leetkob-awad-2026/pull/40)

## Follow-up

| Owner | Action                                                                       | Status and evidence                                                                                                                                                  |
| ----- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Công  | Add lock-specific Worker events and a two-process regression.                | Complete. [Fix and detection](https://github.com/ltchcmus/leetkob-awad-2026/commit/5a78a049f612f8b16bd027fd232dd732b40e1ec1)                                         |
| Công  | Verify backups before journal-mode changes and check WAL after restart.      | Complete. [Azure runbook](../deployment/azure.md) · [Cutover record](../evidence/pa5/wal-cutover.json)                                                               |
| Team  | Monitor judge SLO transitions, queue age and Worker restarts during marking. | Operational procedure exercised on the earlier load. [Operations](../verification/pa5-operations.md) · [Observed alert](../evidence/pa5/gpt-oss-20b-load-audit.json) |

The follow-up reproduced contention after a model response and added a
regression for one POST and correctly persisted usage. This local result
does not establish the cause of the specific earlier call with missing usage.
[Model follow-up and diagnostic evidence](../verification/pa5-real-model-load.md)

The follow-up load on 17 December at 12:53 ICT recorded two recovered
model storage writes, all 26 real calls settled, and no stale reservations.
A separate failure at 12:53:41 ICT quarantined a worker attempt before any
compile, run, or model event. A second attempt correctly refused to assume
cleanup. The operator confirmed zero containers for the quarantined UUID
and released it through the audited cleanup command. The first attempt's
journal entry provides a generic error, so the exact production write
remains unconfirmed. A separate connection holding an SQLite write lock
immediately after claim reproduced the first attempt's quarantine in a
regression test. After the fix the test completed with one attempt and one
launch. The worker now emits separate sandbox and model storage retry
events. Genuine cleanup uncertainty still requires reconciliation.
[Retest](../../load/RESULT.md) · [Storage traces](../evidence/pa5/reservation-retest-traces.json) · [Startup fix and regression](https://github.com/ltchcmus/leetkob-awad-2026/commit/a2d1225)

The release keeps the verified queue and recovery logic. The final cleanup and
capacity guard was evaluated separately from this SQLite incident and leaves
the original production baseline intact.
[Release comparison](../../load/RESULT.md#release-comparison)
