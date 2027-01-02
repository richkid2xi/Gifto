/**
 * Read-only balance helpers. Balances only describe what is already in the
 * user's wallet. Staavlo never pre-funds a PDA or holds a balance in custody
 * to display one.
 */
import type { ReadOnlyBalance } from "./types";

export const READ_ONLY_NOTICE =
  "Balances are read-only. Staavlo never moves funds until you approve a transfer.";

function formatUnits(value: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const frac = value % base;
  const fracText = frac.toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
  return fracText ? `${whole}.${fracText}` : whole.toString();
}

export async function readOnlyEvmBalance(
  rpcUrl: string,
  address: string,
  symbol = "ETH",
): Promise<ReadOnlyBalance> {
  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getBalance",
        params: [address, "latest"],
      }),
    });
    const body = (await response.json()) as { result?: string };
    const raw = body.result && body.result !== "0x" ? BigInt(body.result) : 0n;
    return { symbol, amount: formatUnits(raw, 18), raw: raw.toString(), readOnly: true };
  } catch {
    return { symbol, amount: "Unavailable", readOnly: true };
  }
}

export function staticReadOnlyBalance(symbol: string, amount: string): ReadOnlyBalance {
  return { symbol, amount, readOnly: true };
}
