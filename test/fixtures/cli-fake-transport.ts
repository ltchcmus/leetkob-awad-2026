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
  let requestId = "request-fixture";
  let content: string | undefined;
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
    case "broken-json":
      content = '{"results":[';
      break;
    case "markdown-result":
      content = "```json\n" + JSON.stringify({ results }) + "\n```";
      break;
    case "prose-result":
      content = "Here is the assessment.\n" + JSON.stringify({ results });
      break;
    case "omitted-constraint":
      results = [];
      break;
    case "wrong-evidence-shape":
      results = [{ constraintId: "S1", verdict: "pass", evidence: null }];
      break;
    case "unexpected-verdict-field":
      results = [
        { constraintId: "S1", verdict: "pass", evidence: [], extra: true },
      ];
      break;
    case "multi-evidence":
      results = [
        {
          constraintId: "S1",
          verdict: "violation",
          evidence: [
            { line: 1, text: "int result = 0;" },
            { line: 3, text: "  return result;" },
          ],
        },
      ];
      break;
    case "hard-rule-override":
      results = [{ constraintId: "H1", verdict: "pass", evidence: [] }];
      break;
    case "refusal":
      return Response.json({
        choices: [{ finish_reason: "content_filter", message: {} }],
      });
    case "unsupported-verdict":
      results = [{ constraintId: "S1", verdict: "accepted", evidence: [] }];
      break;
    case "no-violation-evidence":
      results = [{ constraintId: "S1", verdict: "violation", evidence: [] }];
      break;
    case "bad-line-type":
      results = [
        {
          constraintId: "S1",
          verdict: "violation",
          evidence: [
            { line: 2.5, text: "int sum(int a,int b) { return a+b; }" },
          ],
        },
      ];
      break;
    case "comment-evidence":
      results = [
        {
          constraintId: "S1",
          verdict: "violation",
          evidence: [{ line: 1, text: "// private comment sentinel" }],
        },
      ];
      break;
    case "real-line-wrong-number":
      results = [
        {
          constraintId: "S1",
          verdict: "violation",
          evidence: [{ line: 1, text: "int sum(int a,int b) { return a+b; }" }],
        },
      ];
      break;
    case "exact-evidence":
      results = [
        {
          constraintId: "S1",
          verdict: "violation",
          evidence: [{ line: 2, text: "int sum(int a,int b) { return a+b; }" }],
        },
      ];
      break;
    case "untrusted-request-id":
      requestId = process.env.GROQ_API_KEY!;
      break;
  }
  return Response.json(
    {
      id: "response-fixture",
      choices: [
        {
          finish_reason: "stop",
          message: { content: content ?? JSON.stringify({ results }) },
        },
      ],
      usage: { prompt_tokens: 220, completion_tokens: 35 },
    },
    { headers: { "x-request-id": requestId } },
  );
};
