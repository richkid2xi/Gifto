import assert from "node:assert/strict";
import test from "node:test";
import { getGift, verifyPin } from "./api";

function replaceGlobal(name: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  return () => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  };
}

test("live claim keeps the claim slug for PIN verification, not the transfer ID", async () => {
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const restoreWindow = replaceGlobal("window", {
    location: { search: "" },
    localStorage: storage,
    sessionStorage: storage,
  });
  const restoreNavigator = replaceGlobal("navigator", { onLine: true });
  const requestedUrls: string[] = [];
  const restoreFetch = replaceGlobal("fetch", async (input: RequestInfo | URL) => {
    requestedUrls.push(String(input));
    const body =
      requestedUrls.length === 1
        ? {
            id: "database-transfer-uuid",
            senderName: "9xAb…K3mQ",
            recipientName: "Kofi",
            message: "",
            grossAmountGHS: 250,
            status: "available",
            hasPin: true,
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            createdAt: new Date().toISOString(),
            reference: "database-transfer-uuid",
          }
        : { verified: true };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  try {
    const gift = await getGift("private-claim-slug");
    assert.equal(gift.id, "private-claim-slug");
    assert.equal(gift.reference, "database-transfer-uuid");
    assert.equal(gift.isLive, true);
    assert.equal(await verifyPin(gift.id, "0123"), true);
    assert.deepEqual(requestedUrls, [
      "/api/claims/private-claim-slug",
      "/api/claims/private-claim-slug/verify-pin",
    ]);
  } finally {
    restoreFetch();
    restoreNavigator();
    restoreWindow();
  }
});
