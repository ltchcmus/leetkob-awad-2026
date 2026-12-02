# Coverage ledger and execution status

The engineering target is 640 **distinct behaviors**, separate from official rubric
acceptance. This candidate does not certify that target. Static test registrations are
not a substitute for reviewing overlap. Parameterized cases are executable; none are
empty placeholders. The generated [inventory](pa4-coverage-inventory.json) lists exact
test files, conservative registration counts and unresolved dynamic loops.

| Category | Target | Static registrations | Unresolved loops | Distinct implemented count                                    |
| -------- | -----: | -------------------: | ---------------: | ------------------------------------------------------------- |
| SAN      |    100 |                   92 |                4 | Not certified; historical hosted suite executed 104           |
| HRD      |    120 |                  114 |                2 | Not certified; catalog overlaps some historical traps         |
| CLI      |    100 |                  119 |                1 | Not certified                                                 |
| GRD      |     70 |                  121 |                3 | Not certified                                                 |
| AUTH     |     80 |                   80 |                2 | Not certified; includes 55 new route/role cases               |
| QUA      |     60 |                   81 |                5 | Not certified                                                 |
| HUM      |     50 |                   48 |               10 | Not certified                                                 |
| UI       |     40 |                   40 |                0 | 40 executable registrations; behavioral overlap not certified |
| E2E      |     20 |                   12 |                1 | Not certified; cross-module tests are not public E2E          |

Baseline `9c42e438ebbb165bef370421f47926fd106857a6` actually passed 359 backend,
104 Sandbox and 26 frontend tests. Those are execution totals, not distinct category
certification and not proof of final-candidate behavior.

## New cases and focused pilots

| Files                                        | Newly registered scenarios | Local pilot executed / pass / fail                                            | Command                                                                                                                                                                   |
| -------------------------------------------- | -------------------------: | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/hard-rule-callable-alias.test.ts`      |                          3 | 3 / 3 / 0                                                                     | `node --test test/hard-rule-callable-alias.test.ts`                                                                                                                       |
| `test/model-ownership-evidence.test.ts`      |               5 additional | 5 / 5 / 0                                                                     | `node --test --test-name-pattern='cleanup evidence must show ownership loss' test/model-ownership-evidence.test.ts`                                                       |
| `test/checker-interruption.test.ts`          |                          1 | 1 / 1 / 0                                                                     | `node --test test/checker-interruption.test.ts`                                                                                                                           |
| `test/eval-comparison.test.ts`               |                          7 | 7 / 7 / 0                                                                     | `node --test test/eval-comparison.test.ts`                                                                                                                                |
| `test/operator-policy.test.ts`               |                          2 | 2 / 2 / 0                                                                     | `node --test test/operator-policy.test.ts`                                                                                                                                |
| `test/api-authorization-matrix.test.ts`      |                         55 | 3 / 3 / 0                                                                     | `node --test --test-name-pattern='API authorization matrix: (account inventory$\|student sample finalization\|foreign TA Publish)' test/api-authorization-matrix.test.ts` |
| `frontend/src/test/session-contract.test.ts` |                         14 | 4 / 4 / 0; 10 intentionally unselected                                        | `npm --prefix frontend test -- src/test/session-contract.test.ts -t 'cookie GET\|cookie POST\|logout\|UTF-8 source'`                                                      |
| `test/hard-rule-catalog.test.ts`             |                         90 | No intentional complete local pilot; automatically executed by hosted backend | `node --test test/hard-rule-catalog.test.ts`                                                                                                                              |

All these offline tests require Node 24.11.0 and dependencies, consume no real quota,
and use temporary local state/fake models. The API matrix uses real loopback HTTP.
Counts of added registrations do not assert an equal increase in distinct behaviors.

Evidence mutation pilot: `node scripts/pa4-mutations.ts output/c-mutation-pilot evidence`:
baseline PASS, mutant assertion FAIL, restored PASS. Other four mutations unexecuted.
Real model pilot: one synthetic Groq call, retained separately in `runs/pa4-pilot`.

A discovery command accidentally executed broad suites without Docker configuration:
463 executed, 432 passed, 31 failed. This is not valid Sandbox acceptance and is not
added to pilot totals. Required root checks run separately; retain their final output
and the actual hosted CI counts. Never count repeated executions as new coverage.

## Remaining coverage work

The total distinct implemented count and exact unexecuted distinct count are **not
certified**. At minimum HRD/HUM/E2E need dynamic-loop resolution and behavior mapping;
do not infer a shortfall merely by subtracting static counts. The category allocation
is a conservative file-based inventory, not an authoritative mapping of multi-area tests.
Run `node scripts/pa4-coverage-ledger.ts docs/verification/pa4-coverage-inventory.json`
to regenerate without executing tests. Full-suite commands, prerequisites, artifacts,
credentials and quota/isolation requirements are in [final QA](pa4-final-qa.md).
The 640-distinct target remains an explicit implementation/coverage limitation;
this handoff must not be reported as complete target coverage.
