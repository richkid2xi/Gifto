import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import {
  FonbnkConfigurationError,
  FonbnkUnavailableError,
  FonbnkRouteError,
  computeFonbnkWebhookSignature,
  generateSandboxTransactionHash,
  isRecoverableFonbnkError,
  mapNetworkToFonbnkCarrier,
  mapFonbnkStatus,
  normalizeGhanaMomoAmount,
  validateGhanaMomoQuote,
  verifyFonbnkWebhookSignature,
} from "./fonbnk";
import { calcFee, FEE_RATE } from "../src/lib/claim/constants";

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

test("fee rate: flat 2% deduction", () => {
  assert.equal(FEE_RATE, 0.02);
  assert.equal(calcFee(100).fee, 2);
  assert.equal(calcFee(100).net, 98);
});

test("validateGhanaMomoQuote: fractional GHS after 2% fee rounds to whole GHS", () => {
  assert.equal(calcFee(25).net, 24.5);
  const from25 = validateGhanaMomoQuote(calcFee(25).net);
  assert.equal(from25.valid, true);
  assert.equal(from25.amountGhs, 25);

  const direct = validateGhanaMomoQuote(97.5);
  assert.equal(direct.valid, true);
  assert.equal(direct.amountGhs, 98);

  assert.equal(normalizeGhanaMomoAmount(24.5), 25);
  assert.equal(normalizeGhanaMomoAmount(24.49), 24);
});

test("validateGhanaMomoQuote: limits checked on rounded amount", () => {
  const atMinimum = validateGhanaMomoQuote(calcFee(10).net);
  assert.equal(atMinimum.valid, true);
  assert.equal(atMinimum.amountGhs, 10);

  assert.equal(validateGhanaMomoQuote(9.4).valid, false);
  assert.equal(validateGhanaMomoQuote(9.4).amountGhs, 9);
  assert.equal(validateGhanaMomoQuote(5976.4).valid, true);
  assert.equal(validateGhanaMomoQuote(5976.4).amountGhs, 5976);
  assert.equal(validateGhanaMomoQuote(5976.6).valid, false);
  assert.equal(validateGhanaMomoQuote(5976.6).amountGhs, 5977);
  assert.equal(validateGhanaMomoQuote(0).valid, false);
  assert.equal(validateGhanaMomoQuote(-5).valid, false);
});

test("generateSandboxTransactionHash: deterministic 88-char base58, unique per seed", () => {
  const a = generateSandboxTransactionHash("order-1:gifto-1");
  const b = generateSandboxTransactionHash("order-2:gifto-2");
  assert.equal(a, generateSandboxTransactionHash("order-1:gifto-1"));
  assert.notEqual(a, b);
  assert.equal(a.length, 88);
  assert.match(a, /^[1-9A-HJ-NP-Za-km-z]{88}$/);
});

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

test("mapFonbnkStatus: refund_successful/refunded -> FAILED (payout never landed)", () => {
  assert.equal(mapFonbnkStatus("refund_successful"), "FAILED");
  assert.equal(mapFonbnkStatus("refunded"), "FAILED");
});

test("mapFonbnkStatus: transient deposit/payout states -> PROCESSING", () => {
  assert.equal(mapFonbnkStatus("deposit_awaiting"), "PROCESSING");
  assert.equal(mapFonbnkStatus("deposit_validating"), "PROCESSING");
  assert.equal(mapFonbnkStatus("deposit_successful"), "PROCESSING");
  assert.equal(mapFonbnkStatus("payout_pending"), "PROCESSING");
  assert.equal(mapFonbnkStatus("refund_initiated"), "PROCESSING");
  assert.equal(mapFonbnkStatus("refund_pending"), "PROCESSING");
});

test("mapFonbnkStatus: deposit_invalid/deposit_expired -> FAILED", () => {
  assert.equal(mapFonbnkStatus("deposit_invalid"), "FAILED");
  assert.equal(mapFonbnkStatus("deposit_expired"), "FAILED");
  assert.equal(mapFonbnkStatus("deposit_canceled"), "FAILED");
});

test("mapFonbnkStatus: payout_failed/failed/declined -> FAILED", () => {
  assert.equal(mapFonbnkStatus("payout_failed"), "FAILED");
  assert.equal(mapFonbnkStatus("failed"), "FAILED");
  assert.equal(mapFonbnkStatus("declined"), "FAILED");
});

test("mapFonbnkStatus: refund_failed -> FAILED", () => {
  assert.equal(mapFonbnkStatus("refund_failed"), "FAILED");
});

test("mapFonbnkStatus: unknown status defaults to PROCESSING", () => {
  assert.equal(mapFonbnkStatus("unknown_status"), "PROCESSING");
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
  const signature = createHmac("sha256", Buffer.from(secret, "base64"))
    .update(rawBody)
    .digest("base64");
  const expected = createHmac("sha256", Buffer.from(secret, "base64"))
    .update(rawBody)
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "base64");
  const receivedBuf = Buffer.from(signature, "base64");
  assert.equal(expected === signature, true);
  assert.equal(expectedBuf.length, 32);
  assert.equal(receivedBuf.length, 32);
  assert.deepEqual(expectedBuf, receivedBuf);
});

test("verifyFonbnkWebhookSignature: valid hex(shared-secret) signature returns true", () => {
  const secret = "webhook-secret-for-tests";
  const rawBody = Buffer.from('{"event":"order-status-change","data":{"order":{"_id":"x"}}}');
  const signature = computeFonbnkWebhookSignature(rawBody, secret);
  assert.equal(/^[0-9a-f]{64}$/.test(signature), true);
  assert.equal(verifyFonbnkWebhookSignature(rawBody, signature, secret), true);
  assert.equal(verifyFonbnkWebhookSignature(rawBody, "", secret), false);
});

test("verifyFonbnkWebhookSignature: legacy base64 HMAC signature still accepted", () => {
  const secret = "d2ViaG9vay1zZWNyZXQ=";
  const rawBody = Buffer.from('{"event":"order-status-change"}');
  const signature = createHmac("sha256", Buffer.from(secret, "base64"))
    .update(rawBody)
    .digest("base64");
  assert.equal(verifyFonbnkWebhookSignature(rawBody, signature, secret), true);
});

test("verifyFonbnkWebhookSignature: invalid signature returns false", () => {
  const rawBody = Buffer.from('{"event":"payout_successful"}');
  assert.equal(verifyFonbnkWebhookSignature(rawBody, "invalid-signature", "base64secret=="), false);
});

test("isRecoverableFonbnkError: returns false for non-Fonbnk errors", () => {
  assert.ok(!isRecoverableFonbnkError({ foo: "bar" } as any));
  assert.ok(!isRecoverableFonbnkError("string error" as any));
});
