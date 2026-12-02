# PA4 deployment and rollback

PA4 backend and frontend were deployed at **5b90cb6e714cc3ccabe216f90425a5fdcfb30ecc**.
Public UI: https://lethanhcong.click/ui/. API, Worker and Caddy are active; migration
011 and SQLite quick-check passed. [Deployment evidence](../../runs/pa4-finalization/deployment.json)
and [essential health](../../runs/pa4-finalization/essential-health.txt) record source
provenance. Documentation-only submission changes do not require redeployment.

MODEL_OFF=0; Groq is eligible, free-only budget USD 0. Priority remains Groq → Gemini
→ NVIDIA. Unverified fallbacks remain ineligible; their internal 1000 TPD caps do
not claim provider quota. Existing uncertain reservations remain charged. The private
cutover backup is `/var/backups/leetkob/pa4-cutover-20261202T131704Z`; previous release
is `5c0fba132a24ce1e4ce66a560c45c61f36c36df2`. No production secrets are packaged.

The commands below are the operational procedure, not an instruction to overwrite
newer database writes. Revalidate the current source and backup before any rollback.

## Prerequisites

- Approved clean candidate SHA, passing relevant hosted checks and backup capacity.
- Approved free-only policy for each enabled provider, including positive TPD.
- Existing environment secrets retained on host; no key transfer in logs or Git.
- Stop API and Worker for the consistent backup/cutover maintenance window.
- Confirm the actual persistent SQLite path from trusted service configuration;
  do not dump the environment. Set `DB` to that path manually.

## Operator commands on the existing host (not executed here)

```sh
SHA=<approved-full-candidate-sha>
DB=<verified-absolute-sqlite-path>
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
sudo systemctl stop leetkob-worker leetkob-api
sudo install -d -m 0700 /var/backups/leetkob/$STAMP
sudo sqlite3 "$DB" ".backup '/var/backups/leetkob/$STAMP/app.db'"
sudo cp -a /etc/leetkob /var/backups/leetkob/$STAMP/config
readlink -f /opt/leetkob/current
```

Record that last old release path for rollback. Transfer a checksum-verified bundle
using the existing [Azure runbook](../deployment/azure.md), then on the host:

```sh
sudo install -d -m 0755 /opt/leetkob/releases/$SHA
sudo tar -xzf /tmp/leetkob-$SHA.tar.gz -C /opt/leetkob/releases/$SHA
cd /opt/leetkob/releases/$SHA
npm ci --ignore-scripts
npm --prefix frontend ci --ignore-scripts
VITE_BUILD_SHA=$SHA npm --prefix frontend run build
sudoedit /etc/leetkob/model-policy.json
```

Use approved policy numbers and existing provider names, zero monetary cap and
verified free access. Keep policy/environment file ownership and permissions.
The new adapter adds/tightens TPD in a transaction without deleting reservations,
settlements, verdicts or lab budgets. Check its tests before cutover.
Build/verify the judge manifest using the Sandbox workflow instructions; keep the
approved immutable `SANDBOX_JUDGE_IMAGE` and existing systemd service isolation.
Verify existing Node path, Caddy UI root and service unit paths before switching.

```sh
sudo ln -s /opt/leetkob/releases/$SHA /opt/leetkob/current.next
sudo mv -Tf /opt/leetkob/current.next /opt/leetkob/current
sudo systemctl start leetkob-api leetkob-worker
sudo systemctl is-active leetkob-api leetkob-worker caddy
curl --fail https://lethanhcong.click/version
```

Do not print service logs without redaction. Confirm source SHA in `/version`,
frontend build, login, one synthetic submission, owning-TA budget visibility,
durable sample and Publish denial before reviews. Keep broad E2E/load testing off
public production until scheduled. Never accept HTTP 200 alone as a quality verdict.

## Rollback

Stop both services, atomically restore the recorded prior release symlink and start
the prior services only if its schema is compatible. Do not automatically copy an old
database over newer submissions. For schema incompatibility, preserve a new backup and
follow a reviewed maintenance restore/migration procedure. Restore policy configuration
only when compatible, retaining all uncertain usage accounting. Keep the failed candidate
and redacted logs for diagnosis. No cloud resource creation, VM resize or paid billing
change is part of this procedure.
