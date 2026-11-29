import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { test } from "node:test";
import { accountAuthenticator } from "../deploy/auth-adapter.ts";

test("deployment accounts authenticate only provisioned hashes and roles", () => {
  const token = "fixture-" + "a".repeat(40);
  const record = {
    tokenHash: createHash("sha256").update(token).digest("hex"),
    principal: { id: "ta-A", role: "ta" as const },
  };
  const auth = accountAuthenticator([record]);
  const request = (header?: string) =>
    ({ headers: { authorization: header } }) as IncomingMessage;
  assert.deepEqual(auth(request("Bearer " + token)), record.principal);
  assert.equal(auth(request()), undefined);
  assert.equal(auth(request("Bearer " + "b".repeat(48))), undefined);
  assert.equal(auth(request("Bearer ta-A")), undefined);
  assert.throws(() => accountAuthenticator([record, record]));
  assert.throws(() =>
    accountAuthenticator([{ ...record, principal: { id: "x", role: "root" } }]),
  );
  assert.throws(() => accountAuthenticator([]));
});
