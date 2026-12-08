import assert from "node:assert/strict";
import test from "node:test";
import { getAssetMint } from "./solana";
import { SOLANA_DEVNET_USDC_MINT } from "./config";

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

test("uses the standard Devnet USDC mint without requiring an env value", () => {
  const restore = replaceEnv({ SOLANA_USDC_MINT: "11111111111111111111111111111111" });
  try {
    assert.equal(getAssetMint("USDC"), SOLANA_DEVNET_USDC_MINT);
    assert.equal(getAssetMint("SOL"), null);
  } finally {
    restore();
  }
});

test("requires a verified custom mint for Devnet PYTH and accepts an optional override", () => {
  const restore = replaceEnv({ SOLANA_PYTH_MINT: undefined });
  try {
    assert.throws(() => getAssetMint("PYTH"), /verified custom Devnet PYTH mint is required/);
    process.env.SOLANA_PYTH_MINT = "11111111111111111111111111111111";
    assert.equal(getAssetMint("PYTH"), "11111111111111111111111111111111");
  } finally {
    restore();
  }
});
