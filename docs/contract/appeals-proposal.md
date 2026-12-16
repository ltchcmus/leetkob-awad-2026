# Published deductions and appeals proposal

Pre-change commit: `c799783d59aacb667d1bf57c72078a437497a01a`.

[FAQ-08 and FAQ-12–14](../FAQ.md#faq-08) define the product behavior. An owning student can
appeal each confirmed deduction once within seven days of publication by
giving a reason. An assigned TA accepts or rejects with a reason. Acceptance
removes that deduction from the effective mark calculation. Rejection is final
through the student workflow. Students can see confirmed deduction evidence
and reasons after publication. Pending reviews and rejected model suggestions
remain private.

Proposed design: keep the published receipt and original mark immutable. Add
a forward migration with a unique appeal per published submission and
constraint. Recheck actor role, class assignment, published ownership and
decision state inside the write transaction. Derive the effective mark from
the published snapshot and accepted decisions, applying the zero floor after
summing remaining deductions. Record the decision actor, server time and
reason atomically. Preserve the existing result response and add separate
resources for deduction details, decisions and effective marks. Historical
snapshots that lack evidence must be handled explicitly.

## Routes under review

| Route                                      | Access                                    | Effect                                                                                                                  |
| ------------------------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/submissions/{id}/published-grade` | Owning enrolled student after Publish     | Original and effective marks, confirmed deductions and their appeal states.                                             |
| `POST /v1/submissions/{id}/appeals`        | Same student within seven days of Publish | Open one appeal for a confirmed `constraintId` with a nonempty `reason`. Same-body retry returns the existing appeal.   |
| `GET /v1/labs/{id}/appeals`                | Currently assigned TA                     | List appeals for the TA's lab, including the confirmed deduction and decision history.                                  |
| `POST /v1/appeals/{id}/decision`           | Currently assigned TA                     | Accept or reject a pending appeal with a reason. Identical replay preserves the original decision and its audit record. |

Use the existing RFC 9457 responses. Return `404` for an unpublished or
inaccessible grade or deduction and `409` when a deadline or state disallows
the change. Accept and reject are final. Compute effective marks using all
remaining confirmed deductions, then apply the zero floor. For example,
removing a 3-point deduction from a total deduction of 15 still yields zero.

Migration 012 is proposed by PR #37 for the publication writer fence. Reserve
013 for appeal tables and new publication evidence snapshots so the two
changes can coexist without assigning different checksums to the same version.
Existing grades without verifiable evidence retain their original deduction
amount and explicitly indicate that the historical detail is unavailable.

Implementation scope covers result and appeal contracts, HTTP authorization,
SQLite persistence, student and TA pages, and focused regression tests.
Preserve official data, scorer, existing assertions, judge and chooser
behavior, and the Publish receipt contract. Review the migration and route
contract before applying them to production.

Acceptance checks cover pre-publication denial, a different student, an
unassigned TA, the seven-day boundary, repeat/concurrent writes, rejection
reason, acceptance and effective mark, restart persistence, and byte-identical
Publish replay. Use real HTTP and a disposable SQLite database with offline
model fixtures. Verify existing published-results tests during the pilot.
