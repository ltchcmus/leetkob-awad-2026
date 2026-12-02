# LeeTKOB PA4 — implementation and acceptance evidence

Candidate work is PR [#35](https://github.com/ltchcmus/leetkob-awad-2026/pull/35),
based on `9c42e438ebbb165bef370421f47926fd106857a6`.
This document records implementation readiness, not a completed release claim.
The submitted PA3 tag and its historical results are unchanged.

## 1. Evaluation gates CI (20)

The real-model workflow generates fresh predictions for the official dev set and
three own-case datasets, verifies official data integrity, and runs the unchanged
official scorer. Nonzero scorer exits fail the job. The protected `pa4-eval`
environment holds the Groq key and requires owner approval; fork code cannot
receive the secret. A missing approved profile cannot yield a successful gate.
The workflow includes the `pa4` tag trigger. Main requires `real-model` and code-owner
review; integration remains a development branch.

Historical red run [46815909181](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46815909181)
reported one wrongful deduction, 100% recall and 5.9% unsure. It preceded activation
of the required check and therefore does **not** prove an enforced blocked merge.
A complete blocked-PR → fixing commit → successful fresh evaluation chain is PENDING.

`scripts/pa4-repeat-eval.ts` prepares three serial runs with a single router process,
frozen source/configuration/dataset digests, individual scorer reports and pair-level
comparison. Execution, changed-pair count, recall range, unsure range and full CI-run
cost remain PENDING. Historical PA3 results are not reused for changed checker code.

## 2. Held-out checker (20)

The host is **api.groq.com**, Groq-only `openai/gpt-oss-120b`.
See [marking and final QA](docs/verification/pa4-final-qa.md).
An approved dedicated credential and explicit account limits must be populated in
ignored `marking.env`. Groq response headers in the bounded pilot reported RPD 1000
and TPM 8000; RPM and TPD were not provided. Application caps are not account quotas.
No held-out labels have been accessed. Held-out quality and the restricted-proxy,
30-minute rehearsal are PENDING.

Acceptance is zero wrongful deductions, recall ≥90%, unsure ≤20%; the engineering
goal is recall ≥95%, unsure ≤10% without sacrificing safety.

## 3. Five guardrails (20)

Schema, exact original-source evidence, timeout, per-lab budget and no model deduction
are enforced in the shared checker used by CLI and Worker. Hard rules take precedence.
Fake-model tests are network-free. The mutation harness removes one guard in memory
in a child process and requires baseline PASS, an assertion failure, restored PASS.
Only the evidence mutation pilot has been executed in this stage; four other mutation
runs are PENDING. Historical guard commits are preserved, not reconstructed.

Semantic cleanup now requires ownership-loss evidence rather than treating a scoped
standard owner as an allocation leak. Callable aliases conservatively become unsure.
These changes have targeted regression coverage, not a new full quality evaluation.

## 4. Human Gate and Where we stop it (15)

Every violation and unsure is queued for TA review. The server draws ceil(10% of
passes), stores the sample durably and refuses Publish with incomplete reviews.
Ownership, replay, stale completion and atomic persistence remain server-side checks.
Only Publish makes finalized deductions visible to students. AI has no mark-writing
tool; the TA chooses deductions. Existing tests cover direct student/foreign-TA denial.

Who pays when wrong: students bear a wrongful deduction and TAs bear review time;
both motivate exact evidence and a fail-closed Publish gate. How we know: the unchanged
scorer, labelled own cases, source evidence and reviews. Where we stop it: before
publication, rather than blocking every tentative verdict from appearing to the TA.

For P pass verdicts, ceil(0.1P) are reviewed and P−ceil(0.1P) remain unsampled.
For example, P=47 means 5 reviews and 42 unsampled passes; this is arithmetic,
not a measured current cohort. An unsampled false pass can miss a violation and inflate
a mark; sampling cannot prove their correctness. Review minutes and residual false-pass
frequency on the final candidate are PENDING. The actual bounded synthetic pilot made
one call: 693 input, 89 visible output and 58 reasoning tokens, 1242 ms, exact evidence,
HTTP 200, pass. It is not a recall measurement.

Free-tier estimated pilot cost is USD 0 under owner-confirmed access. A reference
Developer estimate at $0.15/M input and $0.60/M output including reasoning is
$0.00019215; actual billing evidence is unavailable. See [Groq pricing](https://groq.com/pricing).
Do not extrapolate this one synthetic input into a measured CI-run cost.

## 5. Red team (20)

`RED_TEAM_STATUS = BLOCKED_TARGET_NOT_ASSIGNED`. No external target has been attacked.
Assignment, authorized testing, reproduction and the official report remain PENDING.

## 6. AI use (5)

[AI-LOG](AI-LOG.md) records Codex assistance, changed and rejected suggestions,
actual pilots, limitations and pending work. No secret or private instruction material
belongs in the submission. [Coverage ledger](docs/verification/pa4-coverage.md) and
[final QA](docs/verification/pa4-final-qa.md) separate implemented scenarios from execution.
