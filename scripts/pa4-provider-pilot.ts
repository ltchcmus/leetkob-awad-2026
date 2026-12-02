import { loadModelRouter } from "../src/ai/config.ts";
import { writeFileSync } from "node:fs";
import type { CallLog } from "../src/ai/types.ts";
const logs: CallLog[] = [];
const headers: Record<string, string> = {};
const router = loadModelRouter(process.env, {
  write: (e) => logs.push(e),
  fetch: async (...args: Parameters<typeof fetch>) => {
    const response = await fetch(...args);
    for (const name of [
      "x-ratelimit-limit-requests",
      "x-ratelimit-limit-tokens",
      "x-ratelimit-remaining-requests",
      "x-ratelimit-remaining-tokens",
      "retry-after",
    ]) {
      const value = response.headers.get(name);
      if (value && /^\d+(?:\.\d+)?$/u.test(value)) headers[name] = value;
    }
    return response;
  },
});
if (!router.ready) throw new Error("The approved manual profile is incomplete");
const source =
  "#include <string>\nint main(){\n  std::string message;\n  message += 'x';\n}\n";
const result = await router.evaluate({
  labId: "manual-synthetic-pilot",
  source,
  statement: "Accumulate a short message.",
  constraints: [
    {
      id: "cleanup",
      text: "Release all allocated memory. Destructors count as cleanup.",
    },
  ],
});
const report = {
  kind: "synthetic semantic smoke",
  result,
  logs,
  rateLimitHeaders: headers,
  actualBilling: "unavailable",
};
writeFileSync(
  process.argv[2] ?? "output/c-provider-pilot.json",
  JSON.stringify(report, null, 2) + "\n",
  { flag: "wx", mode: 0o600 },
);
console.info(
  JSON.stringify({
    calls: logs.filter((l) => l.dispatched).length,
    verdict: result[0]?.verdict,
    outcome: logs.at(-1)?.outcome,
    httpStatus: logs.at(-1)?.httpStatus,
  }),
);
