# Load test evidence

The production acceptance run has not been performed. No throughput, percentile,
screenshot, bottleneck or cost is claimed for PA5 yet.

On 16 December 2026, the loopback HTTPS pilot ran the load client directly on the
host and judged both submissions in Docker, with the model off. It admitted and
judged 2/2, with no duplicates or 5xx and a 3 ms dispatch window. Client-observed
receipt-to-judge p50 was 1172 ms and p95 was 2233 ms. This confirms the two-client
path and trace plumbing. The grader's no-mount, 80-student workload remains a
separate acceptance run. [Validation record](../docs/verification/pa5-local-validation.md)

Build the container from `load/` and run it with a private env file and no mounts.
Use a lab created through the TA workflow, a known safe compilable C++ fixture and
80 distinct synthetic students enrolled in that lab. Choose source and tests that
exercise the workload and record the mix in the run evidence. Set:

| Variable                           | Value                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `BASE_URL`, `LOAD_APPROVED_ORIGIN` | Approved bare HTTPS origin. The explicit approval value has no trailing slash. |
| `LOAD_LAB_ID`                      | Fresh dedicated lab open for the whole dispatch window.                        |
| `LOAD_STUDENTS_JSON`               | Array of distinct synthetic student IDs and their Bearer credentials.          |
| `LOAD_TA_TOKEN`                    | Assigned TA Bearer credential for checking the lab submission roster.          |
| `OPS_READ_TOKEN`                   | Dedicated observer credential.                                                 |
| `LOAD_CPP_SOURCE`                  | Single-line C++ fixture matched to the lab.                                    |
| `LOAD_PILOT_COUNT`                 | Optional integer from 2 to 5 for a labeled staging pilot. Omit for marking.    |

The runner records its observed judge latency, including polling delay. Keep the
JSON output, timestamp, version, live dashboard capture, quota deltas and evidence
of the first bottleneck. Compare the server-side receipt-to-result metric with the
client percentiles. Record the corrective commit and repeat on a fresh lab. Never
enable load against shared or production data without operator approval.
