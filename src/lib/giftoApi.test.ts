import assert from "node:assert/strict";
import { test } from "node:test";
import { getCachedLiveWalletTransfers, getLiveWalletTransfers } from "./giftoApi";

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

test("an older request cannot replace a forced refresh result in cache", async () => {
  const originalFetch = globalThis.fetch;
  const pending: Array<(response: Response) => void> = [];
  globalThis.fetch = () =>
    new Promise((resolve) => {
      pending.push(resolve);
    });

  try {
    const walletAddress = `cache-race-${Date.now()}-${Math.random()}`;
    const firstRequest = getLiveWalletTransfers(walletAddress);
    const refreshRequest = getLiveWalletTransfers(walletAddress, { forceRefresh: true });

    pending[1](
      new Response(JSON.stringify({ transfers: [{ id: "new" }] }), {
        headers: { "Content-Type": "application/json" },
      }),
    );
    await refreshRequest;
    pending[0](
      new Response(JSON.stringify({ transfers: [{ id: "old" }] }), {
        headers: { "Content-Type": "application/json" },
      }),
    );
    await firstRequest;

    assert.equal(getCachedLiveWalletTransfers(walletAddress)?.[0]?.id, "new");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
