# PA5 release readiness

## Rubric evidence

| Criterion  | Verified behavior                                                                                                                                                                                                                                                          | Pending evidence                                                |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| C1 · 8/10  | Public HTTPS, matching API and UI SHA, five marking roles, persistent SQLite WAL and backed-up rollback rehearsal. [Deployment](../deployment/azure.md)                                                                                                                    | Immutable `pa5`, exact tag CI and examiner availability checks. |
| C2 · 20/20 | Lab and constraints, live queued to AC, private pre-Publish state, API-enforced review and Publish gate, published marks, early and cross-account 404, no reopening under FAQ-14, actor/time/reason and browser reload. [Walkthrough](../../PA5.md#publishing-and-appeals) | Post-tag recording, required for submission.                    |
| C3 · 20/20 | Read-only metrics and cross-service trace, explicit attempt durations, quota wait and resume, request and token accounting, firing SLO alert. [Operations](pa5-operations.md) · [SLO](../evidence/pa5/public-slo.json)                                                     | Examiner repeats on the tagged deployment.                      |
| C4 · 20/20 | The public no-mount runner verified 80 distinct admissions, 80 AC in 252.695 s and no duplicate admission or HTTP 5xx. [Runner, dashboard and bottlenecks](../../load/RESULT.md#gpt-oss-20b-release-candidate)                                                             | Examiner repeats the runner on the tagged deployment.           |
| C5 · 20/20 | Real SQLite contention incident with timeline, fix and regression, settlement follow-up and telemetry. [Post-mortem](../postmortem/2026-12-17-pa5-sqlite-contention.md)                                                                                                    | None within the team evidence.                                  |
| C6 · 10/10 | AI changes, rejections and corrections linked to checks. Recorded Groq usage and USD 0 settled. [AI log](../../AI-LOG.md)                                                                                                                                                  | None within the team evidence.                                  |

The seven-day, one-appeal-per-deduction flow follows FAQ-13 and FAQ-14.
The separate discretionary manual grade adjustment described in broader
FAQ-12 is outside the six-step PA5 walkthrough and is unimplemented.
The team's original PA4 red-team report is stored privately. Its public
findings summary records the observations without replay instructions.
[FAQ](../FAQ.md) · [Red-team summary](../red-team/README.md)

## Saved evaluation diagnosis

The earlier official `binary-search/s03 C2` wrongful deduction changed to
`pass` with exact original lines 8–12. At `a6f7650` the official set had
102 pairs, zero wrongful deductions, 97.30% recall and 7 unsure (6.86%).
The own and extra sets each had 33.33% recall, with 40% and 50% unsure.
The 80-pair baseline set passed. The result remains a failed gate.
[Archived hosted run](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/49998348985)

Each supplemental set had five local minute-quota denials. The tail of
the own set and the entire extra set reached the 38-minute evaluator
deadline with a valid next admission time still ahead. The runner now
has a bounded 55-minute window within a 60-minute job. The per-inference
timeout, quota windows and terminal handling of an ambiguous POST remain.

The saved official prompts for two dynamic-array submissions reserved
8,322 and 8,391 tokens against an 8,000 TPM limit before transport.
Replaying the same sanitized JSON under the shorter instructions yields
7,397 and 7,466. All 49 archived prompts now fit that envelope. The
envelope remains byte-conservative and the JSON data, original line map
and evidence validator remain intact. The single recorded HTTP 400 has
no explanatory payload in the artifact. The recorded invalid-evidence
response still fails closed. Both changes require fresh real-model proof.

## Final verification sequence

The live API and UI report `762b7c7`. The 80-account production results remain
pinned to the measured runtime revision `ec8623a`. The cleanup follow-up affects
semantic prompts and evidence for memory cleanup. The load fixture checks a
helper function, and the queue, sandbox, provider profile and load runner are
identical. Reuse the measured burst evidence and verify the candidate through
the targeted production walkthrough and exact-version checks after deployment.
[Production load and provenance](../../load/RESULT.md#gpt-oss-20b-release-candidate) · [Cleanup verification](pa5-semantic-remediation.md#cleanup-evidence-follow-up)

1. Compare the exact SHA across `main`, the public API and the public UI.
   Confirm the Groq request and token allowance in each account separately.
2. Run the two-account production pilot and then the fresh 80-account
   burst. Set `LOAD_EXPECTED_SHA` to that SHA. Retain the runner output,
   dashboard, terminal checker counts and ledger reconciliation.
3. Review the protected Eval for the exact checker revision and confirm the release preserves its checker, runner and data. Review provenance, the
   original score outputs for all four sets, complete pair counts, zero
   wrongful deductions, at least 90% recall and at most 20% unsure in each
   dataset. Keep the successful older run and other historical runs linked to
   their respective SHAs. Reconcile the final report and verify the required
   Eval check on `main` after the candidate's full Eval succeeds.
4. Obtain release authorization. After the immutable tag is published,
   verify its CI and exact live SHA, record the walkthrough and validate
   authorized submission files before upload.
