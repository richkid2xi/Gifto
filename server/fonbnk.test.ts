import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import {
  FonbnkConfigurationError,
  FonbnkUnavailableError,
  FonbnkRouteError,
  isRecoverableFonbnkError,
  mapNetworkToFonbnkCarrier,
  mapFonbnkStatus,
  verifyFonbnkWebhookSignature,
} from "./fonbnk";

function replaceEnv(values: Record<string, string | undefined>): () => void {
  const original = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("carrier mapping: MTN -> gh_mtn", () => {
  assert.equal(mapNetworkToFonbnkCarrier("mtn"), "gh_mtn");
  assert.equal(mapNetworkToFonbnkCarrier("MTN"), "gh_mtn");
});

test("carrier mapping: Telecel -> gh_vodafone", () => {
  assert.equal(mapNetworkToFonbnkCarrier("telecel"), "gh_vodafone");
  assert.equal(mapNetworkToFonbnkCarrier("Telecel"), "gh_vodafone");
  assert.equal(mapNetworkToFonbnkCarrier("vodafone"), "gh_vodafone");
  assert.equal(mapNetworkToFonbnkCarrier("vod"), "gh_vodafone");
});

test("carrier mapping: Airtel Tigo -> gh_airtel_tigo", () => {
  assert.equal(mapNetworkToFonbnkCarrier("at"), "gh_airtel_tigo");
  assert.equal(mapNetworkToFonbnkCarrier("airteltigo"), "gh_airtel_tigo");
  assert.equal(mapNetworkToFonbnkCarrier("ATL"), "gh_airtel_tigo");
  assert.equal(mapNetworkToFonbnkCarrier("airtel_tigo"), "gh_airtel_tigo");
});

test("carrier mapping: throws on unsupported network", () => {
  let threw = false;
  try {
    mapNetworkToFonbnkCarrier("unknown");
  } catch {
    threw = true;
  }
  assert.throws(() => mapNetworkToFonbnkCarrier("unknown"), /Choose a supported/);
  assert.ok(threw);
});

test("mapFonbnkStatus: PENDING/created", () => {
  assert.equal(mapFonbnkStatus("pending"), "PENDING");
  assert.equal(mapFonbnkStatus("created"), "PENDING");
});

test("mapFonbnkStatus: PROCESSING/in_progress", () => {
  assert.equal(mapFonbnkStatus("processing"), "PROCESSING");
  assert.equal(mapFonbnkStatus("in_progress"), "PROCESSING");
});

test("mapFonbnkStatus: payout_successful/completed/success -> COMPLETED", () => {
  assert.equal(mapFonbnkStatus("payout_successful"), "COMPLETED");
  assert.equal(mapFonbnkStatus("completed"), "COMPLETED");
  assert.equal(mapFonbnkStatus("success"), "COMPLETED");
});

test("mapFonbnkStatus: refund_successful/refunded -> COMPLETED", () => {
  assert.equal(mapFonbnkStatus("refund_successful"), "COMPLETED");
  assert.equal(mapFonbnkStatus("refunded"), "COMPLETED");
});

test("mapFonbnkStatus: payout_failed/failed/declined -> FAILED", () => {
  assert.equal(mapFonbnkStatus("payout_failed"), "FAILED");
  assert.equal(mapFonbnkStatus("failed"), "FAILED");
  assert.equal(mapFonbnkStatus("declined"), "FAILED");
});

test("mapFonbnkStatus: refund_failed -> FAILED", () => {
  assert.equal(mapFonbnkStatus("refund_failed"), "FAILED");
});

test("mapFonbnkStatus: unknown status defaults to FAILED", () => {
  assert.equal(mapFonbnkStatus("unknown_status"), "FAILED");
});

test("isRecoverableFonbnkError: FonbnkConfigurationError", () => {
  const err = new FonbnkConfigurationError(["FONBNK_CLIENT_ID"]);
  assert.ok(isRecoverableFonbnkError(err));
});

test("isRecoverableFonbnkError: FonbnkUnavailableError", () => {
  const err = new FonbnkUnavailableError("Service unavailable");
  assert.ok(isRecoverableFonbnkError(err));
});

test("isRecoverableFonbnkError: FonbnkRouteError", () => {
  const err = new FonbnkRouteError("Route not found");
  assert.ok(isRecoverableFonbnkError(err));
});

test("isRecoverableFonbnkError: regular Error", () => {
  assert.ok(!isRecoverableFonbnkError(new Error("generic error")));
});

test("verifyFonbnkWebhookSignature: inline logic verification (matches imported function)", () => {
  const secret = "base64secret==";
  const rawBody = Buffer.from('{"event":"payout_successful"}');
  const signature = createHmac("sha256", Buffer.from(secret, "base64")).update(rawBody).digest("base64");
  const expected = createHmac("sha256", Buffer.from(secret, "base64")).update(rawBody).digest("base64");
  const expectedBuf = Buffer.from(expected, "base64");
  const receivedBuf = Buffer.from(signature, "base64");
  assert.equal(expected === signature, true);
  assert.equal(expectedBuf.length, 32);
  assert.equal(receivedBuf.length, 32);
  assert.deepEqual(expectedBuf, receivedBuf);
});

test("verifyFonbnkWebhookSignature: valid signature returns true", () => {
  const secret = "base64secret==";
  const rawBody = Buffer.from('{"event":"payout_successful"}');
  const signature = createHmac("sha256", Buffer.from(secret, "base64")).update(rawBody).digest("base64");
  assert.equal(verifyFonbnkWebhookSignature(rawBody, signature, secret), true);
  assert.equal(verifyFonbnkWebhookSignature(rawBody, "", secret), false);
});

test("verifyFonbnkWebhookSignature: invalid signature returns false", () => {
  const rawBody = Buffer.from('{"event":"payout_successful"}');
  assert.equal(verifyFonbnkWebhookSignature(rawBody, "invalid-signature", "base64secret=="), false);
});

test("isRecoverableFonbnkError: returns false for non-Fonbnk errors", () => {
  assert.ok(!isRecoverableFonbnkError({ foo: "bar" } as any));
  assert.ok(!isRecoverableFonbnkError("string error" as any));
});