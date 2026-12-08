# Gifto

Gifto is a Solana gift-transfer app that lets anyone send crypto via a private link
to a recipient who can claim the gift and request a Ghana cedi (GH¢) Mobile Money
(MoMo) payout — no crypto wallet needed by the recipient.

## What it does

- **Sender**: Connects a Solana wallet, funds an on-chain escrow, shares a private
  claim link with a recipient, and can reclaim expired unclaimed gifts on-chain
  (`refund_sol` / `refund_token`).
- **Recipient**: Opens the link, enters a 4-digit PIN (optional), and receives the
  gift value in Ghana cedis (GH¢) via Mobile Money (MTN MoMo, Telecel Cash, AT
  Money) — the payout is processed through **either Fonbnk or Paystack**, selected
  automatically based on environment configuration.
- **Treasury & Off-Ramp Liquidity**: `/api/liquidity/status` and `/app/settings`
  monitor on-chain Solana treasury reserves against off-ramp settlement status
  and active escrow obligations.
- **Key technology**: Solana escrow for holding the gift, CoinGecko API for
  Ghana-cedi (GHS) price quotes, Jupiter Aggregation API for SOL→USDC conversion,
  Fonbnk for Ghana Mobile Money off-ramps, and Paystack as automatic/configurable
  fallback.

---

## Architecture & Off-Ramp Flow

```
Sender                                   Recipient
  │                                        │
  │ 1. Connect Solana wallet                 │
  │ ───────────────────────────────────────▶│
  │                                        │
  │ 2. Set gift amount & recipient           │
  │ ───────────────────────────────────────▶│
  │                                        │
  │ 3. Wallet signs lock instruction         │
  │ ───────────────────────▶ (on-chain)     │
  │                                        │
  │ 4. API creates escrow & claim link       │
  │ ──────────────────────────────────────────▶│
  │                                        │
  │ 5. Share private link + PIN (if set)     │
  │                                        │
  │ 6. Recipient opens link, enters PIN      │
  │ ──────────────────────────────────────────▶│
  │                                        │
  │ 7. Jupiter (Mainnet) or Devnet pass-through
  │    converts SOL → USDC if asset is SOL   │
  │ ──────────────────────────────────────────▶│
  │                                        │
  │ 8. Fonbnk quote → order → MoMo payout    │
  │    OR Paystack payout (auto fallback)   │
  │                                        │
  │ 9. Recipient receives GH¢ in MoMo wallet │
  │                                        │
  ▼                                        ▼
```

### Provider Resolution Logic

- **`PAYOUT_PROVIDER=auto`** (default): prefers Fonbnk if configured (`FONBNK_CLIENT_ID`/`FONBNK_CLIENT_SECRET` set), otherwise falls back to Paystack.
- **`PAYOUT_PROVIDER=fonbnk`**: forces Fonbnk as the primary payout provider. If Fonbnk returns a recoverable error (unconfigured/unavailable/route error) and `FONBNK_FALLBACK_TO_PAYSTACK=true`, Paystack is used as automatic fallback.
- **`PAYOUT_PROVIDER=paystack`**: forces Paystack as the primary payout provider.

### Data Flow

1. **Quote**: Sender enters gift amount in GH¢ → `createLiveQuote` calls CoinGecko
   `/simple/price` (`ids=solana,usd-coin,pyth-network&vs_currencies=ghs`) to get
   conversion rates.
2. **Escrow**: API builds Solana instruction (Anchor program) → wallet signs →
   on-chain transaction locks the gift in escrow.
3. **Claim**: Recipient opens claim link → PIN verification (optional) →
   CoinGecko-derived quote is re-fetched for current GHS rate → MoMo details
   collected → off-ramp provider routes payout (Fonbnk → order creation, or
   Paystack → transfer initiation).
4. **Payout**: The selected provider sends GH¢ to the recipient's MoMo number;
   status is tracked via provider webhooks or API status checks.

---

## Known Limitations & Current Workarounds

- **Fonbnk sandbox order creation** (`POST /api/v2/order`) currently requires
  programmatic user/merchant account setup (`create-users` / `POST /api/v2/merchants`)
  from Fonbnk support. Until those permissions are enabled, `createFonbnkOrder`
  may return `403` (User email is required) and the system automatically falls
  back to Paystack when `FONBNK_FALLBACK_TO_PAYSTACK=true`. **Live quotes**
  (`POST /api/v2/quote`) and Devnet Jupiter pass-through are exercised and work
  during local/Devnet testing.
- **Jupiter Swap API v2** aggregates Mainnet liquidity. When
  `SOLANA_CLUSTER=devnet`, a simulated 1:1 Devnet pass-through is used so
  local/Devnet testing never breaks on Mainnet liquidity requirements.
- **No production deployment** should be assumed from a successful local build.
- **Anchor compilation/deployment** must be independently completed and verified
  with the configured program ID, authority, and treasury.
- **Solana treasury receipts** are not automatically converted to GHS or
  transferred into the Paystack/Fonbnk balance — the balance must be funded
  separately.
- **Wallet connection** is desktop-browser-focused. Connecting a wallet to send
  or sign escrow transactions currently relies on a desktop browser wallet
  extension (Phantom, Solflare, etc.) or a wallet's built-in browser. Mobile
  wallet app connection/handoff support for senders is an active improvement.
- **Payouts are not live yet** by default. Set `PAYOUT_PROVIDER=fonbnk` or
  `PAYOUT_PROVIDER=paystack` with funded balances to enable payout operations.
  All other app functionality works end-to-end.

---

## How CoinGecko API is used

CoinGecko API data drives every pricing, valuation, and route-health decision
across Gifto (with CoinGecko attribution displayed wherever data appears):

- **`/simple/price` (`vs_currencies=ghs,usd`, `include_24hr_change=true`,
  `include_24hr_vol=true`)**:
  - Powers `POST /api/quotes` to lock live GHS-to-SOL/USDC conversion rates for 120
    seconds before a sender signs an escrow transaction.
  - Powers `GET /api/rates` for the public Landing calculator and the floating
    live converter widget.
  - Powers `GET /api/wallets/:wallet/balances` to value the sender's Devnet SOL &
    USDC balances in GH¢.
  - Powers `GET /api/liquidity/status` to value on-chain Solana Treasury reserves
    in GH¢ against off-ramp settlement status and active escrow obligations.
- **`/coins/{id}/market_chart` (`vs_currency=ghs&days=7`)**:
  - Powers `GET /api/market-insights` to render live 7-day GHS price sparklines
  and compute 24h volatility route health (`Liquid` vs `Volatile`) on the
  landing page.

**Attribution**: Every screen that displays CoinGecko-derived prices includes a
compact link: `Price data by CoinGecko` →
`https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral`. This
complies with CoinGecko's attribution requirements and gives users a path to the
API documentation.

**Rate limiting & degradation**: The 15-second cache prevents excessive Pro API
calls. If the API is temporarily unavailable, the app gracefully degrades:
display "Live CoinGecko price unavailable" with a "Refresh" button, and show
the last-known prices with a banner rather than breaking the entire quote flow.

---

## How Solana is used

- **Wallet connection & transaction signing**: Senders connect Phantom, Solflare,
  or any Solana Wallet Standard wallet via `@solana/kit` and `@solana/react`,
  and sign `lock_sol` / `lock_token` and `refund_sol` / `refund_token`
  transactions directly on Solana Devnet.
- **Anchor Escrow Program** (`Fxs1kvBWrbb12Kx4gYXoBf697JPDPRWY8HhB6xfZFMjA`):
  Holds native SOL or SPL USDC in deterministic escrow PDAs
  (`["escrow", sender, gift_id]`), releases funds to
  `SOLANA_TREASURY_PUBKEY` upon recipient claim, and lets senders reclaim
  expired unclaimed gifts on-chain.
- **On-chain verification & wallet auth**: The API verifies confirmed Devnet
  transactions (`getSignatureStatuses`, `getTransaction` v0/v1, `getAccountInfo`)
  before activating claim links or recording refunds, and gates private recipient
  feedback behind a wallet-signed message challenge.

### Environment Requirements

| Variable                                      | Required for                          | How to obtain / purpose                                                                                                                                     |
|-----------------------------------------------|---------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `DATABASE_URL`                                | API persistence                       | PostgreSQL connection string (e.g. Neon: `postgresql://user:pw@ep-xxx.neon.io:5432/db`). Create the database first, then run `npm run db:generate && npm run db:deploy`. |
| `SOLANA_RPC_URL`                              | Wallet balances, quotes, escrow, claims | Solana **Devnet** RPC endpoint (e.g. `https://api.devnet.solana.com`). Use the same cluster for the deployed program and wallets.                                                                         |
| `SOLANA_NETWORK`                              | Solana configuration                  | Set to `devnet`.                                                                                                                                              |
| `SOLANA_ESCROW_PROGRAM_ID`                    | Escrow creation & settlement          | Public key of the deployed Anchor program. Must match `anchor/target/`, `lib.rs` `declare_id!`, and API config.                                                                               |
| `SOLANA_ESCROW_AUTHORITY_PUBKEY`              | Escrow settlement                     | Public key of the server authority; must match the on‑chain program configuration.                                                                             |
| `SOLANA_ESCROW_AUTHORITY_SECRET`              | Escrow settlement                     | **Server‑only** keypair secret. Manage via secret manager; never in frontend vars or source control.                                                                                                          |
| `SOLANA_TREASURY_PUBKEY`                      | Escrow settlement                     | On‑chain treasury address; must match the deployed program.                                                                                                     |
| `SOLANA_DEVNET_USDC_MINT`                     | Optional legacy/custom override       | Standard Devnet USDC mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. Retained but not required if using the default.                                                                       |
| `SOLANA_PYTH_MINT`                            | Custom Devnet PYTH only               | Configure a verified custom Devnet mint (the official PYTH mint is Mainnet‑only). Leaving blank disables PYTH sends.                                                                              |
| `COINGECKO_API_BASE_URL`                      | Live quotes                           | Default `https://pro-api.coingecko.com/api/v3`. Override only if using a custom CoinGecko plan.                                                                                                |
| `COINGECKO_API_KEY`                           | Live quotes                           | Create a key in the [CoinGecko Developer Dashboard](https://www.coingecko.com/en/api). Required for Pro API access.                                                                                          |
| `COINGECKO_API_KEY_HEADER`                    | Optional auth‑header override         | Default `x-cg-pro-api-key`. Must match the header used when generating the CoinGecko key.                                                                                                    |
| `COINGECKO_SOL_ID`, `COINGECKO_USDC_ID`, `COINGECKO_PYTH_ID` | Retired legacy/scaffolding | Application constants in `server/config.ts`; values `solana`, `usd-coin`, `pyth-network`.                                                                                                     |
| `PAYOUT_PROVIDER`                             | Off-ramp payout routing               | `auto` \| `fonbnk` \| `paystack`. Default `auto`.                                                                                                                                                                         |
| `FONBNK_BASE_URL`                             | Fonbnk SDK                            | Default `https://sandbox-api.fonbnk.com`.                                                                                                                                                                                 |
| `FONBNK_CLIENT_ID`                            | Fonbnk quote/order                    | Provided by Fonbnk support after sandbox program setup.                                                                                                                                                                    |
| `FONBNK_CLIENT_SECRET`                        | Fonbnk quote/order                    | Base64‑decoded to sign HMAC requests. Provided by Fonbnk support after sandbox program setup.                                                                                                 |
| `FONBNK_WEBHOOK_SECRET`                       | Fonbnk webhook verification           | Base64‑encoded secret for `x-fonbnk-signature` HMAC verification.                                                                                                                                                          |
| `FONBNK_FALLBACK_TO_PAYSTACK`                 | Fonbnk → Paystack fallback            | `true` (default) or `false`. When `true`, automatic Paystack fallback occurs on recoverable Fonbnk errors.                                                                                                                    |
| `JUPITER_API_KEY`                             | Jupiter Swap API v2                   | Obtain from the [Jupiter Developer Platform](https://developers.jup.ag/portal/gifto/gifto/api-keys).                                                                                                                       |
| `JUPITER_BASE_URL`                            | Jupiter API base URL                  | Default `https://api.jup.ag/swap/v2`.                                                                                                                                                                                     |
| `PAYSTACK_SECRET_KEY`                         | Ghana MoMo payout                     | Create test keys at <https://dashboard.paystack.com/>. Keep on the API server only.                                                                                                                                        |
| `PAYSTACK_BASE_URL`                           | Paystack API                          | Optional override; default `https://api.paystack.co`.                                                                                                                                                                      |
| `PIN_HASH_SECRET`                             | PIN‑protected gifts                   | Random secret ≥32 chars (e.g. `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`). Server‑only.                                                                                     |
| `API_PORT`                                    | Local API server                      | Optional; API defaults to port `3001`.                                                                                                                                                                                     |
| `PORT`                                        | Vite development server               | Optional; Vite defaults to port `8443`.                                                                                                                                                                                    |
| `FIGMA_PUBLIC_URL`                            | Figma Make hosting                    | Optional public base path when deploying through Figma Make.                                                                                                                                                               |
| `FIGMA_DEV_SERVER_HOST`                       | Figma Make hosting                    | Optional dev/preview host override.                                                                                                                                                                                        |
| `VITE_DEMO`                                   | Explicit demo mode                    | Set to `true` only for explicit development demo simulation; leave blank for live/unconfigured behavior.                                                                                                                     |

> **Never put `SOLANA_ESCROW_AUTHORITY_SECRET` in a `VITE_` variable.** The sender signs the lock transaction with their connected wallet; the server authority is used only for the configured settlement operation.

---

## Configure Environment

`.env` is local‑only and ignored by Git. Create your local `.env` from the
shareable `.env.example` template. Fill values only in `.env` or your deployment
secret manager. **Never commit `.env`, private keys, provider keys, or populated
environment files.**

### New `.env` variables added for this off-ramp architecture:

| Variable                      | Required for                          | How to obtain / purpose                                                                                                                                     |
|-------------------------------|---------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `PAYOUT_PROVIDER`             | Off-ramp payout routing               | `auto` (default) \| `fonbnk` \| `paystack`. Controls which provider handles MoMo payouts.                                                                    |
| `FONBNK_BASE_URL`             | Fonbnk SDK                            | Default `https://sandbox-api.fonbnk.com`.                                                                                                                                                                                 |
| `FONBNK_CLIENT_ID`            | Fonbnk quote/order                    | Provided by Fonbnk support after sandbox program setup. Required for `createFonbnkOrder` and `getFonbnkQuote`.                                                |
| `FONBNK_CLIENT_SECRET`        | Fonbnk quote/order                    | Base64‑decoded to sign HMAC requests (`"${timestamp}:${endpoint}"`). Provided by Fonbnk support after sandbox program setup.                                    |
| `FONBNK_WEBHOOK_SECRET`       | Fonbnk webhook verification           | Base64‑encoded secret for `x-fonbnk-signature` HMAC verification in `POST /api/fonbnk/webhook`.                                                               |
| `FONBNK_FALLBACK_TO_PAYSTACK` | Fonbnk → Paystack fallback            | `true` (default) or `false`. When `true`, automatic Paystack fallback occurs on recoverable Fonbnk errors.                                                    |
| `JUPITER_API_KEY`             | Jupiter Swap API v2                   | Obtain from the [Jupiter Developer Platform](https://developers.jup.ag/portal/gifto/gifto/api-keys). Required for `getJupiterSwapQuote` + `executeJupiterSwap`. |
| `JUPITER_BASE_URL`            | Jupiter API base URL                  | Default `https://api.jup.ag/swap/v2`.                                                                                                                                                                                     |

### Existing `.env` variables (unchanged)

| Variable                      | Required for                          | How to obtain / purpose                                                                                                                                     |
|-------------------------------|---------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `DATABASE_URL`                | API persistence                       | PostgreSQL connection string (e.g. Neon: `postgresql://user:pw@ep-xxx.neon.io:5432/db`). Create the database first, then run `npm run db:generate && npm run db:deploy`. |
| `SOLANA_RPC_URL`              | Wallet balances, quotes, escrow, claims | Solana **Devnet** RPC endpoint (e.g. `https://api.devnet.solana.com`).                                                                                                                                                   |
| `SOLANA_NETWORK`              | Solana configuration                  | Set to `devnet`.                                                                                                                                              |
| `SOLANA_ESCROW_PROGRAM_ID`    | Escrow creation & settlement          | Public key of the deployed Anchor program. Must match `anchor/target/`, `lib.rs` `declare_id!`, and API config.                                              |
| `SOLANA_ESCROW_AUTHORITY_PUBKEY` | Escrow settlement                     | Public key of the server authority; must match the on‑chain program configuration.                                                                            |
| `SOLANA_ESCROW_AUTHORITY_SECRET` | Escrow settlement                     | **Server‑only** keypair secret. Manage via secret manager; never in frontend vars or source control.                                                                                                          |
| `SOLANA_TREASURY_PUBKEY`      | Escrow settlement                     | On‑chain treasury address; must match the deployed program.                                                                                                     |
| `COINGECKO_API_BASE_URL`      | Live quotes                           | Default `https://pro-api.coingecko.com/api/v3`. Override only if using a custom CoinGecko plan.                                                                                                                          |
| `COINGECKO_API_KEY`           | Live quotes                           | Create a key in the [CoinGecko Developer Dashboard](https://www.coingecko.com/en/api). Required for Pro API access.                                                                                                       |
| `PAYSTACK_SECRET_KEY`         | Ghana MoMo payout                     | Create test keys at <https://dashboard.paystack.com/>. Keep on the API server only.                                                                                                                                        |
| `PAYSTACK_BASE_URL`           | Paystack API                          | Optional override; default `https://api.paystack.co`.                                                                                                                                                                      |
| `PIN_HASH_SECRET`             | PIN‑protected gifts                   | Random secret ≥32 chars (e.g. `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`). Server‑only.                                                                                     |
| `API_PORT`                    | Local API server                      | Optional; API defaults to port `3001`.                                                                                                                                                                                     |
| `PORT`                      | Vite development server               | Optional; Vite defaults to port `8443`.                                                                                                                                                                                    |
| `FIGMA_PUBLIC_URL`            | Figma Make hosting                    | Optional public base path when deploying through Figma Make.                                                                                                                                                               |
| `FIGMA_DEV_SERVER_HOST`       | Figma Make hosting                    | Optional dev/preview host override.                                                                                                                                                                                        |
| `VITE_DEMO`                   | Explicit demo mode                    | Set to `true` only for explicit development demo simulation; leave blank for live/unconfigured behavior.                                                                                                                     |

> **Never put `SOLANA_ESCROW_AUTHORITY_SECRET` in a `VITE_` variable.** The sender signs the lock transaction with their connected wallet; the server authority is used only for the configured settlement operation.

---

## Install and run locally

1. **Install dependencies**

   ```sh
   npm install
   ```

2. **Fill required local values in `.env`**. At minimum configure:

   - `DATABASE_URL` (PostgreSQL)
   - `SOLANA_RPC_URL` (Devnet)
   - `SOLANA_NETWORK=devnet`
   - `SOLANA_ESCROW_PROGRAM_ID` (deployed program ID)
   - `SOLANA_ESCROW_AUTHORITY_PUBKEY` (matching deployed authority)
   - `SOLANA_TREASURY_PUBKEY` (matching deployed treasury)
   - `COINGECKO_API_KEY` (for live quotes)
   - `PAYOUT_PROVIDER` (auto/fonbnk/paystack)
   - `FONBNK_CLIENT_ID` / `FONBNK_CLIENT_SECRET` (if using Fonbnk)
   - `FONBNK_WEBHOOK_SECRET` (if using Fonbnk webhooks)
   - `JUPITER_API_KEY` (for Jupiter SOL→USDC conversion)

   ```sh
   cp .env.example .env
   # then edit .env with your values
   ```

3. **Generate Prisma client and apply migrations** — only after confirming
   `DATABASE_URL` points to the intended database:

   ```sh
   npm run db:generate
   npm run db:deploy
   ```

4. **Start both the API server and frontend dev server** (in separate terminals):

   ```sh
   # Terminal 1 — API server (proxies /api to Vite)
   npm run dev:api

   # Terminal 2 — Frontend dev server
   npm run dev
   ```

   Vite proxies `/api` requests to the API. The frontend defaults to port
   `8443`; the API defaults to port `3001`. If the dashboard says the API cannot
   be reached, check that `npm run dev:api` is running and that both ports match
   the proxy configuration.

5. **To build the frontend**:

   ```sh
   npm run build
   ```

The API starts without every integration configured, but live operations return
explicit configuration errors until their required settings and database are
available.

---

## Solana program setup

The escrow code and program configuration are in `anchor/`. On Windows, follow
the [official Anchor installation instructions for WSL](https://www.anchor-lang.com/docs/installation); this project's Anchor config uses a Linux‑style wallet path.

1. Configure a dedicated Devnet deployer keypair.
2. Build and deploy using the program keypair and the public program, authority,
   and treasury values.
3. Keep the public program ID identical in `lib.rs`'s `declare_id!`, `Anchor.toml`,
   and `SOLANA_ESCROW_PROGRAM_ID`; `SOLANA_ESCROW_AUTHORITY_PUBKEY` and
   `SOLANA_TREASURY_PUBKEY` must also match the API configuration.
4. After deployment, run:

   ```sh
   npm run initialize:escrow
   ```

   The initializer confirms an existing config matches or signs and confirms the
   one‑time PDA initialization using the configured server authority; it never
   prints the authority secret.

The app cannot safely create or settle transfers until the deployed program and
API configuration match.

> Anchor build output and the generated program keypair live under
> `anchor/target/`, which is ignored by Git. Keep the deployer and
> server‑authority keypair files outside tracked source and back them up securely;
> do not commit them or paste their contents into chat.

---

## Main routes

| Route                    | Purpose                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| `/`                      | Public landing page with gift‑sending CTA                                  |
| `/connect`               | Connect a Solana wallet                                                    |
| `/app`                   | Wallet dashboard and first‑use sender‑name setup                           |
| `/app/send`              | Gift and recipient details (token picker, amount)                          |
| `/app/send/rules`        | PIN and expiry settings                                                    |
| `/app/send/review`       | Live quote and sender‑signed escrow review                                 |
| `/app/send/done/:giftId` | Claim link and PIN sharing page                                            |
| `/app/gifts`             | Transfer history (confirmed transfers only)                                |
| `/app/gifts/:giftId`     | Transfer status and details                                                |
| `/app/activity`          | Transfer activity and private recipient feedback                           |
| `/app/settings`          | Wallet and preferences                                                     |
| `/claim/:giftId/*`       | Recipient claim and payout journey (receive → confirm → processing → done) |

> The sender's display name is saved in browser local storage separately for each
> wallet and copied into the transfer record at gift creation. It is not a wallet
> identity claim; it is the sender‑provided name printed on the gift card. On a
> new browser/device the sender will be asked to provide it again.

---

## Validation commands

```sh
npx tsc --noEmit
npm run check:api
npm run build
npm run test:claim
npm run test:feedback
npm run test:paystack
npm run test:security
npm run test:wallet-feedback
npm run test:profile
npm run test:jupiter
npm run test:fonbnk
npm run test:routing
```

`npx prisma validate` validates the Prisma schema without connecting to a
database, but Prisma still requires a non‑empty `DATABASE_URL` value. If your
local `.env` is intentionally blank, set a temporary placeholder URL in the shell
for schema validation/generation; this does not connect to a database. Do not run
migration deployment against an unknown or production database.

---

## Project documentation

- [DEPLOYMENT.md](./DEPLOYMENT.md) is the Vercel deployment and production
  configuration guide.
- [PRESENTATION.md](./PRESENTATION.md) contains the product presentation and
  demo walkthrough.
- [HANDOFF.md](./HANDOFF.md) contains the detailed product route/state handoff
  and implementation notes.
- [AGENTS.md](./AGENTS.md) contains workspace‑specific coding guidance.
- [CLAUDE.md](./CLAUDE.md) points Claude Code users to the shared repository
  guidance.

---

## Feedback & Contact

Questions or suggestions? Open an issue in the repository or contact the team.
For production deployments, review the [known limitations](#known-limitations)
section and ensure all required environment variables and services are configured.