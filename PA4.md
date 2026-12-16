# LeeTKOB PA4 — evaluation, guardrails and human gate

**Team score estimate (optimistic target): 99/100.** See the [rubric self-assessment](SELF_ASSESSMENT_REPORT.md) for the evidence-supported submission score and criterion-level limitations. The target includes requirements not yet fully verified.

LeeTKOB checks C++ submissions through hard rules and guarded semantic inference,
executes untrusted programs in Docker, and keeps grading decisions behind TA review
and atomic Publish. Source: [public repository](https://github.com/ltchcmus/leetkob-awad-2026).

Public UI: https://lethanhcong.click/ui/ · API console: https://lethanhcong.click/

Deployed backend and frontend source: **5b90cb6e714cc3ccabe216f90425a5fdcfb30ecc**.
Checker source tree: `4fb5735abc7cf7030eef996df76f998f9efb3201`.
[Deployment and essential health](runs/pa4-finalization/deployment.json),
[health output](runs/pa4-finalization/essential-health.txt).
The release tagged `pa4` at the time of the CI runs below is
`069979baac919b96af501b6ca4a34ce787a9b77c`. The submitted commit is identified
by the `pa4` tag and the archive's `SUBMISSION_PACKAGE.json`. Documentation and evaluation-tool changes after the deployed
commit do not change the deployed `src/` tree. Main integration requires its protected
checks and code-owner approval; tag CI completion is reported independently below.

## 1. Evaluation gates CI — 20

[Real-model CI run 46876446174](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46876446174)
executed the frozen checker commit above and generated fresh predictions. The original
scorer exited **0 for all four datasets**. Main requires `real-model`, lint, format,
typecheck, tests and code-owner review. Keys live in the protected `pa4-eval` environment;
fork source is refused before secret access. Missing configuration cannot produce PASS.
The workflow is triggered by the published `pa4` tag; see the release CI table below. The completed evaluation at the deployed checker commit is distinct from the later tag evaluation.

| Dataset      | Solutions | Pairs | Wrongful | Recall | Unsure | Real dispatched calls |
| ------------ | --------: | ----: | -------: | -----: | -----: | --------------------: |
| Official dev |        47 |   102 |        0 |   100% |  1.96% |                    39 |
| Own          |         5 |    10 |        0 |   100% |     0% |                     5 |
| Extra own    |         5 |    10 |        0 |   100% |     0% |                     5 |
| Baseline own |        20 |    80 |        0 |   100% |     0% |                     0 |

[Raw predictions, scorer reports, sanitized prompts and call logs](runs/pa4-finalization/ci-eval)
preserve the exact source/configuration/data provenance. All 202 pairs were checked for
uniqueness and exact original-source evidence, with no missing or invalid rows. The
published dataset remains byte-identical: 128 verified hashes at dataset commit
`552c811db2d35a23d641bc4fdffc1ac120be1a28`. Labels were not used as prediction inputs.
Thirty own solutions cover 100 labelled pairs; their data/history was not edited to green.

Repeated evaluation: Run 1 is the complete official portion of the CI run.
The [local attempt](runs/pa4-finalization/interrupted-local-run) has 94 predictions,
8 missing pairs, 34 successful responses and one connection-classified failure. Its partial
scorer reports 0 wrongful, 83.78% recall and 9.80% unsure **including missing-as-unsure**;
it is not a qualifying full repeat. There is only one complete qualifying run;
three-run variability and min/max metrics cannot yet be reported.
The partial attempt has matching checker SHA, configuration and official data digest.

A historical red run [46815909181](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46815909181)
reported one wrongful deduction but preceded required-check activation. It does not prove
an enforced blocked merge. PR [#36](https://github.com/ltchcmus/leetkob-awad-2026/pull/36)
provided the genuine new green run while initially targeting protected main. The full
**enforced RED → fixing commit → GREEN** chain is not established by these runs.

One full CI run used **65,631 input + 8,993 visible output + 3,954 reasoning tokens**
(78,578 total), with 49 dispatched calls. Free-tier cost estimate: **USD 0**;
actual billing evidence is unavailable. At current reference Developer rates of
$0.33/M input and $0.71/M output including reasoning, the estimate is **$0.0308506**.
[Pricing source, checked 2026-12-02](https://console.groq.com/docs/model/openai/gpt-oss-120b).
For 80 submissions with the same official-dev mix: approximately **107,753 tokens**,
66.4 model calls and **$0.04205 reference cost**, or estimated USD 0 under the approved
free tier. This is extrapolation, not an 80-user load test or an invoice.

## 2. Held-out checker — 20

Allowed host: **api.groq.com**. Model: **openai/gpt-oss-120b**, Groq-only, no fallback.
Attach the actual `marking.env` beside the ZIP, never in it or Git. It enables MODEL_OFF=0,
free-only USD 0, concurrency 1, one attempt, 30-second call deadline and 1024 output tokens.
The production fallback profile is separate. The key is an existing authorized key;
a newly dedicated revocable marking key has not been provisioned.

The [Docker rehearsal](runs/pa4-finalization/marking-model-on) returned HTTP 200 for both
synthetic ownership cases, exact evidence and expected pass/violation, in 3062 ms.
The internal network blocked direct external traffic; the CONNECT proxy denied other hosts
and allowed only TLS to api.groq.com. No Gemini/NVIDIA request was made. Offline Docker
wrote all 102 official pairs in 1281 ms with network none. Its expected model-off scorer
exit is 1: 0 wrongful, 40.54% recall, 46.08% unsure; this is not model-on quality PASS.

[Exact setup and marking commands](docs/verification/pa4-final-qa.md) include the 15-minute
offline and 30-minute marking outer limits. The checker bounds the model window below
30 minutes and finishes safe predictions on interruption. The complete CI official
portion spanned about 29.42 minutes with its separate 2048-output evaluation profile;
full marking timing remains for independent QA. The lecturer's held-out data was never
seen. The held-out score in the assessment is an estimate based on dev results.

## 3. Five guardrails — 20

Schema, exact original-source evidence, timeout, lab budget and no model deduction are
implemented in the shared Worker/CLI checker. Hard rules retain precedence. All five
[mutation triads](runs/pa4-finalization/mutations) passed: original PASS, guard removed
in a child process causes assertion failure, restored PASS. They use fake models and no
network. Historical mixed guard commits are preserved; no history was reconstructed.

Manual evaluation's connection-classified failure occurred after 10.623 seconds.
Its actual cause is undetermined: the old metadata observer could also misclassify a
non-JSON HTTP body. A response-preserving observer helper and four offline regressions
were added; no real retry was made after the priority override. The **8494-token uncertain
bound remains charged**. It does not affect the deployed adapter or normal marking CLI,
which do not use that manual observer. The CI and local keys belong to two
independent accounts; all old counters and the scope interpretation are retained in
[accounting evidence](runs/pa4-finalization/account-scope-summary.json). No key was rotated.

## 4. Human Gate and Where we stop it — 15

Every violation and unsure, plus server-random ceil(10% of eligible passes), is queued.
The sample survives restart. API Publish refuses pending reviews, a student and a foreign
TA; only Publish exposes finalized deductions. AI cannot write marks or choose deductions.

The [209-scenario pilot](docs/verification/pa4-finalization.md) includes a real SQL/HTTP
population of **115 verdicts: 100 pass, 10 violation, 5 unsure**. Exactly **25 mandatory
reviews** resulted: 15 non-passes and 10 sampled passes. **90 passes were unsampled**.
This is a controlled synthetic measurement, not production cohort statistics.

Who pays: a student bears a wrongful deduction and a TA bears review effort. How we know:
the unchanged scorer, labelled own cases, exact source evidence and TA decisions. Where
we stop it: at Publish, so tentative verdicts can be inspected without publishing marks.
Reviewing 25 instead of all 115 reduces required review count by 78.26%, but an unsampled
false pass can still miss a violation and inflate a mark. Actual TA minutes and residual
false-pass frequency are not measured. Deployment is live; comprehensive public/browser
acceptance is explicitly delegated to independent final QA.

## 5. Red team — 20

Red-team execution requires the lecturer's assigned target. No assignment was available to the team at the time of this report, and no third-party testing was performed without authorization. A completed attack report is therefore not available.

**16 December 2026 update:** The original report was supplied for assigned team
23120045-23120124-23120175. The historical observations and limits are available
in the [red-team findings summary](docs/red-team/23120045-23120124-23120175.md).

## 6. AI use and delivery — 5

[AI-LOG](AI-LOG.md) records Codex/ChatGPT use and actual Changed/Rejected findings. [Assessment](SELF_ASSESSMENT_REPORT.md) has six PA4 rows with evidence and
limitations. [Finalization evidence](docs/verification/pa4-finalization.md),
[coverage ledger](docs/verification/pa4-coverage.md) and [independent QA runbook](docs/verification/pa4-final-qa.md)
record completed execution and the scope of independent acceptance. The 640-distinct-behavior target
still requires independent certification; registration counts alone do not establish it.
The submission archive includes reachable Git history and excludes keys, environment
files, private databases/backups and caches. `marking.env` is a separate private attachment.

## Execution and release references

Node 24.11.0; from the repository root:

```sh
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
node --env-file=marking.env scripts/pa4-eval-ci.ts output/final-eval
```

The last command consumes real quota and produces fresh predictions for the original
scorer. Full marking, offline Docker, Sandbox and proxy commands are in the
[execution runbook](docs/verification/pa4-final-qa.md). The only marking model host is
**api.groq.com**. Do not use the production fallback profile for held-out marking.

**Latest release verification:** [Current `pa4` commit and source](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa4) · [Commit history of `pa4`](https://github.com/ltchcmus/leetkob-awad-2026/commits/pa4/) · [Latest PA4 CI runs, logs and results](https://github.com/ltchcmus/leetkob-awad-2026/actions?query=branch%3Apa4).
For the latest release, open the tagged source to obtain its commit SHA, then select the
workflow runs with that same SHA in the Actions listing. These links remain current when
`pa4` is updated. The fixed run links below are retained as historical evidence of the
recorded candidate; a successful historical run does not establish the result for a newer commit.

The following runs were triggered for `pa4` at commit
`069979baac919b96af501b6ca4a34ce787a9b77c`:

| Workflow     | Run                                                                                   | Last reported status                                      |
| ------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Quality #130 | [46895940726](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46895940726) | PASS (37 s)                                               |
| Sandbox #92  | [46895940713](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46895940713) | PASS (3 min 25 s)                                         |
| Eval #31     | [46895941014](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46895941014) | In progress at last observation; see run for final result |

The earlier [completed real-model Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46876446174)
records the measured quality at checker commit `5b90cb6`; it is not the result of Eval #31.
If the tag is updated for a documentation revision, the table continues to identify
the exact commit on which these three runs executed.

## Limitations

Three full repeats, an enforced RED→GREEN history, assigned red-team execution and
comprehensive public acceptance are not complete. Private held-out results and actual
billing are unavailable. The complete official evaluation and the partial attempt remain
separate. Guardrail history mixes several parts. Full independent QA may produce fixes
and a later release; neither the dataset nor uncertain quota was reset to obtain a pass.
