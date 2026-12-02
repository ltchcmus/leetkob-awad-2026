# PA4 finalization evidence

## Submission assessment

The evidence-based [submission assessment](../../SELF_ASSESSMENT_REPORT.md) is
**71/100**. The separate [planning target](pa4-score-target.md) remains 99/100.
Scores reflect incomplete repeatability/gate history and no completed red-team report.

Integrated starting baseline: `7f07e6cbdfd2a3488e682aaeb51e68c1f30b1d19`.
Frozen checker/evaluation commit: `5b90cb6e714cc3ccabe216f90425a5fdcfb30ecc`.
Checker source tree: `4fb5735abc7cf7030eef996df76f998f9efb3201`.
Final integration/package commits are recorded separately after documentation closes.

## Extended pilot

The exact [selection manifest](../../test/fixtures/pa4-finalization-pilot.json)
contains 209 selected scenarios, with explicit names where a suite is filtered.
It includes positive controls, negative controls, previous defects and failure paths.

| Category                    | Selected |    PASS |  FAIL | Selected SKIP | BLOCKED |
| --------------------------- | -------: | ------: | ----: | ------------: | ------: |
| Sandbox                     |       28 |      28 |     0 |             0 |       0 |
| Hard rules                  |       40 |      40 |     0 |             0 |       0 |
| CLI/evaluation              |       31 |      31 |     0 |             0 |       0 |
| Model guards/ownership      |       34 |      34 |     0 |             0 |       0 |
| Authentication/API          |       20 |      20 |     0 |             0 |       0 |
| Queue/accounting            |       20 |      20 |     0 |             0 |       0 |
| Human Gate/privacy          |       21 |      21 |     0 |             0 |       0 |
| Frontend                    |       10 |      10 |     0 |             0 |       0 |
| Worker pipeline integration |        5 |       5 |     0 |             0 |       0 |
| **Total**                   |  **209** | **209** | **0** |         **0** |   **0** |

Raw results are in [pilot evidence](../../runs/pa4-finalization/pilot).
The final pilot ran at `6c8ebf6`; the only subsequent changes at frozen `5b90cb6`
were the Eval checkout reference and AI log. No tested runtime/test implementation
changed. Four unselected frontend cases are excluded from selected SKIP/PASS counts.
Worker pipeline tests use fake adapters and are not public browser E2E claims.

The selected real-SQLite/HTTP Human Gate fixture measured 115 persisted verdicts:
100 passes, 10 violations and 5 unsure. Exactly 10 server-sampled passes plus all
15 non-passes produced 25 mandatory reviews; 90 passes remained unsampled. These
are controlled synthetic measurements, not production cohort statistics. Mandatory
review count is 78.26% lower than reviewing all 115, while unsampled false passes
remain a residual risk. Actual TA minutes and their correctness are not measured.

Reproduce with Node 24.11.0 and installed dependencies:

```sh
node scripts/pa4-finalization-pilot.ts offline
node scripts/pa4-finalization-pilot.ts frontend
SANDBOX_RUN_ATTACKS=1 SANDBOX_JUDGE_IMAGE=<approved-immutable-manifest> node scripts/pa4-finalization-pilot.ts sandbox
```

Run Sandbox serially on Linux Docker/cgroup v2. M1–M9 and both original negative
resource controls passed. No labeled Sandbox containers remained. Five guard
mutations also passed their baseline/assertion-failure/restored triples; see
[mutation evidence](../../runs/pa4-finalization/mutations). They use fake models,
no network and no permanent mutation of repository files.

## Evaluation and required gate

[Verification PR #36](https://github.com/ltchcmus/leetkob-awad-2026/pull/36) targets
protected main only to observe the genuine required gate. No main merge is authorized.
Main retains required `real-model`, offline checks and code-owner approval.
[Fresh Eval run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46876446174)
checks out the exact reviewed head, generates predictions and runs the original scorer.
It completed successfully: 102 official pairs, zero wrongful deductions, 100% recall,
1.96% unsure, and all 100 own pairs passing. Raw predictions and all four scorer
reports are in [CI evidence](../../runs/pa4-finalization/ci-eval). Total measured usage
was 78,578 tokens and 49 calls; reference Developer cost is USD 0.0308506, free-tier
estimate USD 0, actual billing unavailable. The local repeat stopped at 94 pairs;
it is not a second full run. No third run was completed.

The owner confirms free Groq access and reports 1000 RPD/200000 TPD. Public free
limits are 30 RPM/1000 RPD/8000 TPM/200000 TPD; previous response headers confirmed
RPD/TPM. Private remaining daily usage has not been independently observed.
Application caps are 20 RPM/200 RPD, 150 calls/180000 tokens per lab, concurrency 1,
one attempt, 2048 output tokens, 30-second deadline and USD 0. No key rotation,
paid billing, quota reset or uncertain-usage refund is permitted.

One full CI run is reused as official repeat 1 when eligible. Two official-only
repeats avoid repeating auxiliary own-case inference. Comparison explicitly verifies
the same SHA, source tree, official data digest and configuration while retaining
all individual provenance. Official and own outputs remain separate.

## Marking rehearsal

Actual `marking-pa4.env` is outside the repository and must be attached separately,
never inside the ZIP. It currently uses an existing authorized credential, not a
newly provisioned dedicated revocable marking key. Provision a dedicated credential
without increasing account quota before final delivery, and revoke it after marking.

[Offline Docker evidence](../../runs/pa4-finalization/marking-offline) records exit 0,
102 pairs and 1281 ms, network none, non-root image, read-only filesystem and limits.
The original scorer exits 1 because semantic pairs are model-off: zero wrongful,
40.54% recall and 46.08% unsure. This is valid offline output, not model-on quality PASS.

An internal Docker network and a CONNECT proxy permit only `api.groq.com:443`.
Direct external egress was blocked, a different host was denied and a TLS-validated
Groq root request returned HTTP 200. No inference or credential was needed for these
connectivity controls. [Actual model-on rehearsal](../../runs/pa4-finalization/marking-model-on) completed:
two HTTP 200 responses, expected semantic verdicts, exact evidence, 3062 ms total. The lecturer's unseen held-out data was never accessed.

## Production preparation

SSH used strict known-host verification and the existing authorized key without
reading or printing it. API, Worker and Caddy were healthy; the old deployment
reported `5c0fba132a24ce1e4ce66a560c45c61f36c36df2`.
Existing host has Linux Docker/cgroup v2, Node 24.11.0 and about 25 GB free disk.

[Backup evidence](../../runs/pa4-finalization/backup.json) describes a consistent
private online SQLite backup, integrity `ok`, protected directory 0700. Config and
previous static assets were retained privately on the host, never downloaded or packaged.
[Migration rehearsal](../../runs/pa4-finalization/migration-rehearsal.json) upgraded
only the backup copy through migration 011, preserving original users, labs,
submissions, verdicts, reservations, dispatches and reconciliation audit values.

Frozen backend/Worker source, frontend and judge built successfully in the staged
release directory. The built host judge manifest is
`leetkob-judge@sha256:b1f15bd8b75a6dcd9f151f9f74eb7274015c707a8fac1c2e4005a6d8f05c2a39`.
[Production cutover](../../runs/pa4-finalization/deployment.json) completed at
2026-12-02T13:17:10Z. Backend and frontend match 5b90cb6, services are active,
migration 011 and database quick-check passed. The private cutover backup is
`/var/backups/leetkob/pa4-cutover-20261202T131704Z`.
See the [rollback procedure](pa4-deployment.md).

Production keeps declared order Groq → Gemini → NVIDIA. Owner-approved fallback
application TPD cap is 1000 each. Gemini/NVIDIA provider account limits remain unknown:
keep them ineligible/fail-closed until verified. Do not label that internal cap as
provider quota. Existing uncertain usage remains charged and unchanged. Groq TPD uses
the owner-confirmed free ceiling and conservative application admission.

## Submission and independent QA

The submission archive contains tracked source/reports/evidence and reachable
Git history in `.git`, with a clean credential-free config. Exclude environment/key
files, worktree metadata, local logs/reflogs, caches and databases. The submitted commit is identified by the pa4 tag. Record archive SHA256 and candidate SHA, verify every ZIP entry
can be read, scan history and archive, and regenerate after final QA/tag creation.

The [full QA runbook](pa4-final-qa.md) remains executable. Independent QA must certify
the extended 640-distinct-behavior target; registration counts do not establish it.
Red-team target assignment is still unverified/unavailable in accessible project
sources; no target has been independently chosen or attacked. Final tag CI and
Classroom submission are explicitly pending, not performed automatically.
