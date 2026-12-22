import assert from "node:assert/strict";
import { test } from "node:test";
import { headersForVerificationSend } from "./email-verify.server.ts";

test("verification send keeps host headers and drops the technician session", () => {
  const source = new Headers({
    host: "tradexa.example",
    cookie: "session=technician",
    authorization: "Bearer technician",
    origin: "https://tradexa.example",
    "x-forwarded-proto": "https",
  });
  const headers = headersForVerificationSend(source);
  assert.equal(headers.get("host"), "tradexa.example");
  assert.equal(headers.get("origin"), "https://tradexa.example");
  assert.equal(headers.get("x-forwarded-proto"), "https");
  assert.equal(headers.get("cookie"), null);
  assert.equal(headers.get("authorization"), null);
});

test("verification send falls back to the local preview host", () => {
  const headers = headersForVerificationSend(null);
  assert.equal(headers.get("host"), "localhost:8080");
  assert.equal(headers.get("cookie"), null);
});
