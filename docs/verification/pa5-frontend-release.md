# PA5 frontend verification history

The table below records an earlier frontend rollout. The final API, Worker and
UI now use the same tag. [Final release verification](pa5-release-readiness.md)

| Reference                                         | Source SHA                                 | Evidence                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Earlier tagged release, API, Worker and Full Eval | `b3536a79895fd67342358876a8a6dc78a7279d6c` | [Source commit](https://github.com/ltchcmus/leetkob-awad-2026/tree/b3536a79895fd67342358876a8a6dc78a7279d6c) · [Azure bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251807) · [Full Eval attempt 2](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251687/attempts/2) |
| Merged frontend refresh, PR #53                   | `1b15a21e92c077a7342f9b699f67508c21881291` | [Hosted Quality and frontend build](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50462628874) · [Hosted Sandbox](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50462628930)                                                                                                           |
| Earlier frontend with Connect form adjustment     | `99aa5d56aa48080c67b5ed6cc36003cbf85a629a` | [Source commit](https://github.com/ltchcmus/leetkob-awad-2026/tree/99aa5d56aa48080c67b5ed6cc36003cbf85a629a)                                                                                                                                                                                                     |

The static rollout matched all 22 frontend assets to its build and left the API
and Worker processes in place. The Connect browser check confirmed consistent
field sizing and removal of the demo tip. The same UI source passed 48 frontend
tests and a production build under Node 24.11.0. The public UI is served at `/`
and the API console is served at `/api-console/`. The version endpoints expose
the separate deployed SHAs. The tagged Azure bundle remains the rollback
reference for the original aligned release.

## Evaluation evidence reuse

Git ancestry and the file diff from the evaluated tag to the live frontend SHA
show changes in `frontend/` and reporting documents. The frontend API client
retains its request paths and methods, and its dependency changes are isolated
to the frontend package. Server and Worker source, semantic checker, LLM prompts
and guardrails, model configuration, quota scheduler, evaluation workflows and
scripts, datasets, root dependencies, deployment configuration, and sandbox
implementation have identical Git content across those commits.

From the repository root, the following check exits zero. The exclusions cover
the frontend and the reporting paths examined in the complete name-status diff.

```sh
git diff --name-status b3536a7 99aa5d56aa48080c67b5ed6cc36003cbf85a629a
git diff --exit-code b3536a7 99aa5d56aa48080c67b5ed6cc36003cbf85a629a -- . \
  ':(exclude)frontend/**' ':(exclude)docs/**' ':(exclude)AI-LOG.md' \
  ':(exclude)PA5.md' ':(exclude)SELF_ASSESSMENT_REPORT.md' ':(exclude)load/RESULT.md'
```

The team reused the successful tag Eval as evidence for the unchanged semantic
pipeline. The run passed all four datasets with 69/70 violations caught
(98.57%), 5/202 unsure (2.48%), zero wrongful deductions, and all 202 predictions
present. It verified 128 official files in 11:00.924 and used 49 requests,
72,792 reported tokens, and USD 0 on Groq Free. The separate frontend checks
verify the changed code and conserve the team's free-tier request and token
quota. The historical Full Eval belongs to `b3536a7`. The final release has its
own successful Eval at `286b59c`.
[Full Eval attempt 2](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251687/attempts/2) ·
[Exact-tag audit](../evidence/pa5/tag-release-verification.json) ·
[Historical 80-account benchmark](../../load/RESULT.md#gpt-oss-20b-release-candidate)
