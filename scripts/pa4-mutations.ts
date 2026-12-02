import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const guards = {
  schema: "invalid verdict fails closed",
  evidence: "wrong evidence text fails closed",
  timeout: "a late valid response cannot outrun",
  budget: "budget, quota and MODEL_OFF deny dispatch",
  deduction: "attempted deduction fails closed",
};
const [output, only] = process.argv.slice(2);
if (!output || (only && !Object.hasOwn(guards, only)))
  throw new Error("Usage: pa4-mutations.ts fresh-output [guard]");
mkdirSync(output);
let failed = false;
for (const [guard, pattern] of Object.entries(guards)) {
  if (only && guard !== only) continue;
  const execute = (mutate: boolean) => {
    const env = { ...process.env, MODEL_OFF: "1" };
    delete (env as NodeJS.ProcessEnv).LEETKOB_MUTATION;
    if (mutate) (env as NodeJS.ProcessEnv).LEETKOB_MUTATION = guard;
    const args = [
      ...(mutate ? ["--import", "./test/fixtures/mutation-hook.mjs"] : []),
      "--test",
      "--test-reporter=tap",
      "--test-name-pattern=" + pattern,
      "test/model-guards.test.ts",
    ];
    return spawnSync(process.execPath, args, {
      env,
      encoding: "utf8",
      timeout: 15000,
      windowsHide: true,
    });
  };
  const baseline = execute(false),
    mutant = execute(true),
    restored = execute(false);
  const assertionFailure =
    mutant.status !== 0 &&
    mutant.status !== null &&
    /AssertionError|ERR_ASSERTION/.test(mutant.stdout + mutant.stderr);
  const held =
    baseline.status === 0 && assertionFailure && restored.status === 0;
  for (const [name, r] of [
    ["baseline", baseline],
    ["mutant", mutant],
    ["restored", restored],
  ] as const)
    writeFileSync(
      join(output, guard + "-" + name + ".txt"),
      r.stdout + r.stderr,
    );
  writeFileSync(
    join(output, guard + ".json"),
    JSON.stringify(
      {
        guard,
        baseline: baseline.status,
        mutant: mutant.status,
        restored: restored.status,
        assertionFailure,
        held,
      },
      null,
      2,
    ) + "\n",
  );
  console.info(guard, held ? "PASS" : "FAIL");
  if (!held) failed = true;
}
process.exitCode = failed ? 1 : 0;
