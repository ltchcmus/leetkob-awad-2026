import { isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { WorkflowRepository } from "../db/workflow-repository.ts";
import { processOneJob } from "./worker.ts";
import type { PipelineAdapters, WorkerEvent } from "./types.ts";
import { Operations } from "../observability.ts";
import { groqQuotaAccounts, readGroqCredential } from "./groq-credential.ts";

function integer(
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error("Invalid worker configuration");
  return value;
}

async function openRepository(path: string): Promise<WorkflowRepository> {
  const deadline = performance.now() + 5_000;
  for (;;) {
    try {
      return new WorkflowRepository(path);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("errcode" in error) ||
        (error.errcode !== 5 && error.errcode !== 6) ||
        performance.now() >= deadline
      )
        throw error;
      console.info(JSON.stringify({ event: "worker.storage_open_busy" }));
      await delay(250);
    }
  }
}

async function main(): Promise<void> {
  const databasePath = process.env.DATABASE_PATH;
  const adapterPath = process.env.WORKER_ADAPTER_MODULE;
  if (
    !databasePath ||
    databasePath === ":memory:" ||
    !adapterPath ||
    !isAbsolute(adapterPath)
  )
    throw new Error(
      "Persistent database and explicit trusted adapter module required",
    );
  const module = (await import(pathToFileURL(adapterPath).href)) as {
    adapters?: PipelineAdapters;
  };
  if (
    !module.adapters ||
    typeof module.adapters.runInSandbox !== "function" ||
    typeof module.adapters.checkSubmission !== "function"
  )
    throw new Error("Invalid adapter module");
  const leaseMs = integer("WORKER_LEASE_MS", 30_000, 100, 3_600_000);
  const once = process.env.WORKER_ONCE === "1";
  const concurrency = once ? 1 : integer("WORKER_CONCURRENCY", 1, 1, 4);
  const pollMs = integer("WORKER_POLL_MS", 250, 10, 60_000);
  const adapterTimeoutMs = integer(
    "WORKER_ADAPTER_TIMEOUT_MS",
    300_000,
    1,
    3_600_000,
  );
  const repo = await openRepository(databasePath);
  const operations = new Operations(repo.db);
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  const log = (event: WorkerEvent) => console.info(JSON.stringify(event));
  try {
    log({ event: "worker.ready" });
    const adapters = module.adapters;
    const credentialPath =
      process.env.MODEL_OFF === "0"
        ? process.env.GROQ_CREDENTIAL_FILE
        : undefined;
    const groqProfiles = credentialPath ? groqQuotaAccounts() : [];
    const runLane = async () => {
      const workerId = randomUUID();
      let preferModel = true;
      while (!stop.signal.aborted) {
        const account = credentialPath
          ? (readGroqCredential(credentialPath, groqProfiles)?.account ??
            "default")
          : undefined;
        const result = await processOneJob(repo, adapters, {
          workerId,
          leaseMs,
          adapterTimeoutMs,
          preferModel,
          ...(account && { groqQuotaAccount: account }),
          signal: stop.signal,
          onEvent: log,
          operations,
        });
        // Give due semantic work a turn without starving newly queued judge work.
        if (result !== "idle") preferModel = !preferModel;
        if (result === "quarantined")
          throw new Error("Operator reconciliation is required");
        if (once) break;
        if (result === "idle" || result === "retry") {
          try {
            await delay(pollMs, undefined, { signal: stop.signal });
          } catch {
            if (!stop.signal.aborted) throw new Error("Worker polling failed");
          }
        }
      }
    };
    const lanes = await Promise.allSettled(
      Array.from({ length: concurrency }, () =>
        runLane().catch((error: unknown) => {
          stop.abort();
          throw error;
        }),
      ),
    );
    if (lanes.some((lane) => lane.status === "rejected"))
      throw new Error("Worker lane failed");
  } finally {
    process.removeListener("SIGTERM", shutdown);
    process.removeListener("SIGINT", shutdown);
    repo.close();
  }
}

try {
  await main();
} catch {
  console.error(
    JSON.stringify({
      event: "worker.failed",
      code: "worker_configuration_or_storage_error",
    }),
  );
  process.exitCode = 1;
}
