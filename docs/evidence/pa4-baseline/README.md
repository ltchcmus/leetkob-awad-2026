# PA4 baseline verification

## Baseline and release references

The PA4 baseline is `0b0763bd0b43ed95ead84aacdd2287cd113241d9`, verified against
`origin/main` and the peeled remote `pa3` tag. The published PA2 tag resolves to
`1c194cd2568397c474c63c346e1cde99af06ec59`. The older local PA2 tag resolves to
`2f6e78548c74c026c6096496b2723e351a1ca6d1`. Use the published remote reference
for release evidence. The post-submission PA3 addendum links the actual tag runs.

## Offline and model-off checks

Node 24.11.0. Baseline `npm test` passed 186/186. After the changes, lint,
formatting and type checking passed. [Offline run](pa4-final-test.txt) passed
197/197 with zero skips. `npm audit --omit=dev --json` reported zero findings
for both repository and frontend production lockfiles.

```sh
npm ci --ignore-scripts
npm run lint
npm run format:check
npm run typecheck
npm test
node test/eval-cases/verify-official.ts datasets/official-dev
MODEL_OFF=1 node src/checker/cli.ts --data datasets/official-dev --predictions /tmp/pa4-off.jsonl
node datasets/official-dev/eval.mjs --data datasets/official-dev --predictions /tmp/pa4-off.jsonl
```

The manifest verified all 128 official files. The committed model-off outputs
come from the checker and the original evaluator. Exit 1 is a valid result with
metrics below the evaluator thresholds.

| Dataset                  | Pairs | Wrongful | Violations caught | Unsure | Missing | Scorer exit |
| ------------------------ | ----: | -------: | ----------------: | -----: | ------: | ----------: |
| Official dev             |   102 |        0 |             15/37 |     47 |       0 |           1 |
| New own dataset          |    80 |        0 |             24/24 |      0 |       0 |           0 |
| Original own cases       |    10 |        0 |               1/3 |      5 |       0 |           1 |
| Additional PA3 own cases |    10 |        0 |               1/6 |      6 |       0 |           1 |

These outputs provide no PA4 real-model, held-out or repeated-run scores. The
100 own pairs comprise 30 C++ solutions over three separate input folders. Label
review by a teammate is pending. The new four problems exercise recursive folds,
loops, aliases and standard algorithms with independent observed constraints.

## Guardrails and admission

The [new admission tests](../../../test/pa4-admission.test.ts) preserve real red
evidence in [the initial run](pa4-admission-red.txt) and
[the queue regression](pa4-backpressure-red.txt). The queue caps outstanding
work at 8 per student, 128 per lab and 512 overall. A full queue returns RFC 9457
status 429 with Retry-After. Idempotent receipt replay remains available.

[Mutation results](pa4-mutations.txt) record five separate offline checks in
temporary copies of the existing fake-model suite. Each guard passed before
mutation, failed an assertion while weakened, and passed after restoration.
The targets were verdict schema, original evidence text, the model deadline,
lab dispatch budget and attempted deduction fields. The normal command is
`node --test --test-reporter=spec test/model-guards.test.ts`. Ledger tests cover
daily tokens across labs, uncertain usage, replay and settlement. Optional
provider TPD values are an additive migration. Existing operator policy rows
need explicit `tokensPerDay` values before they enforce a daily token limit.

## Remaining release evidence

The local Docker daemon reports cgroup v1. The hosted workflow uses cgroup v2
and runs real M1–M9, recovery and the 30 benign own solutions. The historical
MLE versus RE distinction depends on positive kernel evidence, as implemented
in the PA3 supervisor. An isolated passing run confirms observed enforcement
for its run only. Intermittent failure frequency still needs repeat measurements.
The sandbox and CLI expansion targets of 100 independent scenarios each have
not been met.

The real Eval job requires a protected `pa4-eval` GitHub environment with
maintainer review, environment-scoped Groq secret and approved budget variables.
Only after confirming the account's quotas and the exact code revision should an
operator set `PA4_EVAL_PROFILE_APPROVED=true`. The check currently fails at that
configuration gate. Fork jobs fail before checkout or access to the protected
environment. Main currently requires lint, format, typecheck and tests with one
independent review. An authorized maintainer must activate the Eval check and
code-owner review. The candidate can support product work on integration while
checker scoring, the public PA4 human gate and final release remain pending.

No assigned red-team target was present in the supplied assignment evidence.
Third-party execution and notifications remain unstarted.
