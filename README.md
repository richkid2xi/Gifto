# Gifto

Gifto is a Solana Devnet gift-transfer app that lets anyone send crypto via a
private link to a recipient who can claim the gift and request a Ghana cedi
(MoMo) payout — no crypto wallet needed by the recipient.

## What it does

- **Sender**: Connects a Solana wallet, funds an on-chain escrow, shares a
  private claim link with a recipient, and can reclaim expired unclaimed gifts
  on-chain (`refund_sol` / `refund_token`).
- **Recipient**: Opens the link, enters a 4-digit PIN (optional), and receives the
  gift value in Ghana cedis (GH¢) via Mobile Money (MTN MoMo, Telecel Cash, AT
  Money) — the payout is processed through Paystack.
- **Treasury & Off-Ramp Liquidity**: `/api/liquidity/status` and `/app/settings`
  monitor on-chain Solana treasury reserves against Paystack GHS float and
  active escrow obligations.
- **Key technology**: Solana escrow for holding the gift, CoinGecko API for
  Ghana-cedi (GHS) price quotes, Paystack for local payouts, and Vercel
  serverless deployment (`api/index.ts` + `vercel.json`).

---

## Screenshots

<table>
  <tr>
    <td><b>iPhone 14 Pro Max</b></td>
    <td><b>Samsung Galaxy S24 Ultra</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/iPhone-14-PRO-MAX.png" alt="Gifto dashboard on iPhone 14 Pro Max" width="260"/></td>
    <td><img src="docs/screenshots/Galaxy-S24-ULTRA.png" alt="Gifto dashboard on Galaxy S24 Ultra" width="260"/></td>
  </tr>
  <tr>
    <td><b>MacBook Air</b></td>
    <td><b>Dell Laptop</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/Macbook-Air.png" alt="Gifto dashboard on MacBook Air" width="260"/></td>
    <td><img src="docs/screenshots/Dell.png" alt="Gifto dashboard on Dell laptop" width="260"/></td>
  </tr>
</table>

### Live project

- **Live site**: *https://sendgifto.vercel.app*
- **YouTube explainer**: *https://www.youtube.com/watch?v=3S47uoM9YhU*
- **X (Twitter) updates**: *https://x.com/elitechcreative*

---

## How CoinGecko API is used

CoinGecko API data drives every pricing, valuation, and route-health decision across Gifto (with CoinGecko attribution displayed wherever data appears):

- **`/simple/price` (`vs_currencies=ghs,usd`, `include_24hr_change=true`, `include_24hr_vol=true`)**:
  - Powers `POST /api/quotes` to lock live GHS-to-SOL/USDC conversion rates for 120 seconds before a sender signs an escrow transaction.
  - Powers `GET /api/rates` for the public Landing calculator and the floating live converter widget.
  - Powers `GET /api/wallets/:wallet/balances` to value the sender's Devnet SOL & USDC balances in GH¢.
  - Powers `GET /api/liquidity/status` to value on-chain Solana Treasury reserves in GH¢ against Paystack GHS float and active escrow obligations.
- **`/coins/{id}/market_chart` (`vs_currency=ghs&days=7`)**:
  - Powers `GET /api/market-insights` to render live 7-day GHS price sparklines and compute 24h volatility route health (`Liquid` vs `Volatile`) on the landing page.

## How Solana is used

- **Wallet connection & transaction signing**: Senders connect Phantom, Solflare, or any Solana Wallet Standard wallet via `@solana/kit` and `@solana/react`, and sign `lock_sol` / `lock_token` and `refund_sol` / `refund_token` transactions directly on Solana Devnet.
- **Anchor Escrow Program (`Fxs1kvBWrbb12Kx4gYXoBf697JPDPRWY8HhB6xfZFMjA`)**: Holds native SOL or SPL USDC in deterministic escrow PDAs (`["escrow", sender, gift_id]`), releases funds to `SOLANA_TREASURY_PUBKEY` upon recipient claim, and lets senders reclaim expired unclaimed gifts on-chain.
- **On-chain verification & wallet auth**: The API verifies confirmed Devnet transactions (`getSignatureStatuses`, `getTransaction` v0/v1, `getAccountInfo`) before activating claim links or recording refunds, and gates private recipient feedback behind a wallet-signed message challenge.

## What was built from 1 Dec onwards

- Deployed and initialized the Anchor escrow program (`anchor/programs/gifto-escrow/src/lib.rs`) on Solana Devnet.
- Built the full Express + Prisma/PostgreSQL backend (`server/index.ts`, `server/solana.ts`, `server/paystack.ts`, `server/security.ts`, `server/walletFeedback.ts`) and Vercel serverless adapter (`api/index.ts`, `vercel.json`).
- Replaced mock/demo sender flows with live Solana Devnet balances, CoinGecko quotes, 7-day GHS market insights (`/api/market-insights`), on-chain expired-gift reclaim (`/api/transfers/:id/reclaim/*`), Paystack Ghana MoMo payouts, and the Treasury & Off-Ramp Liquidity monitor (`/api/liquidity/status`).

---

## Architecture & End-to-End Flow

```
Sender                            Recipient
  │                                   │
  │ 1. Connect Solana wallet          │
  │ ────────────────────────────────▶│
  │                                   │
  │ 2. Set gift amount & recipient    │
  │ ────────────────────────────────▶│
  │                                   │
  │ 3. Wallet signs lock instruction  │
  │ ───────────────────────▶ (on-chain) │
  │                                   │
  │ 4. API creates escrow & claim link│
  │ ──────────────────────────────────────────────▶│
  │                                   │
  │ 5. Share private link + PIN (if set)│
  │                                   │
  │ 6. Recipient opens link, enters PIN │
  │ ──────────────────────────────────────────────▶│
  │                                   │
  │ 7. CoinGecko quote → GHS conversion │
  │ ──────────────────────────────────────────────────────▶│
  │                                   │
  │ 8. MoMo payout via Paystack       │
  │                                   │
  │ 9. Recipient receives GH¢ in MoMo wallet │
  │                                   │
  ▼                                   ▼
```

### Data Flow

1. **Quote**: Sender enters gift amount in GH¢ → `createLiveQuote` calls
   CoinGecko `/simple/price` (`ids=solana,usd-coin,pyth-network&vs_currencies=ghs`)
   to get BTC/USDC/PYTH → GHS conversion rates.
2. **Escrow**: API builds Solana instruction (Anchor program) → wallet signs →
   on-chain transaction locks the gift in escrow.
3. **Claim**: Recipient opens claim link → PIN verification (optional) →
   CoinGecko-derived quote is re-fetched for current GHS rate → MoMo details
   collected → Paystack single transfer initiates payout.
4. **Payout**: Paystack sends GH¢ to the recipient's MoMo number; status is
   tracked on-chain and via Paystack webhooks.

---

### How CoinGecko API is Used

| Feature                   | Endpoint                            | Data                                                                                           | Caching                                                             |
| ------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Live quotes**           | `GET /api/rates`                    | `simple/price` → `{sol, usdc, pyth: ghs, usd}`                                                 | 15‑second in‑memory TTL (`coinGeckoCache`)                          |
| **Per‑gift quote**        | `POST /api/quotes`                  | Custom amount + asset → returns `LiveQuote` (amountGhs, tokenPriceGhs, amountToken, expiresAt) | per‑request; no cross‑gift cache                                    |
| **Wallet balances**       | `GET /api/wallets/:wallet/balances` | Per‑asset pricing with CoinGecko rates; `valueGhs` = balance × price                           | 15‑second TTL per wallet; falls back to `null` if price unavailable |
| **Claim quote**           | `GET /api/claims/:token/quote`      | Re‑fetches current GHS quote at claim time; includes delivery fee & net amount                 | per‑request                                                         |
| **Live converter widget** | `GET /api/rates`                    | Multi‑currency conversion (SOL/USDC → GHS/USD) in floating popover                             | 15‑second shared TTL                                                |

**Attribution**: Every screen that displays CoinGecko‑derived prices includes a
compact link: `Price data by CoinGecko` →
`https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral`. This
complies with CoinGecko's attribution requirements and gives users a path to the
API documentation.

**Rate limiting & degradation**: The 15‑second cache prevents excessive Pro API
calls. If the API is temporarily unavailable, the app gracefully degrades:
display "Live CoinGecko price unavailable" with a "Refresh" button, and show
the last‑known prices with a banner rather than breaking the entire quote flow.

---

### How Solana is Used

| Component                                                                       | Description                                                                                                               |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Wallet connection**                                                           | `@solana/react` `useWallet` + `@solana/kit` `useClient` — connects via browser provider (Phantom, Slope, etc.) on Devnet. |
| **Escrow program**                                                              | Anchor program (`anchor/`) with `declare_id!` matching                                                                    |
| `SOLANA_ESCROW_PROGRAM_ID`. Handles lock, release, and settlement instructions. |
| **On-chain flow**                                                               | 1. Sender funds & initializes escrow → 2. Wallet signs lock                                                               |
| instruction (SPL‑Token or Token‑2022 transfer) → 3. Transaction confirmed       |
| on Devnet → 4. API verifies signature via `getSignatureStatuses` +              |
| `getTransaction` → 5. Escrow account state validated (`validateLockedEscrow`).  |
| **Asset configuration**                                                         | `SOLANA_DEVNET_USDC_MINT` (standard SPL USDC) + optional                                                                  |
| `SOLANA_PYTH_MINT` (custom Devnet mint; currently configured as a test mint).   |
| **RPC**                                                                         | All RPC calls go through `https://api.devnet.solana.com` (configured in                                                   |
| `SOLANA_RPC_URL`). The API server proxies `/api/solana-rpc` to this URL.        |
| **Environment requirements**                                                    | `SOLANA_RPC_URL`, `SOLANA_NETWORK=devnet`,                                                                                |
| `SOLANA_ESCROW_PROGRAM_ID`, `SOLANA_ESCROW_AUTHORITY_PUBKEY`,                   |
| `SOLANA_ESCROW_AUTHORITY_SECRET`, `SOLANA_TREASURY_PUBKEY`. The Anchor          |
| program must be deployed and initialized before any transfers can be created.   |

**Known constraints**: The current integration targets Solana Devnet only. Mainnet
deployment requires recompiling the Anchor program with the correct program ID,
updating all associated env values, and ensuring the treasury holds sufficient
SOL for fee periods.

---

## Requirements

- **Node.js** compatible with the project toolchain in `.mise.toml`
- **npm** (v10+ recommended)
- **PostgreSQL** for persistent quotes, transfers, claims, payouts, and feedback
- **Solana Devnet RPC** access (any public endpoint or self‑hosted)
- **CoinGecko Pro API** access (create a key at <https://www.coingecko.com/en/api>)
- **Paystack** test credentials for Ghana MoMo payouts (optional for demo mode)
- **Modern browser** that supports React 19 + Web Crypto (Chrome, Edge, Firefox)

---

## Configure Environment

`.env` is local‑only and ignored by Git. Create your local `.env` from the
shareable `.env.example` template. Fill values only in `.env` or your deployment
secret manager. **Never commit `.env`, private keys, provider keys, or populated
environment files.**

| Variable                                                     | Required for                            | How to obtain / purpose                                                                                                                                                  |
| ------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                               | API persistence                         | PostgreSQL connection string (e.g. Neon: `postgresql://user:pw@ep-xxx.neon.io:5432/db`). Create the database first, then run `npm run db:generate && npm run db:deploy`. |
| `SOLANA_RPC_URL`                                             | Wallet balances, quotes, escrow, claims | Solana **Devnet** RPC endpoint (e.g. `https://api.devnet.solana.com`). Use the same cluster for the deployed program and wallets.                                        |
| `SOLANA_NETWORK`                                             | Solana configuration                    | Set to `devnet`.                                                                                                                                                         |
| `SOLANA_ESCROW_PROGRAM_ID`                                   | Escrow creation & settlement            | Public key of the deployed Anchor program. Must match `anchor/target/`, `lib.rs` `declare_id!`, and API config.                                                          |
| `SOLANA_ESCROW_AUTHORITY_PUBKEY`                             | Escrow settlement                       | Public key of the server authority; must match the on‑chain program configuration.                                                                                       |
| `SOLANA_ESCROW_AUTHORITY_SECRET`                             | Escrow settlement                       | **Server‑only** keypair secret. Manage via secret manager; never in frontend vars or source control.                                                                     |
| `SOLANA_TREASURY_PUBKEY`                                     | Escrow settlement                       | On‑chain treasury address; must match the deployed program.                                                                                                              |
| `SOLANA_USDC_MINT`                                           | Optional legacy/custom override         | Standard Devnet USDC mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. Retained but not required if using the default.                                               |
| `SOLANA_PYTH_MINT`                                           | Custom Devnet PYTH only                 | Configure a verified custom Devnet mint (the official PYTH mint is Mainnet‑only). Leaving blank disables PYTH sends.                                                     |
| `COINGECKO_API_BASE_URL`                                     | Live quotes                             | Default `https://pro-api.coingecko.com/api/v3`. Override only if using a custom CoinGecko plan.                                                                          |
| `COINGECKO_API_KEY`                                          | Live quotes                             | Create a key in the [CoinGecko Developer Dashboard](https://www.coingecko.com/en/api). Required for Pro API access.                                                      |
| `COINGECKO_API_KEY_HEADER`                                   | Optional auth‑header override           | Default `x-cg-pro-api-key`. Must match the header used when generating the CoinGecko key.                                                                                |
| `COINGECKO_SOL_ID`, `COINGECKO_USDC_ID`, `COINGECKO_PYTH_ID` | Retained legacy/scaffolding             | Application constants in `server/config.ts`; values `solana`, `usd-coin`, `pyth-network`.                                                                                |
| `PAYSTACK_SECRET_KEY`                                        | Ghana MoMo payout                       | Create test keys at <https://dashboard.paystack.com/>. Keep on the API server only.                                                                                      |
| `PAYSTACK_BASE_URL`                                          | Paystack API                            | Optional override; default `https://api.paystack.co`.                                                                                                                    |
| `PIN_HASH_SECRET`                                            | PIN‑protected gifts                     | Random secret ≥32 chars (e.g. `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`). Server‑only.                                       |
| `API_PORT`                                                   | Local API server                        | Optional; API defaults to port `3001`.                                                                                                                                   |
| `PORT`                                                       | Vite development server                 | Optional; Vite defaults to port `8443`.                                                                                                                                  |
| `FIGMA_PUBLIC_URL`                                           | Figma Make hosting                      | Optional public base path when deploying through Figma Make.                                                                                                             |
| `FIGMA_DEV_SERVER_HOST`                                      | Figma Make hosting                      | Optional dev/preview host override.                                                                                                                                      |
| `VITE_DEMO`                                                  | Explicit demo mode                      | Set to `true` only for explicit development demo simulation; leave blank for live/unconfigured behavior.                                                                 |

> **Never put `SOLANA_ESCROW_AUTHORITY_SECRET` in a `VITE_` variable.** The sender signs the lock transaction with their connected wallet; the server authority is used only for the configured settlement operation.

### Install and run locally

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

4. **Start the API and Vite in separate terminals**:

   ```sh
   # Terminal 1 — API server (proxies /api to Vite)
   npm run dev:api
   ```

   ```sh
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

### Paystack setup and payout flow

1. Create Paystack test credentials and configure `PAYSTACK_SECRET_KEY` on the API.
2. Configure Paystack's webhook URL to the deployed API route
   `/api/paystack/webhook`; local status polling can be exercised without a
   public webhook endpoint.
3. Ensure the Paystack transfer balance is funded for test payouts.
4. Submit test Ghana MoMo payouts and verify both asynchronous webhook updates
   and API status checks before considering a live rollout.

> The Solana settlement sends escrowed assets to the configured treasury. It does
> **not** automatically convert those assets or fund the Paystack balance. The
> Paystack balance must be funded separately.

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
```

`npx prisma validate` validates the Prisma schema without connecting to a
database, but Prisma still requires a non‑empty `DATABASE_URL` value. If your
local `.env` is intentionally blank, set a temporary placeholder URL in the shell
for schema validation/generation; this does not connect to a database. Do not run
migration deployment against an unknown or production database.

---

## Known limitations

- The current integration targets Solana **Devnet** only; mainnet deployment
  requires independent program compilation and verification.
- No production deployment, real Paystack payout, or real‑money transaction
  should be assumed from a successful local build.
- Anchor compilation/deployment must be independently completed and verified with
  the configured program ID, authority, and treasury.
- Solana treasury receipts are not automatically converted to GHS or transferred
  into the Paystack balance.
- Quote presentation currently does not include Paystack transfer fees or separate
  conversion/settlement costs.
- Support, legal acceptance, and some notification preferences are still
  local/sample UI behavior; they do not represent persisted production services.
- Database migrations must be applied to the intended database before API‑backed
  records can be used.
- **Payouts are not live yet.** Paystack payouts (Ghana MoMo transfers) are
  awaiting Paystack verification; Paystack does not allow money transfers from
  starter businesses, so payouts cannot go live until the account is verified
  and upgraded. Once verified, live payouts will be enabled and this limitation
  removed. All other app functionality works end-to-end.
- **Wallet connection is desktop‑browser‑focused.** Connecting a wallet to send or
  sign escrow transactions currently relies on a desktop browser wallet extension
  (Phantom, Solflare, etc.) or a wallet's built‑in browser. Mobile wallet app
  connection/handoff support for senders is an active improvement we are building
  toward — recipients can still open claim links and receive on any device without
  a wallet, but sender-side wallet connection on mobile is not yet supported.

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
