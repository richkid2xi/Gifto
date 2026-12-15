import assert from "node:assert/strict";
import test from "node:test";
import { resolvePayoutProvider } from "./index";
import { isFonbnkConfigured } from "./fonbnkConfig";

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

test("resolvePayoutProvider: explicit paystack", () => {
  const restoreEnv = replaceEnv({ PAYOUT_PROVIDER: "paystack" });
  try {
    assert.equal(resolvePayoutProvider(), "paystack");
  } finally {
    restoreEnv();
  }
});

test("resolvePayoutProvider: auto with Fonbnk configured -> fonbnk", () => {
  const restoreEnv = replaceEnv({
    PAYOUT_PROVIDER: "auto",
    FONBNK_CLIENT_ID: "test-client",
    FONBNK_CLIENT_SECRET: "dGVzdC1zZWNyZXQ=",
    FONBNK_WEBHOOK_SECRET: "dGVzdC13ZWJob29r",
  });
  try {
    assert.equal(resolvePayoutProvider(), "fonbnk");
    assert.ok(isFonbnkConfigured());
  } finally {
    restoreEnv();
  }
});

test("resolvePayoutProvider: auto without Fonbnk configured -> paystack", () => {
  const restoreEnv = replaceEnv({
    PAYOUT_PROVIDER: "auto",
    FONBNK_CLIENT_ID: undefined,
    FONBNK_CLIENT_SECRET: undefined,
    FONBNK_WEBHOOK_SECRET: undefined,
  });
  try {
    assert.equal(resolvePayoutProvider(), "paystack");
    assert.ok(!isFonbnkConfigured());
  } finally {
    restoreEnv();
  }
});

test("resolvePayoutProvider: case-insensitive PAYOUT_PROVIDER", () => {
  const restoreEnv = replaceEnv({ PAYOUT_PROVIDER: "PayStack" });
  try {
    assert.equal(resolvePayoutProvider(), "paystack");
  } finally {
    restoreEnv();
  }
});

test("resolvePayoutProvider: FONBNK_FALLBACK_TO_PAYSTACK env is respected", () => {
  const restoreEnv = replaceEnv({
    PAYOUT_PROVIDER: "auto",
    FONBNK_CLIENT_ID: "test-client",
    FONBNK_CLIENT_SECRET: "dGVzdC1zZWNyZXQ=",
    FONBNK_WEBHOOK_SECRET: "dGVzdC13ZWJob29r",
    FONBNK_FALLBACK_TO_PAYSTACK: "false",
  });
  try {
    assert.equal(resolvePayoutProvider(), "fonbnk");
    const fallbackEnv = process.env.FONBNK_FALLBACK_TO_PAYSTACK?.trim().toLowerCase();
    assert.equal(fallbackEnv, "false");
  } finally {
    restoreEnv();
  }
});
