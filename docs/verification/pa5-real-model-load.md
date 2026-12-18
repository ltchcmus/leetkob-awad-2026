# PA5 real-model load follow-up

The GPT-OSS 20B production pilot verified two AC results, two correct Euclid
violation verdicts and two matching source citations. See the release load report
for the accompanying 80-account run. [Pilot](../evidence/pa5/gpt-oss-20b-cutover-and-pilot.json) · [Load report](../../load/RESULT.md)

## Production diagnosis

The API and UI ran `b5f2b8f75e47abe3243a1aa5cbf3c99adf08d285` when the production
Node client authenticated successfully to Groq's model catalog. The listed
model matched the approved `openai/gpt-oss-120b` profile. The VPS provisioned an
explicit free-only model with a USD 0 per-lab cap. Completed free-tier calls
are settled at USD 0, including any reported reasoning tokens in token usage.
The catalog check performed no inference. [Deployment diagnostics](../evidence/pa5/production-model-diagnostics.json)

At 02:03:17 ICT on 17 December, lab 15 created a reservation retaining 3,260
tokens and a dispatch marker. Its final outcome was `connection`. The transport
outcome, provider IDs and token usage were unavailable. The marker is written
before the external request. It cannot establish whether Groq received it or
processed it. The ledger kept the reservation uncertain and it occupied the
single Groq concurrency slot. The lab 18 aggregate includes 79 C2 decisions
of `unsure/quota` and one `unsure/rejected`, and zero accounted dispatches.
There was no estimated monetary charge in the failed gate.
[Baseline ledgers](../evidence/pa5/semantic-baselines.json)

A new regression reproduced a post-dispatch lock holding the database while a
successful response was available. Before the fix, the response's verified
usage could be lost and the failure settlement itself could hit `SQLITE_BUSY`.
The fix retries only bounded, idempotent local writes and records model latency
before those retries. It preserves one actual POST and the original usage.
This reproduces one mechanism consistent with the incident. The historical
record does not identify which operation failed after the dispatch marker.
[Regression](../../test/persistence-followup.test.ts) · [Persistence](../../src/worker/ledger-provider.ts)

The production account owner found the matching Groq console row at 02:03:17
ICT. The unique local marker was at 02:03:17.826, on the same model. Groq
returned HTTP 200 and reported 635 input plus 141 output tokens, 776 total.
Its masked request ID was `req_0...gebc`. Provider processing succeeded. The
app had neither the response status nor its request ID, so whether the HTTP
response reached the process remains unverified. The audited reconciliation
charged one call and 776 tokens at USD 0 and released the slot.
[Correlated evidence](../evidence/pa5/groq-reconciliation.json)

The follow-up implementation atomically commits transport status and settlement.
SQLite retries are bounded and local. Duplicate reservations cannot issue a new
POST. A current lease must insert the marker before POST. An expired reserved
row without a marker can settle at zero tokens because an expired owner cannot
create the marker. The call remains counted. A marked or explicitly uncertain
row keeps its conservative accounting until evidence supports reconciliation.

The production account and the protected Eval account are separate organizations
according to the operator. The console window for the second account began at
06:34:54 ICT, one second after the hosted Eval inference step began. The owner
observed five successful calls and 8,349 tokens through 06:38:54. The production
ledger had zero Groq dispatches in that window. These observations support the
account attribution and separate organization-scoped quotas. The approved Eval
completed on its original source. The production fix changes Worker-side quota
and settlement, which the hosted scorer does not import.
[Groq limits](https://console.groq.com/docs/rate-limits) � [Hosted Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49885448397)

## Measured semantic baselines

Timings below use server receipt and persisted judge/verdict timestamps. Judge
latencies in the load report are separately measured by the client. A persisted
guardrail `unsure` counts as a completed checker record and still requires human
review. It does not count as a completed inference.

| Lab                                       | Persisted checker sets |  Semantic p50 / p95 | Actual recorded calls / transport complete | C2 pass / violation / unsure | Ledger spend                   |
| ----------------------------------------- | ---------------------: | ------------------: | -----------------------------------------: | ---------------------------: | ------------------------------ |
| 14, five-role walkthrough                 |                    2/2 |    8.539 / 11.370 s |                                      2 / 2 |                    1 / 1 / 0 | USD 0 settled, no unknown rows |
| 15, original load including recovery      |                  80/80 | 252.691 / 337.403 s |                              5 markers / 4 |                   4 / 0 / 76 | USD 0 settled, one unknown row |
| 18, infrastructure retest                 |                  80/80 |  87.844 / 158.316 s |                                      0 / 0 |                   0 / 0 / 80 | USD 0 new spend                |
| 22, real-model pilot                      |                    3/3 |     5.328 / 8.439 s |                                      3 / 3 |                    3 / 0 / 0 | USD 0 settled, no unknown rows |
| 23, real-model burst on deployed baseline |                  80/80 |  92.047 / 161.965 s |                              4 markers / 3 |                   3 / 0 / 77 | USD 0 settled, one unknown row |

Lab 14 returned HTTP 200 on both calls. Groq reported 1,268 input, 166 output
and 165 reasoning tokens. Mean model latency was 837.5 ms. Lab 15 returned
four HTTP 200 responses with 2,540 input, 332 output and 242 reasoning tokens.
Its fifth call has no provider response or usage. Provider request and response
IDs were present for all six known successful calls and are retained separately
for operator reconciliation. The public evidence reports ID availability.
[Baseline output](../evidence/pa5/semantic-baselines.json)

## Real-model retest acceptance

After reconciliation, lab 22 passed all three real calls with source evidence
and exact usage. Lab 23 admitted 80 in 37 ms, reached 80 AC in 172.476 seconds,
and returned zero lost or duplicate admissions and zero HTTP 5xx. It used a
dedicated 80-call lab allowance, 100,000 tokens and USD 0 alongside unchanged
Groq limits of 10 RPM, 100 RPD, 8,000 TPM, 200,000 TPD and concurrency 1.
The fourth accounted dispatch, at 06:52:59.584 ICT, again lacked a terminal
transport record on the deployed baseline. The production account owner
verified another HTTP 200 from Groq that second, 780 total tokens and masked
request ID `req_0...9wm9`. We settled that exact reservation at 780 tokens and
USD 0 with an audit row. The original semantic outcomes remain one
`unsure/connection` and 76 `unsure/quota`. Provider success does not retroactively
turn those stored verdicts into passes. Full real-model acceptance requires
retesting the repaired runtime with the legitimate rate limits still in place.
[Runner output](../evidence/pa5/model-load-runner-output.json) � [Live dashboard](../evidence/pa5/model-load-dashboard.png) � [Reconciliation](../evidence/pa5/groq-reconciliation.json)

## Pre-dispatch accounting follow-up

The deployed settlement change succeeded for all eight Groq HTTP 200 results
in lab 25. A different reservation failed before the mandatory marker, with
`dispatched=false`, no provider request ID and zero provider receipt rows.
The accounting catch path had classified this pre-POST error as uncertain.
A regression injects a failed marker write and first reproduces that state.
The follow-up checks the absence of a marker in the same update that settles
zero tokens, retries transient marker storage locks locally, and records
cancellation after a marker but before transport separately. The existing
rate and concurrency accounting remains active and the reserved call stays
counted.
[Production retest](../../load/RESULT.md) · [Audited reconciliation](../evidence/pa5/fixed-load-reconciliation.json)

The next production pilot completed 3/3 real Groq calls. The 80-account
burst recorded 26 HTTP 200 responses with all usage settled, USD 0 and
zero outstanding reservations. Two live traces show model storage retries
that recovered and then persisted results. The test also exposed a
sandbox startup quarantine before the adapter was called, followed by a
second restart when recovery refused to assume the old sandbox was clean.
Attempt-UUID reconciliation established cleanup before the submission ran
again. The startup regression reproduces the first failure mechanism with
a competing SQLite writer after claim. It verifies local retry and one
sandbox launch while preserving quarantine for ambiguous Docker mutations.
[Measured retest](../../load/RESULT.md) · [Live traces](../evidence/pa5/reservation-retest-traces.json)

## Hosted Eval

The previously approved run ended with exit 1. The official dataset produced
102 predictions, 97.30% recall and 3.92% unsure. Groq returned HTTP 200 with
valid structured output and real cited lines for `binary-search/s03 C2`,
but the model marked a valid range-halving loop as a violation. The scorer
counted one wrongful deduction and enforced the zero-wrongful threshold.
It also recorded one missed violation, `sort-merge/s08 C2`. All three
supplementary sets passed. This run is preserved on its original SHA. The
Worker-only fixes do not affect the standalone checker's prompt or scorer.
Release still requires an approved successful run on the exact final SHA.
[Hosted run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49885448397) · [Score summary](../evidence/pa5/final-eval-baseline.json)
