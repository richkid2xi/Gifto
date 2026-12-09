# Gifto product handoff

## Product model

Gifto lets a sender connect a Solana wallet, fund a gift and share a private link. The receiver sees Ghana cedis, enters Ghanaian mobile money details and receives a payout without creating a wallet.

Gifto charges a **flat 2% service fee** on each gift (`FEE_RATE = 0.02` in `src/lib/claim/constants.ts`). The net GHS payout is rounded to whole cedis before quoting/paying out (Fonbnk GHS: `step: 1`, `supportsDecimals: false`; validated 10–5,976 GHS on the rounded amount), because Ghana Mobile Money amounts via Fonbnk do not support decimals. Conversion, network and mobile money delivery costs are separate and must be returned by the quote service. Every review screen must show:

- Sender total
- Gift amount
- Gifto service fee
- Conversion cost
- Delivery cost
- Network cost
- Receiver’s estimated net amount in GH¢
- Quote expiry

## Route map

| Route | Purpose | Important states |
| --- | --- | --- |
| `/` | Public landing and fee calculator | Light/dark, legal modals |
| `/connect` | Wallet connection | Default, connecting, rejected, not installed |
| `/app` | Sender dashboard | Populated, empty |
| `/app/send` | Gift details | Liquid, Thin, Risky token |
| `/app/send/rules` | PIN, expiry and fee payer | PIN on/off |
| `/app/send/review` | Final quote and signature | Loading, live, stale, signing, error |
| `/app/send/done/:giftId` | Share link and PIN | Ready, copied |
| `/app/gifts` | Searchable gift history | Filters, empty |
| `/app/gifts/:giftId` | Gift status and timeline | Waiting, opened, claimed, paid, expired, refunded |
| `/app/settings` | Wallet and preferences | Connected, disconnected |
| `/claim/:giftId` | Receiver gift introduction | Default, PIN, claimed, expired, invalid |
| `/claim/:giftId/receive` | Mobile money details | Entry, name verification |
| `/claim/:giftId/confirm` | Final payout confirmation | Live quote, expired quote |
| `/claim/:giftId/processing` | Payout progress | Securing, converting, sending |
| `/claim/:giftId/done` | Receiver receipt | Paid, payout failed |
| `/design-system` | Visual primitives and tokens | Reference |
| `/handoff` | In-app route reference | Reference |

## Global interactions

- Public navigation is transparent over the hero and becomes a floating blurred surface after scrolling.
- Desktop app navigation uses a fixed sidebar. The workspace is the only vertical scrolling region.
- Tablet uses an icon sidebar. Mobile uses the bottom tab bar.
- The wallet pill supports copy address, switch wallet and disconnect/logout.
- The sidebar profile menu supports account settings, copy wallet, support and logout.
- Support opens as a modal on desktop and a bottom sheet on mobile.
- Terms, privacy and fee disclosure open from the public footer as modals/sheets.
- Clipboard, selection and informational actions use the global toast system.

## Responsive and safe-area rules

- Primary targets: 390px, 768px and 1440px.
- Mobile respects `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` for Dynamic Island and home-indicator devices.
- Mobile scrollbars are hidden while preserving scrolling.
- Desktop scrollbars use the Gifto neutral color system.
- Action rows remain inline and may scroll horizontally rather than overlap.
- Minimum interactive target is 44px.

## API boundaries

Remaining sample-backed areas in `src/App.tsx` can be replaced with typed services for:

- Notifications
- Support message submission
- Legal acceptance

The dashboard wallet balances, portfolio values, transfer history, activity, and gift detail views now load from the connected wallet, Solana Devnet, and the API. The sender quote, escrow creation, expired-gift reclaim (`refund_sol` / `refund_token`), claim lookup, PIN verification, and treasury/off-ramp liquidity status paths are live when configured. Missing RPC, pricing, or database configuration is shown as an error instead of falling back to sample values. Public wallet-history responses omit recipient names, messages, claim tokens, and PIN data. Recipient feedback is available through a separate endpoint after a one-time wallet-signed challenge; the API stores only a hash of the nonce and session token, and the message data is returned only to an authorized sender session. Notifications, support submissions, and legal acceptance still use local state or sample data; they do not change escrow or payout status. Recipient thank-you messages, reactions, and ratings are persisted after a confirmed payout and shown in the sender's activity.

## Solana escrow implementation status

The sender flow requests a CoinGecko-backed quote, prepares a Solana escrow instruction, asks the connected wallet to sign and submit it, and verifies the confirmed escrow (supporting both legacy/v0 and v1 transactions) before showing the claim link. SOL uses a native escrow account; USDC uses the configured Devnet SPL token mint. Claim tokens are random and only their hashes are persisted. Optional PINs are salted and hashed server-side; the sender receives the plaintext PIN only in the creation response. The chain program does not store claim tokens or PINs. Expired unclaimed gifts can be reclaimed directly by the original sender wallet via `/api/transfers/:transferId/reclaim/prepare` and `/api/transfers/:transferId/reclaim/confirm`, closing the escrow PDA on-chain and marking the transfer `REFUNDED`.

This implementation is Devnet-only. The recipient claim flow atomically locks a claim, releases/settles the escrow to the configured treasury using the server-side Solana authority, normalizes SOL→USDC via Jupiter on mainnet (simulated 1:1 Devnet pass-through when testing on Devnet — see `server/jupiter.ts`), and starts the Ghana MoMo payout only after settlement. Payout routing is Fonbnk-first (`PAYOUT_PROVIDER=auto|fonbnk`, sandbox project `6b17f6be460eb0a3ec5be520` with `create-users` enabled; `SOLANA_USDC` deposit → GHS payout, with `deposit_awaiting`/`deposit_expired` tracked) and Paystack is the automatic fallback for recoverable Fonbnk errors (`FONBNK_FALLBACK_TO_PAYSTACK`) or when forced via `PAYOUT_PROVIDER=paystack`. Fonbnk requires a funded sender wallet (`FONBNK_SENDER_WALLET_ADDRESS`, public address only, falling back to the gift sender's wallet) holding at least the quoted USDC amount. Provider webhook signatures are verified and transfer/order status can also be checked by reference. Failed transfers remain retryable without reopening the Solana escrow. `sandbox_simulated` completion is a **Devnet/sandbox-only** marker (no provider order, no MoMo payment) used when live execution isn't completed locally, and must never be enabled on mainnet. Demo gifts retain their local simulated payout flow.

On the sender's first dashboard visit for each wallet in a browser, Gifto requires a sender-provided display name. It is stored in browser local storage and written to each new transfer so the recipient gift card can show the sender's chosen name. Existing transfers without this value continue to show an abbreviated wallet address.

Paystack transfers draw from the Paystack integration balance; releasing Solana funds to the treasury does not automatically convert or credit that balance. Note that Paystack Starter Business accounts cannot initiate third-party `/transfer` payouts (a Registered Business account with transfers enabled and a funded GHS balance is required). Gifto exposes `/api/liquidity/status` and a **Treasury & off-ramp liquidity** card in `/app/settings` to monitor on-chain Solana treasury reserves (`SOLANA_TREASURY_PUBKEY`), live Paystack GHS float, active escrow obligations, and any GHS rebalancing needed. The receiver quote uses the stored GHS transfer amount and the flat **2%** Gifto fee calculation, with the net amount rounded to whole GHS before any Fonbnk quote/order is created.

### Setup

1. Copy `.env.example` to a private `.env` and populate the values from the actual PostgreSQL, Solana Devnet, and CoinGecko accounts. Keep secrets out of source control. `COINGECKO_API_KEY_HEADER` must be either `x-cg-demo-api-key` or `x-cg-pro-api-key`; the configured base URL, key, and coin IDs must belong to the same CoinGecko product.
2. Set `SOLANA_NETWORK` to `devnet`. Configure the RPC URL, deployed program ID, authority public key, a 64-byte authority keypair secret in `SOLANA_ESCROW_AUTHORITY_SECRET`, `SOLANA_TREASURY_PUBKEY`, and the actual USDC/PYTH mint addresses. Keep the authority key in a server-side secret manager in deployed environments; never use a `VITE_` variable. `PIN_HASH_SECRET` must be a high-entropy secret of at least 32 characters when PIN-protected gifts are enabled.
3. Rebuild and deploy the Anchor program to Devnet using the same program ID, authority, and treasury configured for the API, then initialize its config PDA. Keep the program ID identical in `declare_id!`, `Anchor.toml`, and `SOLANA_ESCROW_PROGRAM_ID`; the authority and treasury public keys must also match the API configuration.
4. Configure `PAYSTACK_SECRET_KEY` on the API server. `PAYSTACK_BASE_URL` is optional and defaults to Paystack's API base. Configure Paystack's webhook URL as `/api/paystack/webhook`; local status polling works without a public webhook tunnel.
5. If using Fonbnk (the default `auto` primary when configured), set `FONBNK_BASE_URL` (sandbox: `https://sandbox-api.fonbnk.com`), `FONBNK_CLIENT_ID`, `FONBNK_CLIENT_SECRET`, and `FONBNK_WEBHOOK_SECRET`, and set `FONBNK_SENDER_WALLET_ADDRESS` to a public Solana address funded with at least the quoted `SOLANA_USDC` amount (Fonbnk rejects underfunded senders with `INSUFFICIENT_SENDER_WALLET_BALANCE` at order creation). Set `JUPITER_API_KEY` for mainnet SOL→USDC normalization; on Devnet the Jupiter pass-through is simulated locally. See the mainnet cutover checklist in README.md before enabling any of this with real value.
6. After confirming that `DATABASE_URL` points to the intended database, run `npm run db:generate` and `npm run db:deploy`. The baseline, escrow-first Paystack, and feedback/access migrations have not been applied.
7. Run `npm run dev:api` and `npm run dev`. The Vite proxy forwards `/api` requests to the API port.

Claim links use the current app origin; there is no separate claim URL configuration.

## Accessibility

- Modal dialogs close with Escape or the close control.
- Toasts use an `aria-live` region.
- Reduced-motion preferences disable non-essential transitions.
- Interactive controls require visible labels or accessible names.
