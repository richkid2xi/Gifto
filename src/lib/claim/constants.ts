import type { FeeBreakdown } from "./types";

// TEMP: to be reworked
export const FEE_RATE = 0.025;

const roundHalfUp = (value: number) => Math.floor(value * 100 + 0.5) / 100;

export function calcFee(gross: number): FeeBreakdown {
  const roundedGross = roundHalfUp(gross);
  const fee = roundHalfUp(roundedGross * FEE_RATE);
  return { gross: roundedGross, fee, net: roundHalfUp(roundedGross - fee) };
}

export const feePercent = () => `${Number((FEE_RATE * 100).toFixed(4))}%`;
