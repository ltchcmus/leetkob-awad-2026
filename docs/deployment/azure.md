# Azure deployment and rollback

The public API and UI expose the deployed commit over HTTPS. Use both
version endpoints to verify an exact release. The table preserves the
original planned configuration. Confirm the current Azure resource
settings, credit balance and billing in the operator console.
[API version](https://lethanhcong.click/version) · [UI version](https://lethanhcong.click/ui/version.json)

## Selected Azure profile

| Setting                    | Planned value                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Subscription and credit    | Azure for Students, USD 100 initial credit subject to account status                                                |
| Resource group and VM      | `leetkob-rg`, `leetkob-vm`                                                                                          |
| Region and availability    | Southeast Asia, no infrastructure redundancy required                                                               |
| Security type and priority | Standard, on-demand                                                                                                 |
| OS and size                | Ubuntu Server 24.04 LTS x64, Standard B2als_v2, 2 vCPU and 4 GiB RAM                                                |
| SSH                        | `azureuser`, Ed25519 public key, key resource `leetkob-ssh-key`                                                     |
| Public inbound ports       | TCP 80, 443, and 22 restricted to approved administrator IPs at cutover                                             |
| OS disk                    | StandardSSD_LRS, image default size, SCSI, delete with VM                                                           |
| Ephemeral disk             | None                                                                                                                |
| Network                    | `vnet-southeastasia-1`, subnet `snet-southeastasia-1`, public IP resource `leetkob-vm-ip`                           |
| NIC and traffic            | NSG actual configuration unverified, accelerated networking off, no load balancer, delete NIC and public IP with VM |
| Identity                   | System-assigned managed identity off, Microsoft Entra ID login off                                                  |
| Recovery                   | Azure Backup off, Site Recovery off, hibernation off                                                                |
| Updates                    | Periodic assessment off, hotpatch off, image-default patch orchestration                                            |
| Scheduling and enforcement | Auto-shutdown off, IMDS and WireServer enforcement disabled                                                         |
| Diagnostics                | Boot diagnostics on, OS guest diagnostics off, application health monitoring and alerts off                         |
| Optional settings          | No extensions, VM applications, cloud-init or capacity reservation group                                            |

Owner estimate: USD 0.0472/hour × 730 hours = USD 34.456/month for
compute. Disk, IP and traffic charges are separate. Usage draws from the
student credit while active and eligible. [Azure for Students](https://azure.microsoft.com/en-us/free/students/)

## Architecture and trust boundary

Caddy terminates public HTTPS and proxies only to the loopback Node API.
The API and separate Worker run under systemd with dedicated users and a
shared SQLite group. SQLite and its WAL files live in `/var/lib/leetkob`
outside each release directory. Only the trusted Worker gets Docker
socket access. Treat membership of the host `docker` group as host-level
privilege and restrict writes to the Worker, its release and its settings.
Student C++ always uses the existing constrained runner and approved digest.
Student containers receive no Docker socket, host mounts or provider key.
The API and Worker have separate root-owned environment files.

Start with one judge lane, MODEL_OFF and the reviewed sandbox policy. Enable
the backend model only after the quota and reservation checks pass.
The seed script supplies five synthetic principals and class assignments for
local acceptance. A public instance needs a reviewed authentication adapter
and privately provisioned credentials. The loopback synthetic adapter and
PA#2 demo adapter are for local testing.

## Inputs before a staging rehearsal

- Confirm the provisioned Azure host, IPv4 or IPv6, SSH host-key fingerprint
  and approved admin source IP. Leave staging ingress restricted.
- Establish a DNS name pointing to the verified IP before public TLS
  validation. For another certificate arrangement, verify that its trust
  chain and subject cover the actual address with a client outside the VM.
  [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)
- Install verified Node 24.11.0 at `/opt/leetkob/node`. Install Docker Engine,
  Caddy and SQLite CLI on a future approved host. Verify package provenance.
  [Docker on Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
- Prepare `leetkob-data`, users `leetkob-api` and `leetkob-worker`,
  a setgid data directory writable by that group, and a root-owned release
  directory. The systemd units grant Docker access only to the Worker.
- Create the reviewed `authenticate` module at
  `/etc/leetkob/auth-adapter.mjs`, validate account provisioning against
  SQLite, and keep credentials out of Git. Adapt the checked-in environment
  templates into root-owned files at `/etc/leetkob/{api,worker}.env` with mode 0600. Store provider credentials only in the Worker environment if enabled.

## Bundle and manual cutover

The [release bundle workflow](../../.github/workflows/azure-release-bundle.yml)
is manual. It packages the exact selected SHA and emits a checksum.
It uses no SSH credential. After approval and matching hosted checks, an
operator can download the artifact, verify the SHA and checksums, and transfer
it using approved SSH access. A local equivalent is
`git archive --format=tar.gz --output=leetkob.tar.gz <approved-sha>`.
The bundle is for runtime deployment. The course submission ZIP has its own
`.git` requirement.

On the approved host, extract into a new, root-owned
`/opt/leetkob/releases/<approved-sha>` and make that path readable by the
service accounts. Build the judge from the extracted release and verify
that the returned manifest reference resolves before writing the Worker
environment:

```sh
docker build --provenance=false -t leetkob-judge:approved -f Dockerfile.judge judge
docker image inspect leetkob-judge:approved --format '{{index .RepoDigests 0}}'
```

If the image store cannot return a repository manifest reference, obtain the
approved registry digest during the deployment rehearsal. The Worker rejects
mutable tags and requires the manifest reference to resolve on the host.

Before cutover, stop the Worker and then the API. Inspect labeled Docker
containers and resolve any quarantined attempts with the existing UUID
reconciliation. Take a SQLite backup while both services are stopped:

```sh
sudo systemctl stop leetkob-worker.service
sudo systemctl stop leetkob-api.service
sudo docker ps -aq --filter label=leetkob.sandbox.run
backup="/var/lib/leetkob/pre-cutover-$(date -u +%Y%m%dT%H%M%SZ).db"
sudo sh -c 'umask 077; sqlite3 /var/lib/leetkob/app.db ".backup $1"' sh "$backup"
sudo sqlite3 "$backup" 'PRAGMA integrity_check;'
```

On the single-host deployment, switch the persistent database to write-ahead
logging while both services are stopped and after verifying the backup. This
lets API reads continue while the worker writes. SQLite still serializes
writers, so preserve the bounded busy timeout and keep transactions short.
Use the application service identity to verify filesystem access:

```sh
sudo -u leetkob-api sqlite3 /var/lib/leetkob/app.db 'PRAGMA journal_mode=WAL;'
```

Require the returned mode to be `wal`. The service users must share group
write access to the database directory and its SQLite sidecars. Use SQLite's
backup interface while WAL is enabled and preserve the journal files during
recovery. After restarting, check the worker's `worker.storage_open_busy`
and `worker.queue_claim_busy` events alongside queue depth and restart counts.

On first startup the database is created by the API, so a backup applies
only when the existing database is present. Save the prior release path,
judge reference and backup before the switch. With an approved path in
`RELEASE`, install the units and switch the release symlink atomically:

```sh
sudo install -m 0644 "$RELEASE/deploy/leetkob-api.service" /etc/systemd/system/
sudo install -m 0644 "$RELEASE/deploy/leetkob-worker.service" /etc/systemd/system/
sudo ln -s "$RELEASE" /opt/leetkob/current.next
sudo mv -Tf /opt/leetkob/current.next /opt/leetkob/current
sudo systemctl daemon-reload
sudo systemctl start leetkob-api.service
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/v1/labs/1
sudo systemctl start leetkob-worker.service
sudo systemctl is-active leetkob-api.service leetkob-worker.service
```

An HTTP 401 is the unauthenticated liveness expectation. Readiness also
requires an authenticated request for the owning TA and a job completing
through the Worker. Use `journalctl -u leetkob-api -u leetkob-worker` for
startup and job-event logs. Check the job count and one persisted verdict set.
Caddy uses `LEETKOB_DOMAIN` from a service drop-in and the supplied Caddyfile.
Validate with `caddy validate` using the approved domain in the environment
before reloading Caddy on the host.

Rollback stops both services and restores the previous release symlink and
judge reference. Confirm schema compatibility before restarting old code.
Once the previous environment and service units have been restored and
`PREVIOUS_RELEASE` is verified:

```sh
sudo ln -s "$PREVIOUS_RELEASE" /opt/leetkob/current.next
sudo mv -Tf /opt/leetkob/current.next /opt/leetkob/current
sudo systemctl daemon-reload
sudo systemctl start leetkob-api.service leetkob-worker.service
```

When an incompatible migration requires restoring SQLite, retain the failed
database and latest backup, review accepted submissions since cutover, and
restore with an operator-approved recovery plan. A restore must account for
submissions written after the snapshot. Check integrity, file ownership,
service state and queue recovery before resuming intake.

## Host probe and sizing acceptance

Record the exact SHA, Node and Docker versions, Ubuntu and architecture,
`lscpu`, `free -h`, `df -h`, `docker system df`, and Docker's cgroup version.
Verify service users and listeners with `systemctl` and `ss -lntup`.
Check the Azure NSG and host firewall against the planned exposure.
Run the [bounded local commands](../../PA3.md#local-setup-and-official-walkthrough)
on the isolated host rehearsal, including M1–M9, then verify no leftover
containers and confirm the tag runner separately at release.

Measure concurrency 1 first using a fixed synthetic workload, then 2 and 4
in a separate benchmark database with the same sandbox limits. Run one
scenario at a time with an external deadline. Watch idle/peak CPU and RAM,
compile/run RSS, disk usage, Azure CPU credits, queue throughput, p50/p95
judge latency, SQLite busy/lock errors and cleanup. Keep the model off for
judge comparisons. Measure model latency separately after quota recovery.
Stop on memory pressure, persistent lock errors, credit saturation or
failed cleanup. Increase size only when a repeatable bottleneck demonstrates
the need. This rehearsal is pending an approved host and access.

## Historical PA5 launch

The protected release bundle for `pa5` contains
`b3536a79895fd67342358876a8a6dc78a7279d6c`. The cutover verified a SQLite
backup and rehearsed the old and new binaries against a database copy before
switching. The post-release audit matched all 794 tracked files and both
service process directories to the tag. The public HTML and six static UI
assets matched the deployed frontend archive. The Worker ran the trusted
addition example in its pinned judge, returned AC and left zero containers.
[Checksummed bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50414251807) ·
[Deployment audit](../evidence/pa5/tag-release-verification.json)

The [frontend verification](../verification/pa5-frontend-release.md) records
the subsequent static UI rollout at `/`, the API console at `/api-console/`,
and the source SHAs returned by both version endpoints.

## Quản lý key Groq từ Admin

Người vận hành cấp quyền một lần bằng cấu hình dịch vụ. API và Worker dùng
cùng `GROQ_CREDENTIAL_FILE`, một đường dẫn tuyệt đối trong thư mục riêng dưới
`/var/lib/leetkob`. Cấp quyền ghi thư mục cho `leetkob-api` và đọc file cho
nhóm `leetkob-data`. Đặt bit setgid trên thư mục và giới hạn quyền thư mục ở
`2750`. File cấu hình được ghi atomically với quyền `0640`. Bản sao lưu dữ
liệu minh chứng và bản nộp phải loại trừ thư mục credentials này.

Đặt `GROQ_CREDENTIAL_OPERATOR_ID` ở API bằng ID nội bộ của Admin vận hành cá
nhân. Giao diện yêu cầu cookie, CSRF và phiên đăng nhập mới trong vòng mười phút.
Trong **Admin → Cấu hình Groq**, chọn tài khoản quota rồi lưu key mới. Worker
dùng cấu hình ở lượt chấm sau. `GROQ_API_KEY` từ env tiếp tục là cấu hình dự
phòng khi file chưa được tạo. API chỉ trả danh sách tài khoản và tên tài khoản
đang chọn.

`default` đại diện tài khoản đã có lịch sử sử dụng. Mỗi tổ chức Groq có quota
độc lập và đã được xác nhận free-only có thể dùng một tên ổn định trong
`GROQ_APPROVED_QUOTA_ACCOUNTS` (danh sách phân cách bằng dấu phẩy, giống nhau
trên API và Worker). Giữ cùng tên khi đổi key trong cùng tổ chức. Cấp danh sách
theo quyền operator và xác minh quota trước khi thêm. Hạn mức provider dùng
cấu hình hiện tại cho từng tài khoản được duyệt. Lab budget và giới hạn chi
tiêu áp dụng xuyên suốt các tài khoản. Ledger giữ mọi reservation cũ và chỉ
đọc đúng phạm vi quota khi xét lượt mới. Chuyển tài khoản có thể đánh thức
job đang chờ quota Groq để kiểm tra lại, trong deadline và giới hạn retry hiện
có. Các kết quả đã chuyển sang TA review giữ nguyên.

## Final PA5 deployment

The [final Azure bundle](https://github.com/ltchcmus/leetkob-awad-2026/actions/runs/50603716079)
pins `286b59ce384e991f43d25dd1f815b9429561d730`. The cutover links the API and
Worker through the same versioned application directory and serves the
frontend built at that SHA. Rehearsal verified the persistent SQLite backup
against this release and the preceding production revision, `52aef22`. The
previous directory and Caddy configuration remain available for rollback.
[Release audit](../verification/pa5-release-readiness.md)
