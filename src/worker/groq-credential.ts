import { createHash, randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";

export function validGroqKey(value: unknown): value is string {
  return typeof value === "string" && /^gsk_[A-Za-z0-9]{30,150}$/u.test(value);
}

export function groqQuotaAccounts(env = process.env): string[] {
  const accounts = (env.GROQ_APPROVED_QUOTA_ACCOUNTS ?? "")
    .split(",")
    .filter(Boolean);
  if (accounts.some((account) => !/^[a-z0-9][a-z0-9_-]{0,39}$/u.test(account)))
    throw new Error("Invalid approved Groq quota account");
  return [...new Set(["default", ...accounts])];
}

export function readGroqCredential(
  path: string,
  accounts: readonly string[],
):
  | { key: string; account: string; bindings: Record<string, string> }
  | undefined {
  if (!isAbsolute(path))
    throw new Error("Expected an absolute credential path");
  try {
    const {
      key,
      account,
      bindings = {},
    } = JSON.parse(readFileSync(path, "utf8")) as {
      key: unknown;
      account: unknown;
      bindings?: Record<string, string>;
    };
    if (
      !validGroqKey(key) ||
      typeof account !== "string" ||
      !accounts.includes(account) ||
      Object.entries(bindings).some(
        ([hash, scope]) =>
          !/^[a-f0-9]{64}$/u.test(hash) || typeof scope !== "string",
      )
    )
      throw new Error("Invalid stored Groq credential");
    return { key, account, bindings };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export function replaceGroqCredential(
  path: string,
  key: string,
  account: string,
  accounts: readonly string[],
): boolean {
  if (!isAbsolute(path) || !validGroqKey(key))
    throw new Error("Invalid Groq credential configuration");
  const fingerprint = (value: string) =>
    createHash("sha256").update(value).digest("hex");
  const existing = readGroqCredential(path, accounts);
  const bindings = {
    ...existing?.bindings,
    ...(existing && { [fingerprint(existing.key)]: existing.account }),
  };
  const hash = fingerprint(key);
  if (
    !accounts.includes(account) ||
    (bindings[hash] !== undefined && bindings[hash] !== account)
  )
    return false;
  bindings[hash] = account;
  const temporary = `${path}.${randomUUID()}`;
  try {
    writeFileSync(
      temporary,
      JSON.stringify({ key, account, bindings }) + "\n",
      { flag: "wx", mode: 0o640 },
    );
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
  return true;
}
