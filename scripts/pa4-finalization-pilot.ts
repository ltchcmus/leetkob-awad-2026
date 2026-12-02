import { spawnSync, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Entry = {
  category: string;
  file: string;
  expected: number;
  names?: string[];
};
const manifest = JSON.parse(
  readFileSync("test/fixtures/pa4-finalization-pilot.json", "utf8"),
) as { expectedTotal: number; entries: Entry[] };
const part = process.argv[2] ?? "offline";
if (!["offline", "sandbox", "frontend"].includes(part))
  throw new Error("Choose offline, sandbox or frontend");
const root = "output/pa4-finalization/pilot";
mkdirSync(root, { recursive: true });
const git =
  process.platform === "win32"
    ? "C:/Program Files/Git/cmd/git.exe"
    : "/usr/bin/git";
const sha = execFileSync(git, ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const entries = manifest.entries.filter((e) => {
  if (part === "sandbox") return e.category === "SAN";
  if (part === "frontend") return e.category === "UI";
  return !["SAN", "UI"].includes(e.category);
});
const escape = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
const results = [];
for (const [index, e] of entries.entries()) {
  const pattern = e.names
    ? "^(?:" + e.names.map(escape).join("|") + ")$"
    : undefined;
  const ui = e.category === "UI";
  const uiReport = resolve(root, "frontend-result.json");
  const args = ui
    ? [
        "node_modules/vitest/vitest.mjs",
        "run",
        e.file.replace("frontend/", ""),
        "--reporter=json",
        "--outputFile=" + uiReport,
        ...(pattern ? ["-t", pattern] : []),
      ]
    : [
        "--test",
        "--test-concurrency=1",
        "--test-reporter=tap",
        ...(pattern ? ["--test-name-pattern=" + pattern] : []),
        e.file,
      ];
  const run = spawnSync(process.execPath, args, {
    cwd: ui ? "frontend" : process.cwd(),
    env: { ...process.env, MODEL_OFF: "1" },
    encoding: "utf8",
    timeout: 300000,
    windowsHide: true,
  });
  const log = run.stdout + run.stderr;
  writeFileSync(`${root}/${part}-${index}.txt`, log);
  const number = (label: string) =>
    Number(
      new RegExp("^# " + label + String.raw` (\d+)$`, "mu").exec(
        run.stdout,
      )?.[1] ?? 0,
    );
  let passed = number("pass"),
    failed = number("fail"),
    skipped = number("skipped"),
    tests = number("tests");
  if (ui && run.status === 0) {
    const report = JSON.parse(readFileSync(uiReport, "utf8"));
    passed = report.numPassedTests;
    failed = report.numFailedTests;
    // Vitest reports deliberately unselected cases as pending; count selected skips only.
    skipped = report.testResults
      .flatMap(
        (suite: { assertionResults: { fullName: string; status: string }[] }) =>
          suite.assertionResults,
      )
      .filter(
        (test: { fullName: string; status: string }) =>
          (!pattern || new RegExp(pattern, "u").test(test.fullName)) &&
          ["pending", "skipped"].includes(test.status),
      ).length;
    tests = passed + failed;
  }
  const blocked = run.error || tests === 0 ? e.expected : 0;
  const accepted =
    run.status === 0 &&
    passed === e.expected &&
    failed === 0 &&
    !blocked &&
    (!skipped || ui);
  const row = {
    ...e,
    sha,
    exitCode: run.status,
    tests,
    passed,
    failed,
    skipped,
    blocked,
    accepted,
    log: `${part}-${index}.txt`,
  };
  results.push(row);
  console.info(
    `${e.category} ${e.file}: ${passed}/${e.expected} pass, ${failed} fail, ${blocked} blocked`,
  );
  writeFileSync(
    `${root}/${part}.json`,
    JSON.stringify(
      {
        sha,
        part,
        expected: entries.reduce((n, e) => n + e.expected, 0),
        results,
        accepted: results.every((r) => r.accepted),
      },
      null,
      2,
    ) + "\n",
  );
}
process.exitCode = results.every((r) => r.accepted) ? 0 : 1;
