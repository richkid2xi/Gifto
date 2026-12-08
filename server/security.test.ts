import assert from "node:assert/strict";
import test from "node:test";
import { hashPin, hashClaimToken, verifyPin } from "./security";

test("PIN verification stores a salted hash and accepts only the matching code", async () => {
  const pin = "0471";
  const secret = "a-test-pepper-that-is-not-a-production-secret";
  const stored = await hashPin(pin, secret);

  assert.notEqual(stored.hash, pin);
  assert.notEqual(stored.hash, await hashPin(pin, secret).then((second) => second.hash));
  assert.equal(await verifyPin(pin, stored.salt, stored.hash, secret), true);
  assert.equal(await verifyPin("0472", stored.salt, stored.hash, secret), false);
});

test("claim tokens are stored as one-way hashes", () => {
  const token = "one-time-claim-token";
  const hash = hashClaimToken(token);

  assert.notEqual(hash, token);
  assert.equal(hashClaimToken(token), hash);
  assert.notEqual(hashClaimToken("different-token"), hash);
});
