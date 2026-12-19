import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app.ts";
import { demoAuthenticator, PersistentAuthenticator } from "./auth.ts";
import { WorkflowRepository } from "./db/workflow-repository.ts";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import type { AppOptions } from "./app.ts";
import { Operations } from "./observability.ts";
import { groqQuotaAccounts } from "./worker/groq-credential.ts";

const token = process.env.DEMO_AUTH_TOKEN ?? "";
const host = process.env.HOST ?? "127.0.0.1";
const adapterPath = process.env.AUTH_ADAPTER_MODULE;
if (adapterPath && !isAbsolute(adapterPath))
  throw new Error("Trusted auth adapter must use an absolute path");
const requiresTrustedAdapter =
  process.env.NODE_ENV === "production" ||
  (host !== "127.0.0.1" && host !== "::1");
if (!adapterPath && requiresTrustedAdapter)
  throw new Error(
    "A trusted authentication adapter is required outside loopback development.",
  );
const authenticate: AppOptions["authenticate"] = adapterPath
  ? (await import(pathToFileURL(adapterPath).href)).authenticate
  : demoAuthenticator(token);
if (typeof authenticate !== "function")
  throw new Error("Invalid trusted authentication adapter");
const databasePath = process.env.DATABASE_PATH ?? "data/leetkob.db";
const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be 1 through 65535.");
mkdirSync(dirname(databasePath), { recursive: true });
const repository = new WorkflowRepository(databasePath);
const operations = new Operations(repository.db);
const groqPath = process.env.GROQ_CREDENTIAL_FILE;
const groqOperator = process.env.GROQ_CREDENTIAL_OPERATOR_ID;
if (groqPath && !isAbsolute(groqPath))
  throw new Error("GROQ_CREDENTIAL_FILE must be absolute");
const monitor = setInterval(() => operations.updateSlo(), 30_000);
monitor.unref();
const server = createApp({
  repository,
  authenticate,
  operations,
  ...(groqPath &&
    groqOperator && {
      groqCredential: {
        path: groqPath,
        operatorId: groqOperator,
        accounts: groqQuotaAccounts(),
      },
    }),
  ...(process.env.OPS_READ_TOKEN && {
    observerToken: process.env.OPS_READ_TOKEN,
  }),
  sessionAuthenticator: new PersistentAuthenticator(repository.db, {
    registrationEnabled: process.env.STUDENT_REGISTRATION_ENABLED === "true",
    secureCookies: process.env.NODE_ENV === "production",
  }),
});
server.listen(port, host, () => {
  console.info(`LeeTKOB demo listening on ${host}:${port}.`);
});
function shutdown(): void {
  clearInterval(monitor);
  server.close(() => {
    repository.close();
  });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
