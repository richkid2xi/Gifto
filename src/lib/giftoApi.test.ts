import assert from "node:assert/strict";
import { test } from "node:test";
import { getLiveWalletTransfers } from "./giftoApi";

test("wallet transfer history is cached, deduplicated, and force-refreshable", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    return new Response(JSON.stringify({ transfers: [] }), {
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const walletAddress = `cache-test-${Date.now()}-${Math.random()}`;
    const [first, concurrent] = await Promise.all([
      getLiveWalletTransfers(walletAddress),
      getLiveWalletTransfers(walletAddress),
    ]);

    assert.deepEqual(first, []);
    assert.deepEqual(concurrent, []);
    assert.equal(fetchCount, 1);

    await getLiveWalletTransfers(walletAddress);
    assert.equal(fetchCount, 1);

    await getLiveWalletTransfers(walletAddress, { forceRefresh: true });
    assert.equal(fetchCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
