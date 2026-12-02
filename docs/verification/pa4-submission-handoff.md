# PA4 submission handoff

## Candidate and deployment

Remote submission branch: `integration/pa4`, with completed work also on
`feat/pa4-c-finalization`. Read exact commit from `git rev-parse pa4^{commit}` or
`SUBMISSION_PACKAGE.json` in the ZIP. Integration is performed by fast-forward;
main remains protected. No pa2/pa3 tag is moved.

Runtime backend and frontend: `5b90cb6e714cc3ccabe216f90425a5fdcfb30ecc`.
Public UI: https://lethanhcong.click/ui/. Essential service health and provenance
are in `runs/pa4-finalization`; the submitted `src/` tree is unchanged from runtime.
A new teammate branch `codex/pa4-release-guard` ends at `130d226`; it includes
migration 012/publication-writer changes and is **not integrated or deployed** here.
Review its compatibility and test it before any later integration. Do not apply it
as an untested last-minute change or run an older writer against its schema.

## Evidence

- `runs/pa4-finalization/ci-eval`: one complete CI evaluation and four scorer reports.
- `runs/pa4-finalization/interrupted-local-run`: incomplete repeat, 94/102 pairs.
- `runs/pa4-finalization/pilot`: 209 selected scenarios passed at recorded source.
- `runs/pa4-finalization/mutations`: five original/failure/restored guard triples.
- `runs/pa4-finalization/marking-model-on`: two real semantic cases through restricted proxy.
- `runs/pa4-finalization/deployment.json`: actual deployment and private backup location.
- `runs/pa4-finalization/account-scope-summary.json`: CI/local account separation.

Quota counters were not reset. Uncertain bound 8494 tokens remains charged. CI and
local keys belong to separate accounts; different keys do not authorize quota bypass.
Private remaining usage/billing cannot be inferred solely from the published limits.
No further comprehensive tests or real calls were made during packaging.

## Setup and acceptance commands

Work only in the existing repository, Node 24.11.0. Frontend source: `frontend/src`.
Backend contracts: `docs/contract/publish-lab.md`, `docs/pa3-interfaces.md` and
`docs/sandbox/worker-integration.md`. Use disposable local storage for tests.

```sh
npm ci
npm run lint
npm run format:check
npm run typecheck
npm test
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend test
npm --prefix frontend run build
node --env-file=marking.env scripts/pa4-eval-ci.ts output/final-eval
npm run e2e:public
```

Evaluation consumes quota; authorize/schedule it after checking ledger and actual
provider limits. Public E2E requires `BASE_URL` and `E2E_ACCOUNTS_PATH` referencing
private synthetic credentials. Worker entrypoint: `src/worker/main.ts` (verify the
production systemd ExecStart before operator changes). Full Docker Sandbox, marking,
mutation and repeated-evaluation commands are in [the QA runbook](pa4-final-qa.md).

## Delivery and remaining work

Delivery location: `C:/Users/ACER/Downloads/LeeTKOB_PA4_SUBMISSION/`.
Files: `23120200-23120222-23120252_71.zip` and separate private `marking.env`.
The ZIP contains `.git`, source, datasets, reports, tests and safe evidence. It excludes
environments, credentials, private databases/backups and dependencies. The marking
profile enables real Groq inference only at `api.groq.com`, paid inference disabled.
It uses an existing authorized key, not a newly provisioned dedicated marking key;
replace with a dedicated revocable credential before marking if available.

Thinh's remaining work: complete independent evaluation/repeats, regression, public
E2E/browser acceptance, frontend UX review, publication-writer branch review, genuine
required-gate RED→GREEN evidence, assigned red-team report, final report calibration
and review of tag CI. Keep marks behind TA Publish. Any later fix requires its own
checks and updated submission provenance; do not silently move an existing release tag.
The assessment claims 71; the planning target is 99. Classroom upload is manual.
