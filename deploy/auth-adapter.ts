import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import type { Principal } from "../src/repository.ts";

export function accountAuthenticator(value: unknown) {
  if (!Array.isArray(value) || !value.length)
    throw new Error("Accounts required");
  const seen = new Set<string>();
  const accounts = value.map(
    (row: { tokenHash: string; principal: Principal }) => {
      if (
        !row ||
        !/^[a-f0-9]{64}$/.test(row.tokenHash) ||
        seen.has(row.tokenHash) ||
        !row.principal ||
        typeof row.principal.id !== "string" ||
        !row.principal.id ||
        !["admin", "ta", "student"].includes(row.principal.role)
      )
        throw new Error("Invalid account record");
      seen.add(row.tokenHash);
      return {
        hash: Buffer.from(row.tokenHash, "hex"),
        principal: { ...row.principal },
      };
    },
  );
  return (request: IncomingMessage): Principal | undefined => {
    const header = request.headers.authorization;
    if (!header || !/^Bearer [^\s]{32,256}$/.test(header)) return;
    const hash = createHash("sha256").update(header.slice(7)).digest();
    let principal: Principal | undefined;
    for (const account of accounts) {
      if (timingSafeEqual(hash, account.hash)) principal = account.principal;
    }
    return principal;
  };
}

export function loadAuthenticator() {
  const path = process.env.AUTH_ACCOUNTS_PATH;
  if (!path?.startsWith("/")) throw new Error("Absolute account path required");
  return accountAuthenticator(JSON.parse(readFileSync(path, "utf8")));
}
