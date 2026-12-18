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
