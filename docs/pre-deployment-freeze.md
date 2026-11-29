# Pre-deployment acceptance

The candidate in PR #26 has a Groq-first configured chain, 185 offline
tests and 55 sandbox tests. The official Groq-only run retains checker
SHA e2b5e53, 102 predictions and 39 real requests. The aggregate result
is 1 wrongful, 100% recall and 3.92% unsure. See the
[evaluation artifacts](../runs/pa3-dev-groq/README.md).

## Remaining findings

The wrongful pair dynamic-array/s04 C3 cites the vector declaration.
The constraint permits destructors and the vector's destructor releases
its own storage. The model inferred a leak from a library-container use
that separately violates C1/C2. The exact source quotation passes the evidence
validator, which checks coordinates and text. It does not prove the semantic
interpretation. Record this as a general RAII/constraint-independence
model-quality case for PA4. No source, label, prompt or prediction was changed.

Hosted run 46246533956 attempt 1 returned RE where the memory product test
expected MLE. Attempt 2 on the same commit passed. Both ran M1–M9 and
verified zero leftovers. The final-exit helper already polls delayed Docker
OOM attribution for SIGKILL. The failing run did not retain enough inspect
or cgroup evidence to distinguish allocation failure, delayed OOM attribution
or another signal. Added safe persisted attempt diagnostics on future failures.
The MLE assertion and resource limits stay strict. Root cause remains unknown.
The cgroup memory.events contents are not currently retained.

[Own labels awaiting human ACK](../test/eval-cases/human-review.md)

## Five-minute deployed recording

Use this script after the approved Azure instance is ready. URL and video
link are PENDING. Use synthetic accounts, hide backend credentials.

| Time      | Action and evidence                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0:00–0:30 | Show HTTPS URL and deployed commit. Sign in as class A TA.                                                                                       |
| 0:30–1:15 | Create a new sort-merge lab through API/screens, attach official statement, all tests, C1/C2 deductions and deadline.                            |
| 1:15–2:15 | Submit s01, s04 and s09 as the two students. Briefly stop Worker before one submit, show queued, restart and show AC with per-test outcomes.     |
| 2:15–3:10 | Show TA verdicts, exact evidence and configured deductions. Show that students see judge data before publication and foreign TA gets 404.        |
| 3:10–4:10 | After deadline show Publish refusal, review pending items and Publish success. Replay receipt matches and configured deductions determine marks. |
| 4:10–4:50 | Show tag Sandbox CI M1–M9, committed eval/report and cost, then display pending or completed release evidence truthfully.                        |

## F5 entry conditions

Use the existing [Azure profile and runbook](deployment/azure.md) and service
files. The 2 vCPU/4 GiB profile remains selected. VM/IP, SSH access, DNS/TLS,
reviewed public authenticator and public five-account provisioning await
owner instructions. The loopback synthetic adapter rejects production mode.
Keep that restriction. Public walkthrough, deployed sandbox tests, backup
rehearsal, tag CI and ZIP verification are release tasks.
