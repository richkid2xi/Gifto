export type CoverageStatus = "Live" | "Coming soon";

export interface CoverageCountry {
  id: string;
  isoNumeric: string;
  shortCode: string;
  name: string;
  status: CoverageStatus;
  currency: string;
  payoutMethods: string[];
  provider: string;
  lat: number;
  lon: number;
}

export interface CoverageCurrency {
  symbol: string;
  name: string;
  network: string;
  status: "Available" | "Coming soon";
}

export interface CoverageUpdate {
  date: string;
  title: string;
  detail: string;
}

export interface CoverageData {
  countries: CoverageCountry[];
  currencies: CoverageCurrency[];
  updates: CoverageUpdate[];
}

export const COVERAGE_DATA: CoverageData = {
  countries: [
    { id: "ke", isoNumeric: "404", shortCode: "KE", name: "Kenya", status: "Coming soon", currency: "KES", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -1.29, lon: 36.82 },
    { id: "ug", isoNumeric: "800", shortCode: "UG", name: "Uganda", status: "Coming soon", currency: "UGX", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 1.37, lon: 32.29 },
    { id: "tz", isoNumeric: "834", shortCode: "TZ", name: "Tanzania", status: "Coming soon", currency: "TZS", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -6.37, lon: 34.89 },
    { id: "rw", isoNumeric: "646", shortCode: "RW", name: "Rwanda", status: "Coming soon", currency: "RWF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -1.94, lon: 29.87 },
    { id: "et", isoNumeric: "231", shortCode: "ET", name: "Ethiopia", status: "Coming soon", currency: "ETB", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 9.14, lon: 40.49 },
    { id: "ng", isoNumeric: "566", shortCode: "NG", name: "Nigeria", status: "Coming soon", currency: "NGN", payoutMethods: ["Mobile money", "Bank transfer"], provider: "Kotani Pay", lat: 9.08, lon: 8.68 },
    { id: "gh", isoNumeric: "288", shortCode: "GH", name: "Ghana", status: "Coming soon", currency: "GHS", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 7.95, lon: -1.02 },
    { id: "ci", isoNumeric: "384", shortCode: "CI", name: "Côte d’Ivoire", status: "Coming soon", currency: "XOF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 7.54, lon: -5.55 },
    { id: "bj", isoNumeric: "204", shortCode: "BJ", name: "Benin", status: "Coming soon", currency: "XOF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 9.31, lon: 2.32 },
    { id: "bf", isoNumeric: "854", shortCode: "BF", name: "Burkina Faso", status: "Coming soon", currency: "XOF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 12.24, lon: -1.56 },
    { id: "sn", isoNumeric: "686", shortCode: "SN", name: "Senegal", status: "Coming soon", currency: "XOF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 14.5, lon: -14.45 },
    { id: "sl", isoNumeric: "694", shortCode: "SL", name: "Sierra Leone", status: "Coming soon", currency: "SLE", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 8.46, lon: -11.78 },
    { id: "cd", isoNumeric: "180", shortCode: "CD", name: "DR Congo", status: "Coming soon", currency: "CDF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -4.04, lon: 21.76 },
    { id: "cg", isoNumeric: "178", shortCode: "CG", name: "Congo-Brazzaville", status: "Coming soon", currency: "XAF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -0.23, lon: 15.83 },
    { id: "cm", isoNumeric: "120", shortCode: "CM", name: "Cameroon", status: "Coming soon", currency: "XAF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: 7.37, lon: 12.35 },
    { id: "ga", isoNumeric: "266", shortCode: "GA", name: "Gabon", status: "Coming soon", currency: "XAF", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -0.8, lon: 11.61 },
    { id: "za", isoNumeric: "710", shortCode: "ZA", name: "South Africa", status: "Coming soon", currency: "ZAR", payoutMethods: ["Bank transfer", "Mobile money"], provider: "Kotani Pay", lat: -30.56, lon: 22.94 },
    { id: "zm", isoNumeric: "894", shortCode: "ZM", name: "Zambia", status: "Coming soon", currency: "ZMW", payoutMethods: ["Mobile money"], provider: "Kotani Pay", lat: -13.13, lon: 27.85 },
  ],
  currencies: [
    { symbol: "SOL", name: "Solana", network: "Solana", status: "Available" },
    { symbol: "USDC", name: "USD Coin", network: "Solana", status: "Available" },
    { symbol: "BTC", name: "Bitcoin", network: "Bitcoin", status: "Coming soon" },
    { symbol: "ETH", name: "Ethereum", network: "Ethereum", status: "Coming soon" },
  ],
  updates: [
    {
      date: "2027-01-01",
      title: "Coverage directory & Kotani Pay corridors listed",
      detail: "Added 18 African payout corridors with Kotani Pay as Coming soon.",
    },
    {
      date: "2026-12-15",
      title: "SOL and USDC enabled as initial payment currencies",
      detail: "Bitcoin (BTC) and Ethereum (ETH) remain on the roadmap as Coming soon.",
    },
  ],
};

/** Provider API hook point: swap implementation when live coverage endpoint is ready. */
export async function getCoverageData(): Promise<CoverageData> {
  return COVERAGE_DATA;
}
