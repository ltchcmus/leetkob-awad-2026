# PA5 local validation on 16 December 2026

Feature commit `cbaf68a42134cdbe5dd66a53174b8bee1881c922`. The only subsequent
runtime correction restores the API startup banner prefix in `src/server.ts`.
The retest retained the feature commit plus that correction. Node 24.11.0,
Docker Linux with cgroup v2, disposable SQLite and synthetic identities.

| Check                        | Result                                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Official data                | All 128 original files verified.                                                                                                                                                                                                     |
| Backend                      | Initial `npm test` 581/583. Startup test expected `LeeTKOB demo listening on` and did not recognize the renamed banner. After restoring the prefix, focused startup 4/4 and full backend 583/583. Lint, format and typecheck passed. |
| Frontend                     | Lint, format, typecheck and build passed. Vitest 43/43.                                                                                                                                                                              |
| Docker checker, network none | Checker exit 0, 102 pairs, no missing pairs. Original scorer exit 1: zero wrongful, 40.54% recall, 46.08% unsure. Semantic quality acceptance requires a separate real-model run.                                                    |
| Docker Sandbox, initial      | 103/104 and zero leftover containers. M1–M9 passed. One official sort-merge HTTP walkthrough returned TLE where it expected AC.                                                                                                      |
| Focused sort-merge retest    | 1/1 PASS on the same judge image and unchanged constraints, with competing local builds stopped. Root cause of the intermittent TLE is unconfirmed.                                                                                  |
| HTTPS load pilot             | 2/2 admitted and finalized AC, zero duplicate submissions, zero 5xx and zero model calls. Two queues, judges and checker results traced across the actual worker process.                                                            |

The complete serial Sandbox retest passed **104/104** with M1–M9 and the official
sort-merge walkthrough. Docker reported zero leftover sandbox containers.

The five offline guard mutations also passed: schema, evidence, timeout, budget
and deduction. Each baseline passed, each mutant hit a failing assertion and
each restored guard passed again. The mutation tool did not modify tracked source.

Local judge manifest:
`leetkob-judge@sha256:1369b028eebae266ccde9a4db7b9ed9732edf63a20caff71cbbf1b354fc0ce83`.
The manifest resolved to the exact locally built image.

Loopback run `36cb2ce8-d623-4cd6-b4f6-afc85e91e4b9` dispatched between
21:43:58.871 and 21:43:58.874 UTC+07:00. TA roster verification matched both
receipts. Each trace included HTTP response, claim, compile, run, judge storage,
hard rules and verdict storage. The client used a temporary trusted test certificate
and no production credentials. This was a host invocation of the load client.
The load image separately built and refused an unconfigured run in a no-network
container.

The VPS was checked read-only. It had 2 vCPU, about 887 MiB visible RAM and
Linux Docker with cgroup v2. The live service remained on the earlier PA4 runtime.
Public staging load and alert evidence, real-model evaluation and an approved
production migration and rollback rehearsal are required before release claims.

## Five-role loopback walkthrough, 17 December 2026

Two distinct synthetic students submitted through the HTTP API. Both progressed
from queued to AC through the real Docker worker. The alternate TA received 404
for the review queue, Publish and appeal decision. Early and cross-student appeal
requests received 404, and Publish with pending reviews received 409. The own TA
published after completing reviews. The two students saw 10 and 5 points. A
rejected appeal showed its reason and returned 409 on a conflicting later
decision. Accepting the other appeal changed the effective grade to 7 while the
original remained 5. The Publish receipt replayed identically and both decision
records survived opening a new SQLite connection. The pilot used hard rules and
MODEL_OFF, with zero real model calls. Public walkthrough remains outstanding.
