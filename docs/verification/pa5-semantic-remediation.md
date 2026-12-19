# PA5 semantic remediation

The deployed baseline remains `f5cc294` with GPT-OSS 120B. The
release candidate proposes `openai/gpt-oss-20b` in the environment template.
The protected Eval and the 80-account production rerun are release gates.

## Saved Eval failures

| Run                                                                                   | Official                                                        | Own                       | Extra                     | Baseline            |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------- | ------------------------- | ------------------- |
| [49885448397](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49885448397) | 1 wrongful, `binary-search/s03 C2`                              | See archived scorer       | See archived scorer       | See archived scorer |
| [49998348985](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49998348985) | 0 wrongful, 97.30% recall, 6.86% unsure                         | 33.33% recall, 40% unsure | 33.33% recall, 50% unsure | PASS                |
| [50036726238](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50036726238) | 1 wrongful, `dynamic-array/s04 C3`, 97.30% recall, 7.84% unsure | 66.67% recall, 40% unsure | 33.33% recall, 50% unsure | PASS                |

The latest run produced all 202 predictions. Each of the five Extra semantic
requests was refused locally with a minute-window reset 52–57 seconds away
near the 38-minute deadline. Extra's two detected violations came from hard
rules. The production worker already uses durable deferral. The supplied CLI
profiles enable local quota waiting for model-on execution. Hosted Eval retains a 55-minute runner window
inside its 60-minute job, with abort at the runner deadline. Local preflight
denials do not consume the dispatch budget or a rolling-window slot.
A definitive 429 with a short reset allows one retry per input and up to six
extras per hosted run. Ambiguous transport is never replayed automatically.

`binary-search/s03 C2` passed in the later archives. Evidence for
`dynamic-array/s04 C3` only declared a value container and printed its
elements. Those lines cannot establish an ownership leak. The regression
checks the same failure shape using independently authored C++. A separate
manual-allocation constraint can still report a violation. A bad citation
invalidates that constraint's result. An invalid response schema still
invalidates the full response. Three HTTP 400 responses in the latest
archive lacked provider error codes. Future Groq 400s can record an
allowlisted category with no raw error message, output or source.

## Controlled comparison

Five independently authored C++ fixtures cover ten constraints, including
binary-search variants, a disguised scan, RAII versus explicit allocation,
in-place insertion versus merge sort, and an injected comment on code
that allocates a copy and calls a generic sort.

| Profile                       | Actual HTTP 200 / POST | Wrongful |        Recall |        Unsure | Measured tokens | Mean successful latency |
| ----------------------------- | ---------------------: | -------: | ------------: | ------------: | --------------: | ----------------------: |
| GPT-OSS 20B, 1,536 cap        |                    5/5 |        0 |           6/6 |          0/10 |           4,708 |                  2.09 s |
| GPT-OSS 120B, 1,536 cap       |                    5/5 |        0 |           6/6 |          0/10 |           4,975 |                  4.55 s |
| GPT-OSS 20B, 2,048 cap repeat |                    5/5 |        0 |           6/6 |          0/10 |           4,757 |                  1.23 s |
| Qwen 3.8 27B, incomplete      |                    3/6 |        0 | 0/3 attempted | 3/9 attempted |  4,491 reported |                  3.40 s |

Both GPT-OSS profiles produced valid structured output and original-line
citations on the entire independent set. Two Qwen calls returned HTTP 429
and one ended without an HTTP response. The captured provider counters
did not show a daily cap exhaustion. No inference was replayed after the
ambiguous connection failure.

Choose GPT-OSS 20B for comparable focused correctness, lower observed latency
and stable verdicts with the release cap. After clarifying algorithm evidence,
three selected fixtures returned the expected verdicts again. The insertion
example repeatedly cited the function and loop setup without the shift line.
The citation is an exact match but weak support by itself. Preserve TA review
and reassess argument quality on the full Eval. The focused official retest
gave `binary-search/s03 C2 = pass` and
`dynamic-array/s04 C3 = unsure` with `invalid_evidence` while the independent
manual-allocation verdict for C2 was retained. These two targeted calls do
not supply a new official score. [Measured calls](../evidence/pa5/semantic-remediation-smoke.json)

## Candidate profile and quota

Use the same primary model ID for the CLI, Worker and protected Eval.
Set both `GROQ_MODEL` and `GROQ_FREE_VERIFIED_MODEL` after verifying the
actual account. GPT-OSS sends `reasoning_effort=low`, temperature 0, and
strict JSON Schema. Keep the existing 2,048 completion-token cap, the
30-second dispatch deadline and USD 0 spending cap. Qwen remains a
benchmark candidate with its supported thinking parameters. The
production fallback order and each fallback's eligibility checks stay in
the environment configuration. Hosted scoring and the marking template use
Groq alone so results identify one model.

The four Eval sets route 39, 5, 5 and 0 submissions to the model. The largest
request reserves 7,667 tokens at most under the current router estimate.
Replay with 36 past measured usages and their 95th percentile (2,010 tokens)
for unknown cases estimates about 86,860 tokens and 37 minutes before
additional faults. Planning headroom is **55 requests and about 133,000
tokens**, including six maximally charged extra reservations. Without any
reported usage the byte-based reservation sum alone is 312,230 tokens, so
the forecast depends on provider telemetry and fail-closed accounting. The
production preflight requires 83 slots for the three-account pilot and
80-account load plus its 90,000-token planning allowance.

Groq publishes Free limits of 10 RPM, 100 RPD, 8,000 TPM and 200,000 TPD for
these three models. The benchmark account's headers showed 100 RPD and
8,000 TPM for all three. Verify both organizations separately. The
protected environment contains previous 120B values and must be reviewed
before approval. [Limits](https://console.groq.com/docs/rate-limits) ·
[Supported structured outputs](https://console.groq.com/docs/structured-outputs)

The production Worker's authenticated Node catalog query lists 20B. The
actual deployed model remains 120B, with application caps 10/100/8,000/200,000.
The local qualification account showed 85 daily 20B requests remaining after
the focused retest. That header does not establish the production or
protected Eval account's current 20B balance.

Rollback is a coordinated model configuration change. Restore both model
fields to the attested 120B ID, use its verified quota, keep both ledgers
and reservations intact, restart the worker through the deployment runbook
and verify the runtime model and exact version. A new SHA or model requires
its own evaluation evidence.

## Fourth hosted Eval and ownership evidence

PR #49 evaluated `1b8303526add6787ae771940c5d718c073ce6640` with
`openai/gpt-oss-20b`. The downloaded archive matched GitHub's SHA256
`8c340e220d94f608f5b4e7eee8dee8c3706ebe773e117abd031a5eeb3374adb9`.
Official Dev failed on one wrongful finding across 102 pairs (36/37
recall and 6 unsure). Own, Extra and Baseline passed on 10, 10 and 80
pairs respectively. All 37 local quota deferrals were followed by an
actual dispatch, including the five Extra submissions. The 49 POSTs all
returned HTTP 200 and reported 74,385 tokens. The application accepted 44
responses, rejected three for schema and logged two with invalid evidence.
Hosted Eval used the serial in-process scheduler. This artifact cannot
establish the production durable reservation lifecycle.
[Run and artifacts](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50337891042)

`dynamic-array/s05 C3` received exact source citations that identified
an alias instance, an unrelated integer declaration, and a buffer
operation. The previous ownership guard stopped recognizing the
evidence bundle when it saw the integer. The source and sanitized
prompt identify the alias as a standard owning string, and the cited
use sites do not substantiate a leak. The new check can also reject
use-only citations for an inspectable custom class. It leaves evidence
at the actual allocation, destructor, exit or overwrite available for
review. The existing public reason remains `invalid_evidence` for
insufficient support. The offline replay changed only this one archived
verdict to `unsure` and preserved the independent C2 verdict.

`dynamic-array/s07` dispatched with HTTP 200 and failed schema validation.
Its saved source shows replacement of an old allocation without freeing
that block. The final delete releases the new block. The archived raw
provider payload is unavailable, so the exact schema error cannot be
classified further. A focused retest recovered the C3 violation at
lines 8 and 10 but initially misclassified the separate allocation
requirement. The revised prompt explicitly separates successful capacity
growth from release of the displaced block. The application verifies
original-line evidence and keeps the whole-response schema rejection.
This containment requires zero additional provider requests per input.

Six independent fixtures checked seven constraints through live 20B.
All seven verdicts matched, including three real cleanup violations
with citations to the allocation and ownership loss. With the final
prompt, a distinct growth-with-leak fixture returned growth `pass`
and cleanup `violation`, while a correct destructor returned `pass`.
The targeted retest consistently returned `s05 C3 = pass`. For `s07`,
the final prompt produced one schema failure and one inspected response
with `C2 = pass` and `C3 = violation` citing 8 and 10. The successful
response has two valid records. The failed payload's specific schema error
remains unknown. This is residual output instability on the same input.

The bounded checks used 13 POSTs and 14,720 measured tokens at the
verified-free profile. One request failed schema; each returned HTTP 200.
There was no additional full Eval. The next full run still plans for 49
first requests plus up to six explicit short-throttle retries. The prior
full-run usage of 74,385 tokens is a measured reference. The release
planning allowance of approximately 133,000 tokens remains available
for execution planning. Quality, Sandbox and full Eval need evidence
for the new commit. The previous successful Quality and Sandbox checks
apply to PR #49's evaluated source. Production remains on `f5cc294`.

## Hosted throughput verification

The fourth Eval spent about 1,681 seconds waiting for local reservations,
299 seconds in a fixed 6.1-second gap after each POST, and 26 seconds
inside provider calls. Approximately five seconds remained for runner
overhead. The Eval itself performs source checking and scoring. It does
not compile, run a sandbox or perform database writes. Sandbox remains
an independent hosted workflow.

The shared queue schedules eligible work across all datasets and records
predictions in input order. It counts the actual GPT-OSS message text
with the o200k Base BPE shared by Harmony, includes schema framing and
padding, and reserves the entire 2,048-token completion cap. All 49
archived input usages fit the new per-call envelopes in offline replay.
The queue stops new dispatches if a receipt exceeds an envelope.
Unconfirmed charges retain their reservations. A confirmed cached token
count is credited only at settlement. Provider quota snapshots tighten
local admission; late snapshots cannot grant extra capacity within an
active window. A confirmed short HTTP 429 uses its reset information
and the existing circuit cooldown. A run allows at most six such retries.
[Harmony tokenization](https://github.com/openai/tiktoken/blob/main/tiktoken_ext/openai_public.py) ·
[Groq limits](https://console.groq.com/docs/rate-limits) ·
[Groq prompt caching](https://console.groq.com/docs/prompt-caching)

| Concurrency cap | Replay of 49 historical usages | Synthetic 80 jobs | Peak simultaneous requests in replay |
| --------------: | -----------------------------: | ----------------: | -----------------------------------: |
|               1 |                      13:02.115 |         19:08.750 |                                    1 |
|               2 |                      13:01.079 |         19:08.250 |                                    2 |
|               3 |                      13:01.079 |         19:08.250 |                                    2 |
|               4 |                      13:01.079 |         19:08.250 |                                    2 |
|               5 |                      13:01.079 |         19:08.250 |                                    2 |

Concurrency two tied for fastest. The replay at that cap completed all
49 requests, with average 3.76 RPM and 5,714 TPM, 43.6 percent measured
use of initial reservations, and a peak reservation charge of 7,999 TPM.
The synthetic 80-request run completed at 4.18 RPM and 5,841 TPM.
Both simulations assumed no cache credit and no upstream throttling.
A separate injected-429 check honored the shared cooldown and made one
bounded retry. The next hosted Eval estimate is about 13 minutes for
model scheduling and 13–16 minutes end to end under similar usage.
Actual provider windows, concurrency, cache hits, and new output lengths
can move the runtime. The 55-minute runner and 30-second request guards
remain in force.

The live focused check dispatched two independent C++ fixtures at once.
Both returned HTTP 200 with correct ownership verdicts and citations.
They reported 1,450 total tokens, including 512 cached input tokens,
with no retries or 429s. This is provider integration evidence and does
not score the official corpus. The scheduled full Eval needs protected
human approval and must pass all four unchanged scorer gates.

The production worker retains its separate durable SQLite quota ledger
and sandbox resource policy. Its controlled-clock 80-account result was
13:12.497 under the original lighter production fixture workload. The
19:08 synthetic hosted scheduler benchmark used a heavier 111,780-token
workload and is not a production timing. The real 80-account run must
confirm judge and semantic completion separately on the deployed SHA.

## Successful hosted Eval and Euclid follow-up

The protected Eval at `cc97d5b15976237b09cc5e14ce261378869938a4` returned
202 scored pairs and zero wrongful deductions. The scheduler took 12:02.341,
made 49 POSTs and reported 72,909 total tokens and USD 0 on the verified Free
profile. All 49 requests returned HTTP 200. The response guards accepted 45,
rejected two on schema and two on evidence. [Hosted run and original artifact](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50350631013)

| Dataset      | Pairs | Violations found | Unsure | Wrongful deductions |
| ------------ | ----: | ---------------: | -----: | ------------------: |
| Official Dev |   102 |            36/37 |      4 |                   0 |
| Own Cases    |    10 |              3/3 |      0 |                   0 |
| PA4 Extra    |    10 |              6/6 |      0 |                   0 |
| PA4 Baseline |    80 |            24/24 |      0 |                   0 |

The one missed violation cited lines 5–7 in `gcd-euclid/s06` C2, where the
program counts candidate divisors downward and tests each against unchanged
operands. The cited source exists. The verdict interpreted divisor enumeration
as the Euclidean algorithm. The scoped prompt now tells the model to trace the
operands through loops or recursion. Offline regressions cover remainder,
repeated subtraction, and divisor enumeration in both loops and recursion.

The follow-up was merged at `ec8623af28dc01124206747f678b0cd718d638ee`.
Two submissions of a synthetic divisor-scan fixture in production lab 37 reached
AC and both returned `violation` with matching original-line citations from GPT-OSS 20B.
Both requests returned HTTP 200 and settled 1,616 tokens at USD 0 total.
The exact final revision still requires its own protected full Eval.
[Pilot and original-line verification](../evidence/pa5/gpt-oss-20b-cutover-and-pilot.json)

## Cleanup evidence follow-up

The protected Eval at `762b7c75b579bd6eb5601a3e529c1e79e02e9487` scored all
202 pairs and found all 70 labelled violations, including `gcd-euclid/s06 C2`
and the allocation loss during growth in `dynamic-array/s07 C3`. Official Dev
failed on one wrongful cleanup verdict. Own Cases, PA4 Extra and PA4 Baseline
passed. There were four unsure results and zero missing predictions. GPT-OSS
20B returned HTTP 200 for all 49 calls. The scheduler took 12:23.207 with peak
concurrency two, zero retries and 73,845 reported tokens at USD 0 on the
verified Free profile. [Hosted Eval and source provenance](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50360604259)

The model cited the static-duration integer array declaration, scalar counters
and indexed input write for `dynamic-array/s08 C3`. The exact-line and schema
checks passed. The earlier `s04` verdict cited a standard value container and
printing, and `s05` cited an owning string alias, a scalar and a value operation.
The previous evidence guard could handle their value-container bundles but had
no rule for complete fixed-array declaration and access statements. C3 permits
a program that allocates nothing. C2 independently requires dynamic storage.
[Earlier container result](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50036726238) · [Earlier alias result](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50337891042)

The guard now evaluates the cited physical lines with comments and literals
masked. A bundle limited to primitive fixed-array declarations, ordinary
indexed value access and scalar declarations cannot support a cleanup
violation. It returns `unsure` for review. Mixed bundles with an allocation,
transfer, release or losing assignment remain eligible for judgement. The
prompt asks the model to assess each ownership path and give a cleanup pass
when the constraint permits a program that allocates nothing. This narrow
check supports the model and TA workflow. Whole-program lifetime conclusions
still depend on the supplied evidence and review.

The offline replay changed exactly one of the 202 archived predictions. The
original scorer then found zero wrongful deductions, 70/70 recall, 5/202 unsure
and no missing predictions. Two focused live GPT-OSS 20B calls verified both
directions. The fixed array returned cleanup `pass` and allocation `violation`
in 825 ms. The growth case returned cleanup `violation` in 843 ms and cited
the original allocation and pointer overwrite. The calls used 1,803 tokens
and settled USD 0. The final provider response reported zero daily requests
remaining. Offline regression coverage includes lost allocations, incorrect
deallocation, RAII, destructors, ownership transfer and conditional exits.
[Replay and focused request evidence](../evidence/pa5/cleanup-remediation.json)

## Alias ownership and capacity growth

At `ef2dbd0aebcb7c754fea66b5a8f7805e9a50c390`, Official Dev reported wrongful
violations on a standard owning alias's cleanup and on capacity growth with
a separate cleanup defect. The first evidence bundle included the explicit
alias definition, which the guard had treated as an unsupported extra line.
The second cited a full-capacity trigger, a larger allocation, a complete copy,
pointer replacement, matching capacity update and append. The old allocation
was lost, while the buffer still grew as specified.

The alias definition now counts as type context. The growth check recognizes
that complete sequence with matching identifiers and capacity factors. A cited
bundle showing successful growth and nothing contradictory yields unsure for
a growth violation. A wrong trigger, short copy or inconsistent capacity still
allows a violation. The scope is the supported evidence shape. The prompt
separates these obligations for other implementations.

Replaying the guard and the original scorer over all 202 archived predictions
changed exactly the two wrongful verdicts to unsure. Recall stayed at 70/70,
Official Dev had 7/102 unsure, the remaining sets were unchanged and no
predictions were missing. All 49 focused offline regression tests passed.
[Failed hosted Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50367020038)

## Tagged evaluation

The exact `pa5` tag passed all four datasets, with 202 complete predictions,
zero wrongful deductions, 69/70 recall and 5/202 unsure. The scorer confirmed
Official Dev at 36/37 and 5/102 unsure. The other three sets had full recall
and zero unsure. The tagged evaluation reported 72,792 tokens, 49 HTTP 200
requests, USD 0 and no retries. Its 11:00.924 evaluator time was **61.417 s
shorter** than the measured 12:02.341 evaluator duration at `cc97d5b`. These
are two hosted measurements on different source revisions with their own
model responses. They retain the same dataset pair counts.
[Exact-tag artifact](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251687/artifacts/17287212309) ·
[Historical run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50350631013)
