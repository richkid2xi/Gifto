import assert from "node:assert/strict";
import test from "node:test";
import {
  getJupiterSwapQuote,
  executeJupiterSwap,
  swapSolToUsdc,
  SOL_MINT_MAINNET,
  USDC_MINT_MAINNET,
  JupiterError,
  JupiterUnavailableError,
} from "./jupiter";

function replaceGlobal(name: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  return () => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  };
}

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

test("Jupiter: Mainnet GET /order quote and POST /execute flow with x-api-key", async () => {
  const restoreEnv = replaceEnv({
    JUPITER_API_KEY: "test-jupiter-key",
    JUPITER_BASE_URL: "https://jupiter.test",
    SOLANA_CLUSTER: "mainnet-beta",
  });
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const restoreFetch = replaceGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      const index = requests.length;
      let data: unknown;
      if (index === 1) {
        data = {
          inputMint: SOL_MINT_MAINNET,
          outputMint: USDC_MINT_MAINNET,
          inAmount: "1000000000",
          outAmount: "150000000",
          otherAmountThreshold: "149000000",
          swapMode: "ExactIn",
          slippageBps: 50,
          priceImpactPct: "0.1",
          routePlan: [],
          contextSlot: 12345,
          timeTaken: 100,
        };
      } else if (index === 2) {
        data = {
          swapTransaction: "base64transaction==",
          lastValidBlockHeight: 123456,
        };
      } else {
        data = {};
      }
      return new Response(JSON.stringify(data), { status: 200 });
    },
  );

  try {
    const quote = await getJupiterSwapQuote({
      inputMint: SOL_MINT_MAINNET,
      outputMint: USDC_MINT_MAINNET,
      amount: "1000000000",
      slippageBps: 50,
    });
    assert.equal(quote.inAmount, "1000000000");
    assert.equal(quote.outAmount, "150000000");

    const executed = await executeJupiterSwap({
      quoteResponse: quote,
      userPublicKey: "11111111111111111111111111111111",
      wrapAndUnwrapSol: true,
    });
    assert.equal(executed.swapTransaction, "base64transaction==");
    assert.equal(executed.lastValidBlockHeight, 123456);

    assert.deepEqual(
      requests.map((r) => r.url),
      [
        "https://jupiter.test/order?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000000&slippageBps=50",
        "https://jupiter.test/execute",
      ],
    );
    assert.equal(
      new Headers(requests[0].init?.headers).get("x-api-key"),
      "test-jupiter-key",
    );
    assert.equal(
      new Headers(requests[1].init?.headers).get("x-api-key"),
      "test-jupiter-key",
    );
  } finally {
    restoreFetch();
    restoreEnv();
  }
});

test("Jupiter: Devnet (SOLANA_CLUSTER=devnet) triggers simulated pass-through without Mainnet calls", async () => {
  const restoreEnv = replaceEnv({
    SOLANA_CLUSTER: "devnet",
    JUPITER_API_KEY: "test-key",
  });
  let fetchCalled = false;
  const restoreFetch = replaceGlobal(
    "fetch",
    async () => {
      fetchCalled = true;
      return new Response(JSON.stringify({}), { status: 200 });
    },
  );

  try {
    const result = await swapSolToUsdc(1_000_000_000n, "11111111111111111111111111111111");
    assert.equal(result.simulated, true);
    assert.equal(result.usdcAmountAtomic, 1_000_000_000n);
    assert.equal(fetchCalled, false, "fetch should not be called on Devnet");
  } finally {
    restoreFetch();
    restoreEnv();
  }
});

test("Jupiter: SOLANA_NETWORK=devnet also triggers simulated pass-through", async () => {
  const restoreEnv = replaceEnv({
    SOLANA_NETWORK: "devnet",
    JUPITER_API_KEY: "test-key",
  });
  let fetchCalled = false;
  const restoreFetch = replaceGlobal(
    "fetch",
    async () => {
      fetchCalled = true;
      return new Response(JSON.stringify({}), { status: 200 });
    },
  );

  try {
    const result = await swapSolToUsdc(500_000_000n, "11111111111111111111111111111111");
    assert.equal(result.simulated, true);
    assert.equal(result.usdcAmountAtomic, 500_000_000n);
    assert.equal(fetchCalled, false);
  } finally {
    restoreFetch();
    restoreEnv();
  }
});

test("Jupiter: missing JUPITER_API_KEY on mainnet triggers simulated pass-through", async () => {
  const restoreEnv = replaceEnv({
    SOLANA_CLUSTER: "mainnet-beta",
    JUPITER_API_KEY: undefined,
  });
  let fetchCalled = false;
  const restoreFetch = replaceGlobal(
    "fetch",
    async () => {
      fetchCalled = true;
      return new Response(JSON.stringify({}), { status: 200 });
    },
  );

  try {
    const result = await swapSolToUsdc(2_000_000_000n, "11111111111111111111111111111111");
    assert.equal(result.simulated, true);
    assert.equal(result.usdcAmountAtomic, 2_000_000_000n);
    assert.equal(fetchCalled, false);
  } finally {
    restoreFetch();
    restoreEnv();
  }
});

test("Jupiter: getJupiterSwapQuote throws JupiterUnavailableError on network failure", async () => {
  const restoreEnv = replaceEnv({
    JUPITER_API_KEY: "test-key",
    JUPITER_BASE_URL: "https://jupiter.test",
    SOLANA_CLUSTER: "mainnet-beta",
  });
  const restoreFetch = replaceGlobal(
    "fetch",
    async () => {
      throw new Error("Network error");
    },
  );

  try {
    await assert.rejects(
      getJupiterSwapQuote({
        inputMint: SOL_MINT_MAINNET,
        outputMint: USDC_MINT_MAINNET,
        amount: "1000000000",
      }),
      (error: Error) => error instanceof JupiterUnavailableError,
    );
  } finally {
    restoreFetch();
    restoreEnv();
  }
});

test("Jupiter: getJupiterSwapQuote throws JupiterError on non-OK response", async () => {
  const restoreEnv = replaceEnv({
    JUPITER_API_KEY: "test-key",
    JUPITER_BASE_URL: "https://jupiter.test",
    SOLANA_CLUSTER: "mainnet-beta",
  });
  const restoreFetch = replaceGlobal(
    "fetch",
    async () => new Response(JSON.stringify({ error: "Invalid amount" }), { status: 400 }),
  );

  try {
    await assert.rejects(
      getJupiterSwapQuote({
        inputMint: SOL_MINT_MAINNET,
        outputMint: USDC_MINT_MAINNET,
        amount: "1000000000",
      }),
      (error: Error) => error instanceof JupiterError && error.status === 400,
    );
  } finally {
    restoreFetch();
    restoreEnv();
  }
});

test("Jupiter: executeJupiterSwap throws JupiterUnavailableError on network failure", async () => {
  const restoreEnv = replaceEnv({
    JUPITER_API_KEY: "test-key",
    JUPITER_BASE_URL: "https://jupiter.test",
    SOLANA_CLUSTER: "mainnet-beta",
  });
  const restoreFetch = replaceGlobal(
    "fetch",
    async () => {
      throw new Error("Network error");
    },
  );

  try {
    await assert.rejects(
      executeJupiterSwap({
        quoteResponse: {
          inputMint: SOL_MINT_MAINNET,
          outputMint: USDC_MINT_MAINNET,
          inAmount: "1000000000",
          outAmount: "150000000",
          otherAmountThreshold: "149000000",
          swapMode: "ExactIn",
          slippageBps: 50,
          priceImpactPct: "0.1",
          routePlan: [],
          contextSlot: 12345,
          timeTaken: 100,
        },
        userPublicKey: "11111111111111111111111111111111",
      }),
      (error: Error) => error instanceof JupiterUnavailableError,
    );
  } finally {
    restoreFetch();
    restoreEnv();
  }
});