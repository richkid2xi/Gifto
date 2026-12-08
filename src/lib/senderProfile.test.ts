import assert from "node:assert/strict";
import test from "node:test";
import { formatWalletAddress, normalizeSenderDisplayName } from "./senderProfile";

test("formats long wallet addresses without exposing the full address", () => {
  assert.equal(formatWalletAddress("12345678901234567890"), "1234…7890");
  assert.equal(formatWalletAddress("short"), "short");
});

test("normalizes and validates sender display names", () => {
  assert.equal(normalizeSenderDisplayName("  Ama Mensah  "), "Ama Mensah");
  assert.throws(() => normalizeSenderDisplayName("   "), /Enter your name/);
  assert.throws(() => normalizeSenderDisplayName("a".repeat(81)), /80 characters or fewer/);
});
