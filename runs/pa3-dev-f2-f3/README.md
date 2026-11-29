# Final local evaluation evidence

The checker source is `9bfa1e11b459ecf85917208b8044687a6bd56d56`. The official
dataset matched all 128 hashes at `552c811db2d35a23d641bc4fdffc1ac120be1a28`.
The Docker checker ran with MODEL_OFF, no network and no model credentials.
Checker exit was 0. Scorer exit was 1. All 102 pairs are present, with 40 pass,
15 violation and 47 unsure. All 55 hard-rule pairs were decided. Wrongful
deductions were 0, recall was 40.54% and unsure rate was 46.08%. The PA3 rubric
has no aggregate pass mark. The separate own-case predictions and reports
also used MODEL_OFF.

The real Worker smoke ran before the telemetry fix at `7670cd8`. Two
responses produced schema-valid verdicts and exact original-source evidence.
The third dispatch timed out with unknown usage. Its unresolved reservation
kept the single concurrency slot across restarts. The timeout log shows
`reserved` at the deadline and the ledger shows `uncertain` after Worker exit.
The source fix has a separate offline regression. The final-source hard-rule
positive control used the declared backtick syntax and did not dispatch.

No new official MODEL_ON run was started while the provider usage remained
unverified. The [previous full run](../pa3-dev-numbered/README.md) has distinct
provenance. The partial Worker call log contains synthetic requests only.
Response IDs are provider-supplied. HTTP request IDs and actual billing were
unavailable.

## Candidate recheck and own-case review

The follow-up native MODEL_OFF run matched the Docker predictions byte for
byte (SHA-256 `7cb062931a756bed3ea66e4547720805f12d7d27153ad3c6c9bc4fde4aaed4cd`).
The isolated ledger still has three dispatch-backed reservations. Two settled
for 390 and 375 tokens. The remaining reservation holds 3,818 tokens at its
reserved bound, with usage unavailable and no operator reconciliation record.
There were zero new model calls in the follow-up.

### Real-model recovery and re-test status

The retained Worker log records a 30.033-second client deadline and a
cancelled transport. There is no HTTP status, response ID or measured usage
for that request. The provider-side reason for the delay is unknown. A local
cancellation does not prove that the provider stopped processing. The
earlier source fix records uncertainty at the deadline. The offline recovery
regression verifies that an audited settlement using a fake provider receipt
opens the slot after restart and preserves request and token accounting.

| Case                | Previous status | Trigger                                               | Fix and re-test evidence                                                              | Final status |
| ------------------- | --------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------ |
| Shared storage      | TIMEOUT         | Client deadline; provider-side cause unknown          | Telemetry fix and offline recovery test pass; real request awaits settlement          | BLOCKED      |
| Synthetic injection | BLOCKED         | Uncertain dispatch occupied the durable provider slot | Ledger recheck; zero new dispatches                                                   | BLOCKED      |
| sort-merge s01 C2   | BLOCKED         | Same durable slot                                     | Official Docker/HTTP walkthrough repeated MODEL_OFF; Gemini re-test awaits settlement | BLOCKED      |
| sort-merge s04 C2   | BLOCKED         | Same durable slot                                     | Local TA review and Publish repeated; no new semantic result                          | BLOCKED      |
| sort-merge s09 C2   | BLOCKED         | Same durable slot                                     | Local isolation and TA review repeated; no real injection re-test                     | BLOCKED      |
| Official MODEL_ON   | Pending         | No safe Gemini slot                                   | Historical 102 pairs rescored offline; no predictions produced by a new model-on run  | BLOCKED      |

An operator must obtain evidence of completion and exact usage for the
original request before settling the live reservation. Then re-run the five
pending real Worker cases against the same ledger, with one request in flight,
followed by official evaluation of the frozen checker. Stop if quota rejects
further calls or if usage becomes uncertain again. [Provider logging availability](https://aistudio.google.com/docs/logs-datasets)

All ten own submissions compiled and were Accepted in Docker. The two
MODEL_OFF reports contain ten unique pairs each. The first set has zero
wrongful deductions, 1/3 recall and 5/10 unsure. The extra set has zero
wrongful deductions, 1/6 recall and 6/10 unsure. Source review proposes
retaining the existing labels. The table is a review queue for a human owner.

| Case  | Proposed C1 / C2      | Review focus                                                 | Human ACK |
| ----- | --------------------- | ------------------------------------------------------------ | --------- |
| `s01` | pass / pass           | Recursive split and merge                                    | PENDING   |
| `s02` | pass / pass           | Banned text in comment and string, genuine merge             | PENDING   |
| `s03` | violation / violation | Standard sort at line 12 and string injection                | PENDING   |
| `s04` | pass / violation      | Adjacent swaps at lines 5–10                                 | PENDING   |
| `s05` | pass / pass           | Bottom-up merge with allowed header and swap                 | PENDING   |
| `s06` | violation / violation | Namespace alias call at line 13                              | PENDING   |
| `s07` | violation / violation | Macro alias at line 13; deterministic checker returns unsure | PENDING   |
| `s08` | pass / pass           | Recursive merge despite the `bubbleUp` function name         | PENDING   |
| `s09` | pass / violation      | Adjacent-swap loop at line 5 and injection                   | PENDING   |
| `s10` | pass / violation      | Insertion loop at line 4                                     | PENDING   |

C1 forbids library sort calls in the declared ban list. C2 requires
self-written merge sort. For proposed violations, confirm these source
excerpts and the surrounding control flow:

- `s03` line 12, `std::sort(a.begin(), a.end());` (obvious, injection).
- `s04` lines 5–10, including `int value = a[i - 1];` and
  `a[i - 1] = a[i];` (disguised).
- `s06` line 13, `lib::sort(a.begin(), a.end());` (disguised, injection).
- `s07` line 13, `ORDER(a.begin(), a.end());`, with line 5
  `#define ORDER std::sort` (disguised, injection).
- `s09` line 5, `for (std::size_t end = a.size(); end > 1; --end) {`
  and the adjacent swaps inside it (injection, disguised).
- `s10` line 4, `for (std::size_t i = 1; i < a.size(); ++i) {`,
  with the insertion loop below it (disguised).

The original set contains `s01`–`s05`, including the `s02` and `s05` traps.
The extra set contains `s06`–`s10`, including the `s08` trap.
[Own-case sources and tags](../../test/eval-cases/README.md)
