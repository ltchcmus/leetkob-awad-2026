# Final local evaluation evidence

The checker source is `9bfa1e11b459ecf85917208b8044687a6bd56d56`. The official
dataset matched all 128 hashes at `552c811db2d35a23d641bc4fdffc1ac120be1a28`.
The Docker checker ran with MODEL_OFF, no network and no model credentials.
Checker exit was 0. Scorer exit was 1. All 102 pairs are present, with 40 pass,
15 violation and 47 unsure. All 55 hard-rule pairs were decided. Wrongful
deductions were 0, recall was 40.54% and unsure rate was 46.08%. The PA3 rubric
has no aggregate pass mark. The separate own-case predictions and reports
also used MODEL_OFF.

The real Worker smoke ran before the telemetry fix at `7670cd8`. Two
responses produced schema-valid verdicts and exact original-source evidence.
The third dispatch timed out with unknown usage. Its unresolved reservation
kept the single concurrency slot across restarts. The timeout log shows
`reserved` at the deadline and the ledger shows `uncertain` after Worker exit.
The source fix has a separate offline regression. The final-source hard-rule
positive control used the declared backtick syntax and did not dispatch.

No new official MODEL_ON run was started while the provider usage remained
unverified. The [previous full run](../pa3-dev-numbered/README.md) has distinct
provenance. The partial Worker call log contains synthetic requests only.
Response IDs are provider-supplied. HTTP request IDs and actual billing were
unavailable.
