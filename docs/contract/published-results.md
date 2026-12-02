# Published results API - version 1

`GET /v1/submissions/{submissionId}/result` returns the immutable official
result for the authenticated student after their lab has been published.

The response contains only `labId`, `submissionId`, final `judgeVerdict`,
`markTenths`, confirmed `deductions` (`constraintId` and `deductionTenths`),
and `publishedAt`. It is sourced from the publication transaction snapshot;
retries, later worker activity, review attempts, and restart cannot recalculate it.

Only the student who owns the submission can read it. Other students receive
404; authenticated non-student roles receive 403; missing or invalid credentials
receive 401. Results do not exist before publication. The endpoint never exposes
AI verdicts, evidence, reasons, review state, provisional marks, sampling data,
or Human Gate metadata.
