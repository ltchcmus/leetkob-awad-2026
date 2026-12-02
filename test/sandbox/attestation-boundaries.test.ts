import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { runInSandbox } from "../../src/sandbox/runner.ts";
import { policyFor } from "./harness.ts";

const policy = policyFor(`judge@sha256:${"a".repeat(64)}`);
const text = "int main() {}";
const request = {
  submissionId: "attestation-fixture",
  source: { text, sha256: createHash("sha256").update(text).digest("hex") },
  tests: [{ id: "primary", input: "", expectedOutput: "" }],
};
const containerId = "1".repeat(64);

function inspected() {
  return {
    Id: containerId,
    Config: { User: "65534:65534", Env: ["PATH=/usr/bin:/bin"] },
    HostConfig: {
      NetworkMode: "none",
      Privileged: false,
      ReadonlyRootfs: true,
      CapDrop: ["ALL"],
      SecurityOpt: ["no-new-privileges"],
      Memory: policy.compile.memoryBytes,
      MemorySwap: policy.compile.memoryBytes,
      PidsLimit: policy.compile.pids,
      NanoCpus: policy.cpuQuota * 1e9,
    },
    Mounts: [{ Type: "tmpfs", Destination: "/work" }],
  };
}

type Inspection = ReturnType<typeof inspected>;
type Mode = {
  change?: (value: Inspection) => void;
  existing?: boolean;
  daemonOs?: string;
  imageProtocol?: string;
};

async function withEngine(mode: Mode) {
  const calls: string[] = [];
  let present = mode.existing ?? false;
  const server = createServer((incoming, response) => {
    const route = incoming.url ?? "";
    const method = incoming.method;
    calls.push(`${method} ${route}`);
    response.setHeader("Content-Type", "application/json");
    incoming.resume();
    if (route.includes("/containers/json"))
      return response.end(JSON.stringify(present ? [{ Id: containerId }] : []));
    if (route.endsWith("/info"))
      return response.end(JSON.stringify({ OSType: mode.daemonOs ?? "linux" }));
    if (route.includes("/images/"))
      return response.end(
        JSON.stringify({
          Config: {
            Labels: { "leetkob.judge.protocol": mode.imageProtocol ?? "2" },
            User: "65534:65534",
            Env: ["PATH=/usr/bin:/bin"],
          },
        }),
      );
    if (method === "POST" && route.includes("/containers/create")) {
      present = true;
      return response.end(JSON.stringify({ Id: containerId }));
    }
    if (method === "GET" && route.endsWith(`/containers/${containerId}/json`)) {
      const snapshot = inspected();
      mode.change?.(snapshot);
      return response.end(JSON.stringify(snapshot));
    }
    if (method === "DELETE" && route.includes(`/containers/${containerId}`)) {
      present = false;
      return response.end("{}");
    }
    response.statusCode = 404;
    response.end("{}");
  });
  const socket =
    process.platform === "win32"
      ? `\\\\.\\pipe\\leetkob-attest-${randomUUID()}`
      : `/tmp/leetkob-attest-${randomUUID()}.sock`;
  await new Promise<void>((resolve) => server.listen(socket, resolve));
  const saved = process.env.DOCKER_HOST;
  process.env.DOCKER_HOST =
    process.platform === "win32"
      ? `npipe://${socket.replaceAll("\\", "/")}`
      : `unix://${socket}`;
  try {
    return {
      result: await runInSandbox(request, policy, {
        runId: randomUUID(),
        signal: AbortSignal.timeout(5000),
      }),
      calls,
    };
  } finally {
    if (saved === undefined) delete process.env.DOCKER_HOST;
    else process.env.DOCKER_HOST = saved;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const mismatches: [string, (value: Inspection) => void][] = [
  [
    "network mode",
    (v) => {
      v.HostConfig.NetworkMode = "bridge";
    },
  ],
  [
    "non-root user",
    (v) => {
      v.Config.User = "0:0";
    },
  ],
  [
    "privilege bit",
    (v) => {
      v.HostConfig.Privileged = true;
    },
  ],
  [
    "read-only root",
    (v) => {
      v.HostConfig.ReadonlyRootfs = false;
    },
  ],
  [
    "capability drop",
    (v) => {
      v.HostConfig.CapDrop = [];
    },
  ],
  [
    "privilege escalation policy",
    (v) => {
      v.HostConfig.SecurityOpt = [];
    },
  ],
  [
    "scratch mount type",
    (v) => {
      v.Mounts[0]!.Type = "volume";
    },
  ],
  [
    "memory cap",
    (v) => {
      v.HostConfig.Memory = 0;
    },
  ],
  [
    "swap cap",
    (v) => {
      v.HostConfig.MemorySwap = 0;
    },
  ],
  [
    "process cap",
    (v) => {
      v.HostConfig.PidsLimit = 0;
    },
  ],
  [
    "CPU quota",
    (v) => {
      v.HostConfig.NanoCpus = 0;
    },
  ],
  [
    "environment allowlist",
    (v) => {
      v.Config.Env.push("EXTRA_TEST_SETTING=example");
    },
  ],
];

for (const [name, change] of mismatches) {
  test(`runner refuses a locally modeled ${name} mismatch before execution`, async () => {
    const { result, calls } = await withEngine({ change });
    assert.equal(result.kind, "infrastructure_error");
    if (result.kind === "infrastructure_error") {
      assert.equal(result.code, "invalid_policy");
      assert.equal(result.cleanup.succeeded, true);
      assert.equal(result.retryable, false);
    }
    assert.ok(
      calls.some((c) => c.startsWith("DELETE ") && c.includes(containerId)),
    );
  });
}

test("runner preserves a pre-existing run-id owner instead of reclaiming it", async () => {
  const { result, calls } = await withEngine({ existing: true });
  assert.equal(result.kind, "infrastructure_error");
  if (result.kind === "infrastructure_error") {
    assert.equal(result.code, "invalid_request");
    assert.equal(result.cleanup.attempted, false);
    assert.deepEqual(result.cleanup.remainingContainerIds, [containerId]);
  }
  assert.equal(calls.length, 1);
});

test("runner rejects a non-Linux daemon without inspecting or starting its image", async () => {
  const { result, calls } = await withEngine({ daemonOs: "windows" });
  assert.equal(result.kind, "infrastructure_error");
  if (result.kind === "infrastructure_error")
    assert.equal(result.code, "invalid_policy");
  assert.ok(
    !calls.some((c) => c.includes("/images/") || c.startsWith("POST ")),
  );
});

test("runner refuses an incompatible judge image protocol before container creation", async () => {
  const { result, calls } = await withEngine({ imageProtocol: "old" });
  assert.equal(result.kind, "infrastructure_error");
  if (result.kind === "infrastructure_error")
    assert.equal(result.code, "invalid_policy");
  assert.ok(!calls.some((c) => c.startsWith("POST ")));
});
