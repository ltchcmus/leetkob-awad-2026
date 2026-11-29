# Public deployment evidence

- Azure Ubuntu 24.04, Node.js 24.11.0, Docker Engine, Caddy HTTPS and SQLite.
- The separate API and Worker services were active. [/version](https://lethanhcong.click/version)
  reported backend `e66e9e12253490a3451bb7e0819f532c3c504c45`. Caddy serves the
  [React frontend](https://lethanhcong.click/ui/) as a separate static build.
- [HTTPS walkthrough](report.json) created lab 2 and judged public fixtures s01,
  s04 and s09. It exercised authentication, review and publication.
- [Read-only persistence check](persistence.json) found one verdict set
  and two constraint review rows per submission. The first run recovered
  its queued submission after the Worker restart, then stopped when the
  runner checked for review rows before they were ready. The following run
  polled until the review rows were present and completed the walkthrough.
- All three public semantic calls used Groq `openai/gpt-oss-120b`,
  with zero estimated microdollars recorded. Accounting is separate from
  provider billing. Gemini remains ineligible on the deployed configuration
  while its prior uncertain reservation is unresolved.
- [Azure Docker run](sandbox-host.txt) passed 55/55 with zero skips.
  This is deployment evidence. The submitted tag has its own CI evidence.

[Frontend build and DEPLOYED asset hashes](frontend.md) match the committed UI source.

[Release sandbox verification](release-sandbox.md) records the subsequent runtime update and smoke checks.
