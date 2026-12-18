# LeeTKOB PA5

LeeTKOB judges C++ submissions in isolated containers, routes eligible constraints
through hard rules and a guarded semantic checker, and publishes marks after TA review.
Open the [public application](https://lethanhcong.click/ui/). The
[API version](https://lethanhcong.click/version) and
[UI version](https://lethanhcong.click/ui/version.json) identify the active
release. Compare both with [the PA5 tag](https://github.com/ltchcmus/leetkob-awad-2026/tree/pa5)
after the tag has been published.

## Publishing and appeals

The student submission view follows pending judge jobs automatically. Results and
deductions are visible to the owning student after Publish, together with TA evidence
and reasons where the publication snapshot contains them. The student can appeal a
confirmed deduction once within seven days. An assigned TA accepts or rejects with a
reason. The accepted deduction drops out of the effective mark and Publish replays
continue to return the original receipt. The rejected decision is final. The public
walkthrough accepts a separate appeal on another deduction. See FAQ-02, FAQ-03,
FAQ-08 and FAQ-11–14.
[Product FAQ](docs/FAQ.md) · [Appeals contract](docs/contract/appeals-proposal.md)

The production browser smoke logged in as a student and submitted through the
UI. It displayed the queued receipt and then AC in 3.763 seconds in the same
page. [Live browser result](docs/evidence/pa5/student-browser.json)

The five-role follow-up confirmed the early appeal refusal, TA review gate,
cross-account refusal and rejection of a reopen under FAQ-14. A distinct
accepted appeal changed the grade from 5 to 7. A fresh cookie login read the
same grade and both decisions with the deciding actor, timestamp and reason.
The frontend regression holds the requested route until the cookie identity
is resolved. [Public walkthrough results](docs/evidence/pa5/quota-wait-walkthrough.json)

[Marking walkthrough](docs/verification/pa5-walkthrough.md). Use the dedicated
accounts delivered in the private submission access notes. Record the six steps in
one continuous session on the public URL after tagging. The video link is pending.

## Operations and load

The browser's Operations view reads metrics and traces with a dedicated read-only
credential. The SLO is **95% of submissions receive a judge result within 60 seconds**
of server receipt. The rolling 15-minute window excludes submissions less than one
minute old. A breach and recovery are recorded by the API's 30-second monitor. A
window without eligible samples does not create a transition. The trace uses the
opaque submission ID across API admission, queue attempts, the worker and model
accounting. The public 17 December acceptance window fired the alert at 01:57:05
ICT with one of two eligible jobs in target. The evidence includes both receipt
and judge timestamps. [Alert history](docs/evidence/pa5/public-slo.json) · [Metrics and access](docs/verification/pa5-operations.md)

```sh
docker build -t leetkob-load:pa5 load
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 64 --env-file /private/load.env leetkob-load:pa5
```

The runner requires an approved HTTPS origin, a fresh synthetic lab, 80 distinct
enrolled accounts, and read-only metrics access. It emits JSON without credentials.
The GPT-OSS 20B candidate handled an 80-account burst in 23 ms of admissions
and returned 80 AC in 252.695 s with no duplicates or HTTP 5xx. The SLO alert
fired during the run. [Load report](load/RESULT.md#gpt-oss-20b-release-candidate) · [Real-model load follow-up](docs/verification/pa5-real-model-load.md)

Two traces from the GPT-OSS 20B production burst show admission through final
verdict, including settled model usage. One model request ran immediately and
one resumed after the durable quota wait.
[Production traces](docs/evidence/pa5/gpt-oss-20b-live-traces.json)

## Deployment and rollback

Use the exact-SHA [release bundle workflow](.github/workflows/azure-release-bundle.yml)
and the existing [Azure runbook](docs/deployment/azure.md). Keep environment files
under `/etc/leetkob`, outside Git, and the SQLite database under `/var/lib/leetkob`.
Local and staging runs use separate storage and credentials. Production runs Node
24.11.0, Caddy, a separate API and Worker, and an immutable Linux judge image.
The 19 December cutover to GPT-OSS 20B verified five marking logins, read-only
operations access, and the existing appeal decisions after a fresh browser login.
The two-submission Euclid pilot reached AC twice and correctly identified both
divisor scans as semantic violations, with exact citations and USD 0 settled.
[Cutover, access and pilot evidence](docs/evidence/pa5/gpt-oss-20b-cutover-and-pilot.json)
The cutover verified a SQLite backup, rehearsed the migration and previous-release
startup against a copy, then verified schema and record counts after switching.
The 17 December reliability release enabled WAL after the backup. Preserve accepted
writes and inspect the release and schema before a restore. Version proof includes
the live API and frontend SHA and the worker process release directory.

## Incident and release evidence

[PA5 SQLite contention incident](docs/postmortem/2026-12-17-pa5-sqlite-contention.md)
records the first public load failure, the lock probe, the corrective change and
the retest. The older PA4 release history is documented separately.

The deployed reservation retest at `9784836` passed lint, format, typecheck,
588 backend tests and the frontend job. The Linux Sandbox run verified the
network-isolated MODEL_OFF checker, 104 sandbox checks including M1–M9 and
zero leftover labeled containers. The hosted judge image was built in that
run. The production worker uses its own pinned Linux image with the same
judge source and policy. The 80-account burst completed 26 real Groq calls
and persisted all 80 checker sets within the production quota.
[Quality](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49987280049) · [Sandbox](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49987280109) · [Production load](load/RESULT.md)

Protected Eval passed all four datasets at `cc97d5b` with GPT-OSS 20B.
The run produced all 202 predictions with no wrongful deductions, 69/70
violation recall and 4/202 unsure. The scheduler completed in 12:02.341
with 49 real requests and no 429 responses. This result belongs to that
source revision. The subsequent Euclid refinement needs its own exact-SHA
release Eval. PA4 and earlier PA5 attempts retain their original evidence.
[Successful Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50350631013)
· [Prior baseline](docs/evidence/pa5/final-eval-baseline.json)

The next hosted Eval at `762b7c7` caught all 70 violations but failed the
Official Dev gate on one wrongful cleanup verdict. It scored all 202 pairs in
12:23.207. The follow-up guard removed the wrongful deduction in an offline
replay and preserved all 70 caught violations. Fresh hosted results will
establish the outcome for the follow-up candidate.
[Failed hosted Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50360604259) ·
[Cleanup follow-up](docs/verification/pa5-semantic-remediation.md#cleanup-evidence-follow-up)

The semantic follow-up tested two independent search fixtures with real
Groq. The midpoint-based search passed, the unit-step scan violated the
constraint, and every citation matched its original line. The focused
smoke was followed by three successful real-model pilot accounts and
the load using the ten remaining daily calls. [Focused smoke](docs/evidence/pa5/quota-wait-semantic-smoke.json) · [Load and quota report](load/RESULT.md#with-durable-semantic-deferral)

[PA5 readiness and saved Eval diagnosis](docs/verification/pa5-release-readiness.md)
· [Semantic remediation and next Eval criteria](docs/verification/pa5-semantic-remediation.md)

## Final protected evaluation

The final checker at `55566c69c8a6dfbe83f57c2f45b5ef5e244398f9` passed all four
datasets. It scored 202 predictions, detected 69 of 70 violations, returned six
unsure verdicts and made zero wrongful deductions. GPT-OSS 20B used 74,907 tokens
across 49 calls at USD 0. The evaluator completed in 11:31.595. Subsequent
release commits record evidence and correct test typing. They preserve the
evaluated checker and evaluation inputs.
[Final Eval](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50371464332) ·
[Artifact](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50371464332/artifacts/17259758639)
