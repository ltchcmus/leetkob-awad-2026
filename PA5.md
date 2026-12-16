# LeeTKOB PA5

LeeTKOB judges C++ submissions in isolated containers, routes eligible constraints
through hard rules and a guarded semantic checker, and publishes marks after TA review.
The existing public service is at [lethanhcong.click/ui](https://lethanhcong.click/ui/).
The [version endpoint](https://lethanhcong.click/version) identifies the active release.
PA5 production acceptance requires that endpoint and the frontend to identify `pa5`.

## Publishing and appeals

The student submission view follows pending judge jobs automatically. Results and
deductions are visible to the owning student after Publish, together with TA evidence
and reasons where the publication snapshot contains them. The student can appeal a
confirmed deduction once within seven days. An assigned TA accepts or rejects with a
reason. The accepted deduction drops out of the effective mark and Publish replays
continue to return the original receipt. See FAQ-02, FAQ-03, FAQ-08 and FAQ-11–14.
[Product FAQ](docs/FAQ.md) · [Appeals contract](docs/contract/appeals-proposal.md)

## Operations and load

The browser's Operations view reads metrics and traces with a dedicated read-only
credential. The SLO is **95% of submissions receive a judge result within 60 seconds**
of server receipt. The rolling 15-minute window excludes submissions less than one
minute old. A breach and recovery are recorded by the API's 30-second monitor. A
window without eligible samples does not create a transition. The trace uses the
opaque submission ID across API admission, queue attempts, the worker and model
accounting. [Metrics and access](docs/verification/pa5-operations.md)

```sh
docker build -t leetkob-load:pa5 load
docker run --rm --read-only --cap-drop ALL --env-file /private/load.env leetkob-load:pa5
```

The runner requires an approved HTTPS origin, a fresh synthetic lab, 80 distinct
enrolled accounts, and read-only metrics access. It emits JSON without credentials.
[Load setup and evidence status](load/RESULT.md)

## Deployment and rollback

Use the exact-SHA [release bundle workflow](.github/workflows/azure-release-bundle.yml)
and the existing [Azure runbook](docs/deployment/azure.md). Keep environment files
under `/etc/leetkob`, outside Git, and the SQLite database under `/var/lib/leetkob`.
Staging uses separate storage and credentials. Rehearse backup, migration, service
switch and rollback there. Prevent an older writer from publishing into a database
whose newer release expects deduction details. Preserve accepted writes and inspect
the release and schema before any restore. Version proof includes the live API and
frontend SHA and worker process release directory.

## Incident and release evidence

[CI release formatting incident](docs/postmortem/2026-12-02-pa4-format.md) records a
real failure and corrective commit. This incident was detected through CI rather than
the judge SLO. Recordings, the load saturation evidence, live alert evidence, marking
accounts and `pa5` tag verification require the witnessed release run. The PA4 tag
and existing public release remain separate from this development branch.
