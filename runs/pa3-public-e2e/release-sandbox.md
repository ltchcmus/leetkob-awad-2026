# Release sandbox verification on Azure

The Azure deployment now runs backend source
`5c0fba132a24ce1e4ce66a560c45c61f36c36df2` with the Linux judge manifest
`leetkob-judge@sha256:b1f15bd8b75a6dcd9f151f9f74eb7274015c707a8fac1c2e4005a6d8f05c2a39`.
The stored HTTPS walkthrough preceded this Worker and judge update and records
its original backend SHA. The React build and provider configuration stayed
the same. Follow [/version](https://lethanhcong.click/version) for the active
backend revision.

Hosted CI reproduced M4 as RE before the fix. The protocol v2 supervisor
reads the cgroup OOM counter after the child exits. All real Azure Docker
cases, including M1–M9, product Worker MLE, cancellation, and crash cleanup,
passed on the runtime above. The entire Azure run was 55/56 because one
mock Docker test still advertised protocol v1. After updating its fixture
to protocol v2, the local runner unit suite passed 7/7 with the same assertion.

The API and Worker were restarted on the new runtime. Public HTTPS returned
200 for the console, UI, and version. The API returned 401 without a bearer.
The SQLite backup passed its integrity check and the existing application
database was reused.
