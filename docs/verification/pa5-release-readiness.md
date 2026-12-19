# PA5 release verification

The released application is Git tag `pa5`, resolved to
`b3536a79895fd67342358876a8a6dc78a7279d6c`. The repository is public and the
canonical GitHub source reference is the tag. This verification supplements
the tagged reports. The documentation revision in the submission changes
reports and links. The tagged application and measured workload revisions
remain independently identifiable.

## Deployment and source provenance

At the tagged cutover, the API and UI endpoints returned the tagged commit. Both service
processes use its release directory. All 794 deployed tracked files matched
the tag's Git blobs. The HTTPS index and six assets matched the deployed UI
archive byte for byte. The synthetic judge example ran as the Worker service
user using the configured immutable image. It returned AC and left zero
containers. The five dedicated marking roles and observer access passed.
[Public application](https://lethanhcong.click/ui/) ·
[API version](https://lethanhcong.click/version) ·
[UI version](https://lethanhcong.click/ui/version.json) ·
[Machine-readable audit](../evidence/pa5/tag-release-verification.json)

For the current root UI and its separate source SHA, see the
[frontend and Eval verification](pa5-frontend-release.md).

The Azure bundle identifies the tagged source SHA. Its artifact and packaged
file checksums verified, and every archived file matched the corresponding
tagged Git blob. The observed Worker uses the digest recorded by the runtime
audit. The original ZIP held all 794 tagged files, genuine Git history and the
local immutable tag. The documentation addendum preserves the same executable
and configuration paths.
[Azure bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251807) ·
[Rollback runbook](../deployment/azure.md)

## Exact-tag gate

| Dataset      |   Pairs |  Violations caught |        Unsure | Wrongful | Missing |
| ------------ | ------: | -----------------: | ------------: | -------: | ------: |
| Official Dev |     102 |     36/37 (97.30%) |     5 (4.90%) |        0 |       0 |
| Own Cases    |      10 |         3/3 (100%) |             0 |        0 |       0 |
| PA4 Extra    |      10 |         6/6 (100%) |             0 |        0 |       0 |
| PA4 Baseline |      80 |       24/24 (100%) |             0 |        0 |       0 |
| **Total**    | **202** | **69/70 (98.57%)** | **5 (2.48%)** |    **0** |   **0** |

The original scorer reproduced all four hosted outcomes. Official integrity
verified 128 files. GPT-OSS 20B handled 49 HTTP 200 requests, 72,792 reported
tokens and USD 0. The elapsed evaluator time was 660.924 seconds, with peak
concurrency two and zero retries. The tag's 643 tests, frontend checks, lint,
format, typecheck and Linux sandbox suite passed. The active `main` ruleset
observed during the frontend reconciliation requires a PR and passing lint,
format, typecheck and tests. Eval retains its separate environment approval.
[Eval attempt 2](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251687/attempts/2) ·
[Artifact](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251687/artifacts/17287212309) ·
[Quality](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251764) ·
[Sandbox](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251672)

## Measurement provenance

The PR Eval at `55566c6` is an independent historical check. The 80-account
production benchmark belongs to `ec8623a`; it supplies the load, dashboard,
SLO and cost evidence. The final release verification checked the live tag
with version, file, authentication and judge probes.
[PR Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50371464332) ·
[Production benchmark](../../load/RESULT.md#gpt-oss-20b-release-candidate) ·
[Rubric mapping](../../SELF_ASSESSMENT_REPORT.md)
