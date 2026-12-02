/* global process */
import { registerHooks } from "node:module";
import { Buffer } from "node:buffer";
const mutations = {
  schema: [
    "/src/ai/schema.ts",
    'row.verdict !== "unsure")',
    'row.verdict !== "unsure") && false',
  ],
  evidence: ["/src/ai/schema.ts", "entry.text !== visible[index]", "false"],
  timeout: [
    "/src/ai/router.ts",
    "setTimeout(cancel, this.options.timeoutMs)",
    "setTimeout(cancel, 5000)",
  ],
  budget: ["/src/ai/budget.ts", "(used?.calls ?? 0) < this.maxCalls", "true"],
  deduction: ["/src/ai/schema.ts", "Object.keys(row).length !== 3", "false"],
};
const selected = mutations[process.env.LEETKOB_MUTATION];
if (!selected) throw new Error("Unknown controlled mutation");
let applied = false;
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith(selected[0])) return loaded;
    let source =
      Buffer.isBuffer(loaded.source) || loaded.source instanceof Uint8Array
        ? Buffer.from(loaded.source).toString("utf8")
        : String(loaded.source);
    if (!source.includes(selected[1]))
      throw new Error("Mutation anchor no longer matches source");
    source = source.replace(selected[1], selected[2]);
    if (process.env.LEETKOB_MUTATION === "evidence") {
      if (!source.includes("entry.text !== original[index]"))
        throw new Error("Original evidence anchor missing");
      source = source.replace("entry.text !== original[index]", "false");
    }
    applied = true;
    return { ...loaded, source };
  },
});
process.once("exit", () => {
  if (!applied) process.exitCode = 2;
});
