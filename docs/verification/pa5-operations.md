# PA5 read-only operations

Give the observer a dedicated credential of at least 32 characters through
`OPS_READ_TOKEN` in the API service environment. The Operations page at
`/ui/#/operations` accepts the credential for that browser view. The API supports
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

The SLO counts submissions old enough to reach the 60-second deadline. A missing
or late judge result fails that sample. The monitor creates durable state transitions
for an observed ratio below 95% and for recovery. A staging rehearsal must correlate
the actual transition with trace timestamps before claiming live alert acceptance.
