# Gifto

Gifto is a Solana gift-transfer app that lets anyone send crypto via a private link
to a recipient who can claim the gift and request a Ghana cedi (GH¢) Mobile Money
(MoMo) payout — no crypto wallet needed by the recipient.

### Links & Demo

- **Live App:** https://sendgifto.vercel.app/
- **YouTube Explainer Video:** https://www.youtube.com/watch?v=3S47uoM9YhU&feature=youtu.be
- **X Post:** https://x.com/elitechcreative/status/2130231716195516768

> **Hackathon Build:** Gifto was built from scratch specifically for the **Superteam × CoinGecko Long Tail Hackathon (Consumer Apps Track)**.

## Screenshots

| Desktop — Send & Live Quotes | Desktop — Workspace Overview |
| :---: | :---: |
| ![Gifto Desktop View on MacBook Air](docs/screenshots/Macbook-Air.png) | ![Gifto Desktop View on Dell](docs/screenshots/Dell.png) |

| Mobile — Claim Flow | Mobile — MoMo Cash-Out |
| :---: | :---: |
| ![Gifto Mobile Claim Flow on iPhone 14 Pro Max](docs/screenshots/iPhone-14-PRO-MAX.png) | ![Gifto Mobile View on Galaxy S24 Ultra](docs/screenshots/Galaxy-S24-ULTRA.png) |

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

## Judge Quick-Test Guide (2-Minute End-to-End Walkthrough)

> **Built for the Superteam × CoinGecko Long Tail Hackathon (Consumer Apps Track):**
> A non-crypto recipient can open a private link and cash out to Ghana Mobile Money in under 60 seconds without a wallet, seed phrase, or exchange account.

### Part 1: Sender Flow (Create & Lock a Gift)

1. **Open the live site** (or local app at `http://localhost:8443`) and click **Launch App** → **Connect Wallet** (Phantom or Solflare on **Solana Devnet** with a small Devnet SOL/USDC balance).
2. **Step 1 — What (`/app/send`):**
   - Pick **SOL** or **USDC** (CoinGecko live GHS pricing is shown inline).
   - Enter a gift amount in **GH¢** (e.g. `50`), a recipient name (e.g. `Ama`), and an optional note, then click **Continue**.
3. **Step 2 — Rules (`/app/send/rules`):**
   - Optionally toggle **Protect with a PIN** (auto-generates a 4-digit code), choose an expiry window (e.g. `7 days`), and choose who covers the 2% fee. Click **Review gift**.
4. **Step 3 — Review & Lock (`/app/send/review`):**
   - Inspect the live **CoinGecko** `GH¢` rate, countdown timer, and exact token lock amount.
   - Click **Approve & lock gift** and sign the Solana Devnet escrow transaction in your wallet.
5. **Share (`/app/send/done/:id`):**
   - Copy the generated **private claim link** (and note the 4-digit PIN if enabled).

### Part 2: Claimer Flow (No Crypto Wallet Required)

1. **Open the claim link** in a fresh tab or mobile browser (`/claim/:id`).
2. **Unwrap & PIN:** Click **Open gift**. If PIN-protected, enter the 4-digit PIN to reveal the animated gift card and `GH¢` value.
3. **Enter MoMo Details (`/claim/:id/receive`):**
   - Select a Ghana Mobile Money network (**MTN MoMo**, **Telecel Cash**, or **AT Money** — auto-detected from prefix) and enter/confirm a 10-digit Ghana phone number (e.g. `055 123 4567`).
4. **Review & Cash Out (`/claim/:id/confirm`):**
   - Verify the masked number, review the **CoinGecko-backed** quote and fee breakdown, check the confirmation box, and click **Confirm & receive money**.
5. **Processing & Receipt:**
   - Watch the live payout steps (`Swapping/routing` → `Sending to MoMo` → `Payment sent`) settle onto a printable/shareable receipt, with an optional thank-you note sent back to the sender's dashboard.

### How CoinGecko & Solana Power This Flow

- **CoinGecko API (`/simple/price`):** Drives live `SOL/USDC → GHS` conversion on Send, re-quotes at Claim time so recipients see exact cedi payouts, and powers the floating live converter across the app with visible attribution.
- **Solana (`gifto-escrow` Anchor program):** Locks sender funds on-chain until claimed or reclaimed after expiry (`refund_sol` / `refund_token`).
- **Jupiter + Fonbnk (+ Paystack fallback):** Normalizes `SOL → USDC` via Jupiter Swap API v2 (Devnet pass-through on Devnet) and routes `GHS` payouts to MTN/Telecel/AT Mobile Money.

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

### Payout Calculation: Flat 2% Fee, Whole Cedis

- Gifto deducts a **flat 2% service fee** (`FEE_RATE = 0.02` in
  `src/lib/claim/constants.ts`, surfaced in the UI via `feePercent()`), so
  `net = gross − (gross × 0.02)`.
- Ghana Mobile Money payouts through Fonbnk are **whole cedis only**
  (Fonbnk GHS currency: `step: 1`, `supportsDecimals: false`). The server
  therefore rounds the net amount with `Math.round` **before** storing the
  payout, requesting a Fonbnk quote, or creating a Fonbnk order; the claim UI
  applies the same whole-GHS rounding on the done/receipt screens.
- Fonbnk quote limits are validated on the **rounded** amount:
  `validateGhanaMomoQuote` (`server/fonbnk.ts`) requires 10–5,976 GHS after
  rounding. Fractional amounts produced by the 2% deduction (e.g. GH¢49.00
  from a GH¢50 gift) are a normal, supported case, not an error.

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

- **Fonbnk orders** (`POST /api/v2/order`) use the nested deposit/payout
  payload with `quoteId`, `userEmail`, `userCountryIsoCode`, `userIp`, and
  `fieldsToCreateOrder` (`phoneNumber`, `carrierCode`,
  `blockchainWalletAddress`). Solana USDC deposits use currency code
  `SOLANA_USDC`; Ghana MoMo carriers are `gh_mtn`, `gh_vodafone`, and
  `gh_airtel_tigo`. Order creation is verified against the Fonbnk sandbox
  (project `6b17f6be460eb0a3ec5be520`, with the Fonbnk `create-users`
  capability enabled on that sandbox project):
  - **Sender wallet & balance requirement:** Fonbnk requires a
    `blockchainWalletAddress` and balance-checks it at order creation even in
    sandbox. The server sends `FONBNK_SENDER_WALLET_ADDRESS` when set,
    otherwise it falls back to the gift sender's wallet
    (`transfer.senderWallet`). Missing wallet → `WALLET_ADDRESS_REQUIRED`;
    insufficient USDC → `INSUFFICIENT_SENDER_WALLET_BALANCE` (observed: a
    49 GHS payout needs a 4.011173 `SOLANA_USDC` deposit at a 12.53 rate, so
    fund the sender wallet above the quoted deposit amount); a second order
    on a wallet with an open order → `SENDER_WALLET_HAS_OPEN_ORDER`.
    `FONBNK_SENDER_WALLET_ADDRESS` is a **public address only** — never put a
    seed phrase or private key in `.env`; the server only sends the address.
  - Crypto deposits stay in `deposit_awaiting` until confirmed via
    `POST /api/v2/order/confirm` with a `blockchainTransactionHash`. On the
    sandbox host the server sends forced `deposit_success`/`payout_success`
    flows and confirms with `FONBNK_SANDBOX_TRANSACTION_HASH` (or a generated
    deterministic sandbox hash); on mainnet a real USDC transfer to the
    order's deposit address must be submitted and confirmed before Fonbnk
    releases the MoMo payout (see the mainnet checklist below).
  - **Order tracking:** the payout's `providerReference` stores the Fonbnk
    `orderId` and `orderParams` is the payout idempotency key. Orders are
    tracked through `deposit_awaiting` / `deposit_validating` /
    `payout_pending` → `payout_successful`, by API polling
    (`GET /api/v2/order?orderParams=…`), the Fonbnk webhook
    (`POST /api/fonbnk/webhook`), and the `fonbnkOrder` summary returned on
    payout responses. `deposit_expired` (and `deposit_invalid`) map to
    payout `FAILED` — an expired deposit window never releases MoMo funds.
  - When `FONBNK_FALLBACK_TO_PAYSTACK=true`, recoverable Fonbnk errors
    (unconfigured, unavailable, route errors such as the balance check above)
    fall back to Paystack; order-creation errors are logged with their
    Fonbnk code before falling back.
- **`deposit_awaiting` vs `sandbox_simulated`:** these are different states and
  must not be conflated.
  - `deposit_awaiting` is a **real Fonbnk order** awaiting its `SOLANA_USDC`
    deposit. The order is created for one specific transfer
    (`orderParams` = payout idempotency key `gifto-<transferId>-<attempt>`,
    stored as the payout's `providerReference` = Fonbnk `orderId`), and the
    payout stays `PROCESSING` (claim UI: "sending") — it is **not** settled
    and no MoMo money has moved. The server records the expected deposit
    (currency `SOLANA_USDC`, amount, and the deposit wallet address from
    Fonbnk's `transferInstructions`) in the transfer's status-event history
    and returns it on payout responses as `fonbnkOrder` (`orderId`, `status`,
    `depositCurrencyCode`, `depositAmount`, `payoutCurrencyCode`,
    `payoutAmount`, `depositInstructions`, `expiresAt`), so separate test
    orders (e.g. a GHS 20.00 quote vs a GH¢49.00 net claim) are always
    traceable to their own transfer. The MoMo payout is released only after
    the USDC deposit validates (`deposit_successful` → `payout_pending` →
    `payout_successful`); `deposit_invalid`/`deposit_expired` map to `FAILED`.
  - `sandbox_simulated` is a **Devnet/sandbox-only completion marker** used
    when live order/fallback execution isn't completed locally — Fonbnk
    and/or Paystack are unavailable or reject locally while
    `SOLANA_NETWORK=devnet`, `SOLANA_CLUSTER=devnet`, or
    `PAYOUT_SIMULATE_ON_SANDBOX_FALLBACK=true`: the payout is marked
    `COMPLETED` with `provider=sandbox_simulated` and a
    `sandbox_simulated_<idempotencyKey>` reference so the claim flow can be
    tested end to end. **No Fonbnk order is created and no real MoMo payment
    occurs** in this state, even though the claim UI shows a completed
    receipt. This is a local-testing dead end, not a provider success, and
    must **never** be enabled on mainnet (the server logs a warning saying
    no order/payment was created when it fires).
- **Jupiter SOL → USDC normalization** (`server/jupiter.ts`,
  `swapSolToUsdc`): when the gift asset is SOL, the payout path normalizes
  the amount before the Fonbnk quote.
  - **Devnet/testing:** when `SOLANA_CLUSTER=devnet` or
    `SOLANA_NETWORK=devnet` (or no `JUPITER_API_KEY` is set), a simulated
    1:1 atomic pass-through is used (`simulated=true`) so local/Devnet
    testing never breaks on Mainnet liquidity requirements. No Jupiter API
    call is made; this is unrelated to the `sandbox_simulated` payout
    marker above.
  - **Mainnet configuration:** with non-Devnet config and `JUPITER_API_KEY`
    set, the server calls Jupiter Swap API v2 `GET /order`
    (SOL mint → USDC mint, `slippageBps=50`) and `POST /execute` against
    `JUPITER_BASE_URL` (default `https://api.jup.ag/swap/v2`, authenticated
    with `x-api-key`). Quote/execute handling and error mapping are covered
    by `npm run test:jupiter`; swap failures are logged and do not by
    themselves block the GHS payout path, which still quotes from the
    stored GHS amount.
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

| Variable                                                     | Required for                            | How to obtain / purpose                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                               | API persistence                         | PostgreSQL connection string (e.g. Neon: `postgresql://user:pw@ep-xxx.neon.io:5432/db`). Create the database first, then run `npm run db:generate && npm run db:deploy`.                                                                                                                        |
| `SOLANA_RPC_URL`                                             | Wallet balances, quotes, escrow, claims | Solana **Devnet** RPC endpoint (e.g. `https://api.devnet.solana.com`). Use the same cluster for the deployed program and wallets.                                                                                                                                                               |
| `SOLANA_NETWORK`                                             | Solana configuration                    | Set to `devnet`.                                                                                                                                                                                                                                                                                |
| `SOLANA_ESCROW_PROGRAM_ID`                                   | Escrow creation & settlement            | Public key of the deployed Anchor program. Must match `anchor/target/`, `lib.rs` `declare_id!`, and API config.                                                                                                                                                                                 |
| `SOLANA_ESCROW_AUTHORITY_PUBKEY`                             | Escrow settlement                       | Public key of the server authority; must match the on‑chain program configuration.                                                                                                                                                                                                              |
| `SOLANA_ESCROW_AUTHORITY_SECRET`                             | Escrow settlement                       | **Server‑only** keypair secret. Manage via secret manager; never in frontend vars or source control.                                                                                                                                                                                            |
| `SOLANA_TREASURY_PUBKEY`                                     | Escrow settlement                       | On‑chain treasury address; must match the deployed program.                                                                                                                                                                                                                                     |
| `SOLANA_DEVNET_USDC_MINT`                                    | Optional legacy/custom override         | Standard Devnet USDC mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. Retained but not required if using the default.                                                                                                                                                                      |
| `SOLANA_PYTH_MINT`                                           | Custom Devnet PYTH only                 | Configure a verified custom Devnet mint (the official PYTH mint is Mainnet‑only). Leaving blank disables PYTH sends.                                                                                                                                                                            |
| `COINGECKO_API_BASE_URL`                                     | Live quotes                             | Default `https://pro-api.coingecko.com/api/v3`. Override only if using a custom CoinGecko plan.                                                                                                                                                                                                 |
| `COINGECKO_API_KEY`                                          | Live quotes                             | Create a key in the [CoinGecko Developer Dashboard](https://www.coingecko.com/en/api). Required for Pro API access.                                                                                                                                                                             |
| `COINGECKO_API_KEY_HEADER`                                   | Optional auth‑header override           | Default `x-cg-pro-api-key`. Must match the header used when generating the CoinGecko key.                                                                                                                                                                                                       |
| `COINGECKO_SOL_ID`, `COINGECKO_USDC_ID`, `COINGECKO_PYTH_ID` | Retired legacy/scaffolding              | Application constants in `server/config.ts`; values `solana`, `usd-coin`, `pyth-network`.                                                                                                                                                                                                       |
| `PAYOUT_PROVIDER`                                            | Off-ramp payout routing                 | `auto` \| `fonbnk` \| `paystack`. Default `auto`.                                                                                                                                                                                                                                               |
| `FONBNK_BASE_URL`                                            | Fonbnk SDK                              | Default `https://sandbox-api.fonbnk.com`.                                                                                                                                                                                                                                                       |
| `FONBNK_CLIENT_ID`                                           | Fonbnk quote/order                      | Provided by Fonbnk support after sandbox program setup.                                                                                                                                                                                                                                         |
| `FONBNK_CLIENT_SECRET`                                       | Fonbnk quote/order                      | Base64‑decoded to sign HMAC requests. Provided by Fonbnk support after sandbox program setup.                                                                                                                                                                                                   |
| `FONBNK_WEBHOOK_SECRET`                                      | Fonbnk webhook verification             | Base64‑encoded secret for `x-fonbnk-signature` HMAC verification.                                                                                                                                                                                                                               |
| `FONBNK_FALLBACK_TO_PAYSTACK`                                | Fonbnk → Paystack fallback              | `true` (default) or `false`. When `true`, automatic Paystack fallback occurs on recoverable Fonbnk errors.                                                                                                                                                                                      |
| `FONBNK_SENDER_WALLET_ADDRESS`                               | Fonbnk sender wallet (public address)   | Public Solana address sent as `blockchainWalletAddress`. Must hold at least the quoted `SOLANA_USDC` deposit amount or Fonbnk rejects order creation (`INSUFFICIENT_SENDER_WALLET_BALANCE`). Falls back to the gift sender's wallet when unset. Public address only — never a seed/private key. |
| `FONBNK_USER_EMAIL`                                          | Fonbnk order user email                 | Optional override; defaults to `gifto+<phone>@example.com` per payout.                                                                                                                                                                                                                          |
| `FONBNK_USER_IP`                                             | Fonbnk order user IP                    | Optional override; defaults to the claim request IP, then `203.0.113.1`.                                                                                                                                                                                                                        |
| `FONBNK_SANDBOX_TRANSACTION_HASH`                            | Fonbnk sandbox confirm                  | Optional sandbox-only `blockchainTransactionHash` for order confirm; a deterministic hash is generated when unset. Never use on mainnet.                                                                                                                                                        |
| `PAYOUT_SIMULATE_ON_SANDBOX_FALLBACK`                        | Devnet payout simulation                | Devnet/sandbox testing only. When `true` (or on Devnet), failed live payouts are marked `sandbox_simulated` locally with no real MoMo payment. Never enable on mainnet.                                                                                                                         |
| `JUPITER_API_KEY`                                            | Jupiter Swap API v2                     | Obtain from the [Jupiter Developer Platform](https://developers.jup.ag/portal/gifto/gifto/api-keys).                                                                                                                                                                                            |
| `JUPITER_BASE_URL`                                           | Jupiter API base URL                    | Default `https://api.jup.ag/swap/v2`.                                                                                                                                                                                                                                                           |
| `PAYSTACK_SECRET_KEY`                                        | Ghana MoMo payout                       | Create test keys at <https://dashboard.paystack.com/>. Keep on the API server only.                                                                                                                                                                                                             |
| `PAYSTACK_BASE_URL`                                          | Paystack API                            | Optional override; default `https://api.paystack.co`.                                                                                                                                                                                                                                           |
| `PIN_HASH_SECRET`                                            | PIN‑protected gifts                     | Random secret ≥32 chars (e.g. `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`). Server‑only.                                                                                                                                                              |
| `API_PORT`                                                   | Local API server                        | Optional; API defaults to port `3001`.                                                                                                                                                                                                                                                          |
| `PORT`                                                       | Vite development server                 | Optional; Vite defaults to port `8443`.                                                                                                                                                                                                                                                         |
| `FIGMA_PUBLIC_URL`                                           | Figma Make hosting                      | Optional public base path when deploying through Figma Make.                                                                                                                                                                                                                                    |
| `FIGMA_DEV_SERVER_HOST`                                      | Figma Make hosting                      | Optional dev/preview host override.                                                                                                                                                                                                                                                             |
| `VITE_DEMO`                                                  | Explicit demo mode                      | Set to `true` only for explicit development demo simulation; leave blank for live/unconfigured behavior.                                                                                                                                                                                        |

> **Never put `SOLANA_ESCROW_AUTHORITY_SECRET` in a `VITE_` variable.** The sender signs the lock transaction with their connected wallet; the server authority is used only for the configured settlement operation.

---

## Configure Environment

`.env` is local‑only and ignored by Git. Create your local `.env` from the
shareable `.env.example` template. Fill values only in `.env` or your deployment
secret manager. **Never commit `.env`, private keys, provider keys, or populated
environment files.**

### New `.env` variables added for this off-ramp architecture:

| Variable                              | Required for                          | How to obtain / purpose                                                                                                                                                       |
| ------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PAYOUT_PROVIDER`                     | Off-ramp payout routing               | `auto` (default) \| `fonbnk` \| `paystack`. Controls which provider handles MoMo payouts.                                                                                     |
| `FONBNK_BASE_URL`                     | Fonbnk SDK                            | Default `https://sandbox-api.fonbnk.com`.                                                                                                                                     |
| `FONBNK_CLIENT_ID`                    | Fonbnk quote/order                    | Provided by Fonbnk support after sandbox program setup. Required for `createFonbnkOrder` and `getFonbnkQuote`.                                                                |
| `FONBNK_CLIENT_SECRET`                | Fonbnk quote/order                    | Base64‑decoded to sign HMAC requests (`"${timestamp}:${endpoint}"`). Provided by Fonbnk support after sandbox program setup.                                                  |
| `FONBNK_WEBHOOK_SECRET`               | Fonbnk webhook verification           | Base64‑encoded secret for `x-fonbnk-signature` HMAC verification in `POST /api/fonbnk/webhook`.                                                                               |
| `FONBNK_FALLBACK_TO_PAYSTACK`         | Fonbnk → Paystack fallback            | `true` (default) or `false`. When `true`, automatic Paystack fallback occurs on recoverable Fonbnk errors.                                                                    |
| `FONBNK_SENDER_WALLET_ADDRESS`        | Fonbnk sender wallet (public address) | Public Solana address sent as `blockchainWalletAddress`; must hold ≥ the quoted `SOLANA_USDC` amount. Falls back to the gift sender's wallet when unset. Public address only. |
| `FONBNK_USER_EMAIL`                   | Fonbnk order user email               | Optional override; defaults to `gifto+<phone>@example.com` per payout.                                                                                                        |
| `FONBNK_USER_IP`                      | Fonbnk order user IP                  | Optional override; defaults to the claim request IP, then `203.0.113.1`.                                                                                                      |
| `FONBNK_SANDBOX_TRANSACTION_HASH`     | Fonbnk sandbox confirm                | Optional sandbox-only confirm hash; deterministic hash generated when unset.                                                                                                  |
| `PAYOUT_SIMULATE_ON_SANDBOX_FALLBACK` | Devnet payout simulation              | Devnet/sandbox only (`true` enables `sandbox_simulated` completion). Never on mainnet.                                                                                        |
| `JUPITER_API_KEY`                     | Jupiter Swap API v2                   | Obtain from the [Jupiter Developer Platform](https://developers.jup.ag/portal/gifto/gifto/api-keys). Required for `getJupiterSwapQuote` + `executeJupiterSwap`.               |
| `JUPITER_BASE_URL`                    | Jupiter API base URL                  | Default `https://api.jup.ag/swap/v2`.                                                                                                                                         |

### Existing `.env` variables (unchanged)

| Variable                         | Required for                            | How to obtain / purpose                                                                                                                                                  |
| -------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                   | API persistence                         | PostgreSQL connection string (e.g. Neon: `postgresql://user:pw@ep-xxx.neon.io:5432/db`). Create the database first, then run `npm run db:generate && npm run db:deploy`. |
| `SOLANA_RPC_URL`                 | Wallet balances, quotes, escrow, claims | Solana **Devnet** RPC endpoint (e.g. `https://api.devnet.solana.com`).                                                                                                   |
| `SOLANA_NETWORK`                 | Solana configuration                    | Set to `devnet`.                                                                                                                                                         |
| `SOLANA_ESCROW_PROGRAM_ID`       | Escrow creation & settlement            | Public key of the deployed Anchor program. Must match `anchor/target/`, `lib.rs` `declare_id!`, and API config.                                                          |
| `SOLANA_ESCROW_AUTHORITY_PUBKEY` | Escrow settlement                       | Public key of the server authority; must match the on‑chain program configuration.                                                                                       |
| `SOLANA_ESCROW_AUTHORITY_SECRET` | Escrow settlement                       | **Server‑only** keypair secret. Manage via secret manager; never in frontend vars or source control.                                                                     |
| `SOLANA_TREASURY_PUBKEY`         | Escrow settlement                       | On‑chain treasury address; must match the deployed program.                                                                                                              |
| `COINGECKO_API_BASE_URL`         | Live quotes                             | Default `https://pro-api.coingecko.com/api/v3`. Override only if using a custom CoinGecko plan.                                                                          |
| `COINGECKO_API_KEY`              | Live quotes                             | Create a key in the [CoinGecko Developer Dashboard](https://www.coingecko.com/en/api). Required for Pro API access.                                                      |
| `PAYSTACK_SECRET_KEY`            | Ghana MoMo payout                       | Create test keys at <https://dashboard.paystack.com/>. Keep on the API server only.                                                                                      |
| `PAYSTACK_BASE_URL`              | Paystack API                            | Optional override; default `https://api.paystack.co`.                                                                                                                    |
| `PIN_HASH_SECRET`                | PIN‑protected gifts                     | Random secret ≥32 chars (e.g. `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`). Server‑only.                                       |
| `API_PORT`                       | Local API server                        | Optional; API defaults to port `3001`.                                                                                                                                   |
| `PORT`                           | Vite development server                 | Optional; Vite defaults to port `8443`.                                                                                                                                  |
| `FIGMA_PUBLIC_URL`               | Figma Make hosting                      | Optional public base path when deploying through Figma Make.                                                                                                             |
| `FIGMA_DEV_SERVER_HOST`          | Figma Make hosting                      | Optional dev/preview host override.                                                                                                                                      |
| `VITE_DEMO`                      | Explicit demo mode                      | Set to `true` only for explicit development demo simulation; leave blank for live/unconfigured behavior.                                                                 |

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
   - `FONBNK_SENDER_WALLET_ADDRESS` (if using Fonbnk; public Solana address funded with at least the quoted `SOLANA_USDC` deposit amount)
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

## Mainnet Cutover Checklist

Devnet/sandbox verification is not production readiness. Before any mainnet
value moves, complete and verify each item:

- [ ] **Solana mainnet program:** build, audit/review, deploy, and initialize
      the Anchor escrow program on mainnet-beta; make `SOLANA_ESCROW_PROGRAM_ID`,
      `SOLANA_ESCROW_AUTHORITY_PUBKEY`, and `SOLANA_TREASURY_PUBKEY` match the
      deployed program, and point `SOLANA_RPC_URL` at mainnet. Do not merely flip
      `SOLANA_NETWORK` on the Devnet deployment.
- [ ] **Disable all sandbox simulation:** `SOLANA_NETWORK`/`SOLANA_CLUSTER`
      must not be `devnet`, and `PAYOUT_SIMULATE_ON_SANDBOX_FALLBACK` must be
      unset/`false`, so `sandbox_simulated` completion can never fire. Confirm a
      failed provider payout surfaces as failed/processing, never as a locally
      faked completion.
- [ ] **CoinGecko production key** configured; stale-price degradation tested.
- [ ] **Jupiter mainnet:** set `JUPITER_API_KEY` and
      `JUPITER_BASE_URL=https://api.jup.ag/swap/v2` with non-Devnet cluster
      config, and verify a real SOL→USDC quote/execute round-trip (including
      signing/submitting the returned swap transaction) for a small amount.
- [ ] **Fonbnk live credentials:** replace sandbox values with live
      `FONBNK_CLIENT_ID`/`FONBNK_CLIENT_SECRET` against the live Fonbnk host
      (not `sandbox-api.fonbnk.com`), complete Fonbnk live project/`create-users`
      setup, and set `FONBNK_SENDER_WALLET_ADDRESS` to a dedicated, funded
      mainnet wallet holding at least the quoted `SOLANA_USDC` deposit amount
      (plus SOL for fees). Verify the balance check passes for a small order
      without relying on sandbox forced flows.
- [ ] **Real deposit submission:** implement/verify submitting the actual
      USDC transfer to the Fonbnk order's deposit address and confirming it with
      its real `blockchainTransactionHash` — today the server only auto-confirms
      in sandbox forced-flow mode, and a funded live order otherwise waits in
      `deposit_awaiting`/`deposit_validating` until the deposit lands.
- [ ] **Fonbnk webhook:** register the public webhook URL
      (`https://<domain>/api/fonbnk/webhook`), set `FONBNK_WEBHOOK_SECRET`, and
      verify signature validation plus `deposit_expired`/`payout_failed`
      handling end-to-end.
- [ ] **Paystack fallback readiness (if enabled):** use a Registered
      Business account with transfers enabled and a funded GHS balance — Starter
      Business accounts cannot initiate third-party transfers (observed HTTP 400) — with the live secret key and webhook
      (`https://<domain>/api/paystack/webhook`) configured.
- [ ] **Operations:** production database migrations applied, secrets only
      in the deployment secret manager (never `VITE_` vars or source control),
      monitoring/alerting on payout `FAILED`, `deposit_expired`, and
      rate-limit errors, and a small-value mainnet smoke test reconciled against
      the Solana explorer, Fonbnk dashboard, and recipient MoMo credit.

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
For production deployments, review the [known limitations](#known-limitations--current-workarounds)
section and ensure all required environment variables and services are configured.
