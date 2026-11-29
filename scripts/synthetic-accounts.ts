import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { syntheticAuthenticator } from "../src/auth.ts";
import type { SyntheticAccount } from "../src/auth.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";

export const accountsPath = "data/pa3-synthetic/accounts.json";
const principals = {
  admin: { id: "synthetic-admin", role: "admin" },
  ta: { id: "synthetic-ta-a", role: "ta" },
  foreign: { id: "synthetic-ta-b", role: "ta" },
  student: { id: "synthetic-student-a", role: "student" },
  other: { id: "synthetic-student-b", role: "student" },
} as const;

export function seedSyntheticAccounts(repo: WorkflowRepository) {
  for (const principal of Object.values(principals))
    repo.provisionUser(principal);
  const getClass = (name: string) => {
    const rows = repo.db
      .prepare("SELECT id FROM classes WHERE name=?")
      .all(name);
    if (rows.length > 1) throw new Error("Ambiguous synthetic class");
    return rows.length
      ? Number(rows[0]!.id)
      : repo.createClass(principals.admin, name);
  };
  const classId = getClass("PA3 Synthetic Class A");
  const foreignClassId = getClass("PA3 Synthetic Class B");
  repo.assignTa(principals.admin, classId, principals.ta.id);
  repo.assignTa(principals.admin, foreignClassId, principals.foreign.id);
  repo.enrollStudent(principals.ta, classId, principals.student.id);
  repo.enrollStudent(principals.ta, classId, principals.other.id);
  return { principals, classId, foreignClassId };
}

export function readSyntheticAccounts(path = accountsPath): SyntheticAccount[] {
  const accounts = JSON.parse(readFileSync(path, "utf8")) as SyntheticAccount[];
  const expected = Object.values(principals);
  if (
    !Array.isArray(accounts) ||
    accounts.length !== expected.length ||
    expected.some(
      (principal) =>
        !accounts.some(
          (row) =>
            row?.principal?.id === principal.id &&
            row.principal.role === principal.role &&
            /^[a-f0-9]{64}$/u.test(row.token),
        ),
    )
  )
    throw new Error("Invalid synthetic account file");
  return accounts;
}

if (import.meta.main) {
  const dbPath = "data/pa3-synthetic/app.db";
  mkdirSync(dirname(dbPath), { recursive: true });
  const repo = new WorkflowRepository(dbPath);
  try {
    const { classId, foreignClassId } = seedSyntheticAccounts(repo);
    const accounts = Object.values(principals).map((principal) => ({
      principal,
      token: randomBytes(32).toString("hex"),
    }));
    try {
      writeFileSync(accountsPath, JSON.stringify(accounts, null, 2), {
        flag: "wx",
        mode: 0o600,
      });
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("code" in error) ||
        error.code !== "EEXIST"
      )
        throw error;
    }
    syntheticAuthenticator(readSyntheticAccounts());
    console.info(
      JSON.stringify({ dbPath, accountsPath, classId, foreignClassId }),
    );
  } finally {
    repo.close();
  }
}
