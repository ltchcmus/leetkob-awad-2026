import assert from "node:assert/strict";
import { test } from "node:test";
import { observeFetch } from "../scripts/eval-fetch-observer.ts";
import type { FetchObservation } from "../scripts/eval-fetch-observer.ts";
function recorder() {
  const events: unknown[][] = [];
  const observer: FetchObservation = {
    reserve() {
      events.push(["reserve"]);
      return 0;
    },
    settle(...args) {
      events.push(["settle", ...args]);
    },
    transportFailure(...args) {
      events.push(["transport", ...args]);
    },
  };
  return { events, observer };
}
test("metadata parsing cannot turn an HTML HTTP 503 into a connection failure", async () => {
  const r = recorder();
  const response = await observeFetch(
    async () => new Response("temporary upstream failure", { status: 503 }),
    r.observer,
  )("https://api.groq.com/");
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "temporary upstream failure");
  assert.deepEqual(r.events, [
    ["reserve"],
    ["settle", 0, 503, undefined, "SyntaxError"],
  ]);
});
test("usage observation preserves the original successful response body", async () => {
  const r = recorder();
  const body = JSON.stringify({
    usage: {
      prompt_tokens: 10,
      completion_tokens: 3,
      prompt_tokens_details: { cached_tokens: 8 },
    },
    choices: [],
  });
  const response = await observeFetch(
    async () => new Response(body),
    r.observer,
  )("https://api.groq.com/");
  assert.equal(await response.text(), body);
  assert.deepEqual(r.events[1], [
    "settle",
    0,
    200,
    JSON.parse(body).usage,
    undefined,
  ]);
});
test("a real transport failure preserves its identity and its reserved bound", async () => {
  const r = recorder();
  const failure = new TypeError("synthetic network failure");
  await assert.rejects(
    observeFetch(async () => {
      throw failure;
    }, r.observer)("https://api.groq.com/"),
    (error) => error === failure,
  );
  assert.deepEqual(r.events, [["reserve"], ["transport", 0, "TypeError"]]);
});
test(
  "an oversized observation cannot deadlock the unread original response",
  { timeout: 1000 },
  async () => {
    const r = recorder();
    const body = "x".repeat(150000);
    const response = await observeFetch(
      async () => new Response(body),
      r.observer,
    )("https://api.groq.com/");
    assert.equal(await response.text(), body);
    assert.deepEqual(r.events[1], [
      "settle",
      0,
      200,
      undefined,
      "observer_error",
    ]);
  },
);
