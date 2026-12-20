# PA5 release verification

The GitHub tag `pa5`, Azure API and Worker, and public UI all resolve to
`286b59ce384e991f43d25dd1f815b9429561d730`. The submission documentation was
updated separately so the release, source bundle and evaluated commit remain
identical. [GitHub release](https://github.com/ltchcmus/leetkob-awad-2026/releases/tag/pa5)

## Deployment and access

The Azure cutover matched 820 tracked files with Git and 23 public UI files
with the frontend build. Both service processes use the tagged release
directory. The production judge smoke returned AC, and cleanup left zero
containers. All five marking logins worked and the independent observer
could read Operations. The SQLite backup passed integrity checks. The cutover
preserved existing application records and verified compatibility with the
previous production version, `52aef224e2ca02913daeaf4d402cf863a19d4f99`.
[Application](https://lethanhcong.click/) · [API version](https://lethanhcong.click/version) ·
[UI version](https://lethanhcong.click/ui/version.json) ·
[Azure release bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716079) ·
[Rollback runbook](../deployment/azure.md)

## Exact-tag tests and evaluation

| Dataset      | Predictions | Violations caught |        Unsure | Wrongful deductions | Result   |
| ------------ | ----------: | ----------------: | ------------: | ------------------: | -------- |
| Official Dev |     102/102 |             37/37 |             3 |                   0 | PASS     |
| Own Cases    |       10/10 |               3/3 |             0 |                   0 | PASS     |
| PA4 Extra    |       10/10 |               6/6 |             0 |                   0 | PASS     |
| PA4 Baseline |       80/80 |             24/24 |             0 |                   0 | PASS     |
| **Total**    | **202/202** |  **70/70 (100%)** | **3 (1.49%)** |               **0** | **PASS** |

The original scorer reproduced each result offline from the downloaded
artifact. The official data integrity check verified 128 files. Groq GPT-OSS
20B returned 49 HTTP 200 responses in **11:36.044** evaluator elapsed time,
with peak concurrency two and zero retries. Provider logs reported 62,657
input and 8,985 output tokens, totaling **71,642**. The usage and verified-free
pricing records show **USD 0**. The schema and evidence guards accounted for
the three unsure predictions. Quality passed 649 backend tests and frontend
checks. Linux Sandbox passed 104 tests, including M1–M9, with zero residual
containers. [Full Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716098) ·
[Eval artifact](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716098/artifacts/17357491663) ·
[Quality](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716103) ·
[Sandbox](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716060) ·
[Evidence manifest](../evidence/pa5/final-release-286b59c.json)

## Evidence provenance

The 80-account public load result belongs to `ec8623af28dc01124206747f678b0cd718d638ee`.
The earlier Eval at `b3536a79895fd67342358876a8a6dc78a7279d6c` and its deployment
audit remain historical evidence. The team walkthrough is 8:26 and was
published before the final tag update. The team confirmed that the lecturer
accepted the existing recording after the retag.
[Load results](../../load/RESULT.md#gpt-oss-20b-release-candidate) ·
[Historical release audit](../evidence/pa5/tag-release-verification.json) ·
[Team walkthrough](https://youtu.be/QL2L4PFurwY) ·
[Rubric mapping](../../SELF_ASSESSMENT_REPORT.md)
