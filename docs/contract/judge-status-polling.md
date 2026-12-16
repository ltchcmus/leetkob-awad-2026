# Student judge status polling

The student portal polls the existing `GET /v1/submissions/{id}` endpoint after
submission and on the selected submission detail page. The server remains the
source of truth for ownership, job state and judge verdict. Polling stops on a
terminal job state, a permanent request error, navigation or sign-out.

Pending jobs continue updating beyond 100 seconds. Each view has one active
request. Pending and transient failures back off within a fixed range with
jitter, and server Retry-After can extend the wait. Hidden tabs poll less
frequently. A successful response clears transient backoff. Marks and reviews
continue to follow the separate Publish contract.

Scope: the student status component, its cancellable delay, and new component
regressions. Existing API, SQLite, checker, dataset and contract assertions
stay as implemented. The focused pilot covers a delayed job, transient request
failure, authentication failure and cancellation during a wait.
