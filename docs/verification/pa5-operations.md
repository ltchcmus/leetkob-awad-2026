# PA5 read-only operations

The final `pa5` release verified observer access over HTTPS. Operations is
available at `/#/operations` and correlates the workload's historical evidence
by submission UUID. [Final release verification](pa5-release-readiness.md)

Give the observer a dedicated credential of at least 32 characters through
`OPS_READ_TOKEN` in the API service environment. The Operations page at
`/#/operations` accepts the credential for that browser view. The API supports
`GET /v1/ops/metrics` and `GET /v1/ops/traces/{submissionId}`. Use an Authorization
Bearer header. Ordinary account credentials do not grant operations access.

The trace key is the server-generated submission UUID shared by admission, queued
work and persisted attempts. `attemptId` connects each worker stage and model
dispatch to its queue claim. Older jobs can have missing spans. Trace output
includes only timings, opaque identifiers, configured provider/model and allowlisted
usage fields. Raw source, model payloads, provider IDs and student identifiers are
excluded. Operational HTTP and worker events are retained for seven days. Model
and quota records follow their existing durable lifecycle.

HTTP counts and verdicts cover the most recent 15 minutes. HTTP errors are all
responses at or above 400. The queue reports outstanding work and the age of the
oldest submission. Judge timings report receipt-to-stored-verdict duration. Model
metrics distinguish actual dispatches, error outcomes and unavailable outcomes.
With a lab filter, model totals cover that lab's lifetime so the load runner can
compare before/after readings. Per-lab spend uses settled usage costs in microUSD.
Unsettled or unknown accounting is counted separately from the known total.

An accepted judge result can precede the semantic verdict. When a rolling
quota window or explicit 429 allows recovery, the worker returns the job to
the durable queue. `model.quota.wait` records the scheduled delay.
`model.quota.resume` records the elapsed wait. The next attempt reuses the
stored judge outcome. Publish stays gated until the checker finishes and
required human review is complete. The provider HTTP receipt is stored
alongside quota settlement. The later validation audit can add its final
outcome without erasing receipt metadata.

When both fresh judge work and resumed checker work are ready, each
worker lane alternates the preferred kind. A deferred work item has a
five-second minimum gap between checks and a 14-minute wait deadline
from admission. The ledger also limits a logical review to three
confirmed HTTP 429 responses across leases and preserves the charged
request and token estimates. Daily limits and spending caps still
apply to every attempt.

The SLO counts submissions old enough to reach the 60-second deadline. A missing
or late judge result fails that sample. The monitor creates durable state transitions
for an observed ratio below 95% and for recovery.

## Observed launch and SLO

The tagged release verified the dedicated read-only role over HTTPS. Lab 38
recorded 80 persisted checker sets and USD 0 settled, on its own measurement
SHA. The Operations dashboard and linked metric audit show the 19 December
01:12:37.239 ICT firing event with 20 of 82 eligible jobs in target, including
the two pilot responses. The paired public traces show one immediate model
call and one that resumed from the quota queue, both joined by submission
ID. [Live dashboard](../evidence/pa5/gpt-oss-20b-live-dashboard.png) ·
[Quota and SLO audit](../evidence/pa5/gpt-oss-20b-load-audit.json) ·
[Trace records](../evidence/pa5/gpt-oss-20b-live-traces.json)
