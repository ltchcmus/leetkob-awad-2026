# Groq official evaluation and Worker retests

The official model-on run used checker commit
`e2b5e5359612636ac66499684d202d15160039e2` and the unchanged 128-file dataset
at `552c811db2d35a23d641bc4fdffc1ac120be1a28`. The single-provider evaluation
profile isolated Groq GPT-OSS 120B from the production fallback chain.
The later source commit `9b9d7ad` changes only NVIDIA usage normalization
and its tests. The checker path used by the Groq profile is identical.

Groq used strict JSON, low reasoning, a 1,024 completion-token cap and a
30-second deadline. The project operates on an owner-confirmed Free tier.
The evaluation profile charged only one dispatched attempt per submission,
with USD 0 budget, concurrency one, and application limits of 20 RPM, 100 RPD
and 8,000 TPM. If the local rolling window rejected admission, the runner
waited before checking the same submission. Non-dispatch events appear
separately in the call log.

The evaluator exited 0 with 102 unique predictions: 60 pass, 38 violation
and four unsure. The official scorer exited 1: 1 wrongful, 100% violation
recall and 3.92% unsure. The wrongful pair is `dynamic-array/s04 C3`.
All 39 calls returned HTTP 200, request/response IDs and measured usage.
Two invalid-evidence responses became unsure. PA#3 has no aggregate pass
mark. The zero-wrongful threshold for PA#4 remains unmet.

- [Profile and source identity](profile.json)
- [Predictions](predictions.jsonl), [scorer](score.json) and [progress](progress.json)
- [Safe call logs](call-log.jsonl) and [usage/cost summary](summary.json)
- [Model-off predictions](model-off-predictions.jsonl) and [scorer](model-off-score.json)
- [Worker retests](worker-retests.json), [durable accounting](worker-accounting.json)
  and [live fallback probes](fallback-probes.json)
- [Own-case human review queue](../pa3-dev-f2-f3/README.md#candidate-recheck-and-own-case-review)

The synthetic fallback probes inject upstream HTTP 503 outcomes locally.
Only Groq or NVIDIA, respectively, makes a real HTTP request. The production
Worker retests instead exercise Gemini's real durable admission denial on
the originally retained SQLite database. Gemini still has its 3,818-token
uncertain reservation. The earlier Groq HTTP 400 also retains its token
bound. Its recorded terminal HTTP outcome releases only execution capacity.

The real Worker retest returned pass for the compliant function and alias,
and violation for the noncompliant and injection functions. The hard-rule
control made no model call. The final official five-account HTTP walkthrough
judged s01, s04 and s09 Accepted on all seven tests per submission. Groq
decided C2 as pass, violation and violation respectively with exact source
evidence. TA confirmation still preceded Publish. The successful run
kept the original expected assertions after the earlier local quarantine
and separate TLE.

The evaluator reads statements, constraints and public source. The separate
scorer reads labels. Prices in the summary use USD 0.15/million input tokens
and USD 0.60/million completion tokens (visible and reasoning), with
80-submission projections scaled by 80/47. Estimated free-tier cost is
USD 0. Actual billing information was unavailable.
[Groq free-tier limits](https://console.groq.com/docs/rate-limits) ·
[Published developer rates](https://console.groq.com/docs/models)

To re-score the recorded predictions without a provider key:

```powershell
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions runs/pa3-dev-groq/predictions.jsonl
```

For a new authorized provider run, load the settings in `profile.json` into
one process, inject the key locally, and pass a new existing output directory:

```powershell
node src/ai/evaluate.ts datasets/official-dev output/new-evaluation
```

Check remaining provider quota before dispatch. Keep only one evaluation
process and account for concurrent clients using the same provider project.
