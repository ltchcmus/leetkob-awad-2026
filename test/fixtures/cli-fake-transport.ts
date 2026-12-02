import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";

const output = process.env.CLI_FAKE_LOG;
if (!output) throw new Error("Fake CLI transport requires a capture file");

// This hook runs exclusively in a subprocess using synthetic data and credentials.
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(init?.method, "POST");
  const body = JSON.parse(String(init.body)) as {
    messages: { content: string }[];
  };
  const prompt = body.messages[1]!.content;
  appendFileSync(output, JSON.stringify({ url: String(url), prompt }) + "\n");
  let results: unknown = [
    { constraintId: "S1", verdict: "pass", evidence: [] },
  ];
  switch (process.env.CLI_FAKE_MODE) {
    case "transport":
      throw new Error("synthetic transport disconnected");
    case "rate":
      return new Response("{}", {
        status: 429,
        headers: { "retry-after": "1" },
      });
    case "unavailable":
      return new Response("{}", { status: 503 });
    case "timeout":
      return new Promise((_resolve, reject) =>
        init.signal!.addEventListener(
          "abort",
          () => reject(new Error("synthetic abort")),
          { once: true },
        ),
      );
    case "wrong-evidence":
      results = [
        {
          constraintId: "S1",
          verdict: "violation",
          evidence: [{ line: 2, text: "void absent() {}" }],
        },
      ];
      break;
    case "unknown-id":
      results = [{ constraintId: "wrong", verdict: "pass", evidence: [] }];
      break;
    case "duplicate-id":
      results = [results, results].flat();
      break;
    case "deduction":
      results = [
        { constraintId: "S1", verdict: "pass", evidence: [], deduction: 10 },
      ];
      break;
    case "malformed":
      results = "invalid";
      break;
  }
  return Response.json(
    {
      id: "response-fixture",
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify({ results }) },
        },
      ],
      usage: { prompt_tokens: 220, completion_tokens: 35 },
    },
    { headers: { "x-request-id": "request-fixture" } },
  );
};
