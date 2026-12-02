# PA4 deployment preparation and rollback

No new PA4 release was deployed during checker implementation. Read-only verification
found API, Worker and Caddy active; public `/version` reported backend
`5c0fba132a24ce1e4ce66a560c45c61f36c36df2`. Frontend version was not independently
reverified here. Existing Azure host and accounts must be preserved.

The current trusted `/etc/leetkob/model-policy.json` lacks `tokensPerDay`.
Do not start the new Worker with that file: validation deliberately rejects it.
Account RPM/TPD for all enabled providers still require operator verification.
The pilot revealed only Groq RPD 1000 and TPM 8000. Disable any provider whose
free eligibility/limits are unverified; do not guess a TPD or clear uncertain rows.
The existing Gemini uncertain reservation remains charged and unreconciled.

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

Stop both services before switching the release. Migration 012 requires a
PA4-compatible publication writer. A rollback to PA3 needs the paired
pre-cutover SQLite backup and a reviewed reconciliation of post-cutover
submissions, reviews and quota usage.

Retain the upgraded database and its matching WAL and shared-memory files in
a separate recovery location. Check the backup with the SQLite integrity and
foreign-key checks. Restore the backup to a fresh service-owned database file
and keep the upgraded database sidecars out of its path. Restore the prior
release symlink and compatible policy configuration, then verify an existing
publication receipt and one recovered queued job before reopening intake.
Preserve the failed release and redacted logs for reconciliation.
