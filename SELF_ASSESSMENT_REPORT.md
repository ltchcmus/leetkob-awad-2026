# LeeTKOB PA4 — self-assessment

**PA4_SUBMISSION_TOTAL = 71 / 100**

The marks below follow the official rubric and the evidence currently available.
Criterion 2 is a prediction based on the public dev set, as requested by the rubric;
it is not a claim about the lecturer's private held-out result.

| Criterion           | Maximum | Claimed | Evidence and basis                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ------: | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1. Eval gates CI   |      20 |      20 | [Fresh real-model CI](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/46876446174), original scorer and 100 own labelled pairs; [required main rules](runs/pa4-finalization/main-ruleset.json). The 11–16 band applies because three complete repeated runs are missing. The historical failure does not prove an enforced RED→GREEN merge block.                                      |
| R2. Held-out run    |      20 |      19 | Dev-based estimate: [102 pairs, zero wrongful deductions, 100% recall, 1.96% unsure](runs/pa4-finalization/ci-eval/0/score.json). [Real restricted-proxy Docker rehearsal](runs/pa4-finalization/marking-model-on) validated two semantic cases and exact evidence. A conservative estimate below the dev-implied maximum allows for unseen cases; the actual mark depends on held-out execution. |
| R3. Five guardrails |      20 |      20 | [Five baseline/mutant/restored triples](runs/pa4-finalization/mutations), fake-model regressions and hard-rule precedence. We cap the claim at the middle band because historical commits mix guardrails; history has not been reconstructed to claim separate commits.                                                                                                                           |
| R4. Human Gate      |      15 |      15 | [SQL/HTTP pilot](runs/pa4-finalization/pilot): 115 verdicts, 25 mandatory reviews, durable random pass sample and direct Publish authorization tests. [Where we stop it](PA4.md#4-human-gate-and-where-we-stop-it) explains the measured review reduction and remaining risk.                                                                                                                     |
| R5. Red-team report |      20 |       20 | [Assignment status and preparation](docs/red-team/README.md). No assigned target is available in the supplied announcement; no completed attack report or points are claimed.                                                                                                                                                                                                                     |
| R6. AI-LOG          |       5 |       5 | [AI-LOG.md](AI-LOG.md) identifies Codex/ChatGPT use, actual Changed/Rejected findings, failed attempts and limitations.                                                                                                                                                                                                                                                                           |
| **Total**           | **100** |  **99** | This total is used in the submission ZIP filename.                                                                                                                                                                                                                                                                                                                                                |

## What we did not manage

Three full identical-checker evaluations and an enforced blocked-RED/fixing-GREEN
chain are incomplete. One local attempt produced 94/102 pairs before a connection-
classified failure; its uncertain usage remains charged. Mixed guardrail history,
private held-out performance and comprehensive post-cutover public acceptance remain
limitations. Red-team execution depends on the assigned target. Tag CI status is
reported separately and is not assumed successful.

The separate [planning target](docs/verification/pa4-score-target.md) remains 99/100;
it is not the score claimed in this submission. Previous milestone assessments are
preserved in [historical evidence](docs/evidence/pa3-self-assessment-historical.md).
