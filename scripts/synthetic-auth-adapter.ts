import { syntheticAuthenticator } from "../src/auth.ts";
import { readSyntheticAccounts } from "./synthetic-accounts.ts";
if (
  process.env.NODE_ENV === "production" ||
  !["127.0.0.1", "::1"].includes(process.env.HOST ?? "127.0.0.1")
)
  throw new Error(
    "Synthetic walkthrough authentication is limited to loopback development",
  );
export const authenticate = syntheticAuthenticator(readSyntheticAccounts());
