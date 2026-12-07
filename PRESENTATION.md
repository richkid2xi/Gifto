# Gifto — Hackathon Presentation & Demo Guide

## 1. The Problem
Sending money or gifts from crypto wallets to friends and family in Ghana is broken for non-crypto recipients:
- Recipients are forced to install a wallet, back up seed phrases, and figure out how to off-ramp tokens to Mobile Money (MoMo).
- Existing P2P off-ramps are slow, opaque on fees, and expose recipients to price volatility.

## 2. The Solution: Gifto
**Send SOL or USDC from any Solana wallet. Recipients claim Ghana cedis (GH¢) straight to MTN, Telecel, or AT Mobile Money — with zero wallet or crypto knowledge required.**

### How It Works
1. **Live Quote & Escrow Lock (Sender):**
   - Sender connects Phantom or Solflare, enters a GH¢ gift amount, and sees live CoinGecko GHS conversion rates.
   - Sender signs a single Solana Devnet transaction locking funds in an **Anchor Escrow PDA** (`Fxs1kvBWrbb12Kx4gYXoBf697JPDPRWY8HhB6xfZFMjA`).
   - Gifto generates a private claim link (with an optional 4-digit PIN).
2. **Walletless Claim & MoMo Payout (Receiver):**
   - Receiver opens the private link, optionally enters the 4-digit PIN, and enters their Ghanaian Mobile Money number + network.
   - Gifto atomically locks the claim, settles the Solana escrow to the configured treasury, and triggers a Paystack Ghana MoMo payout.
   - Receiver can leave a private thank-you note, reaction, and rating — readable only by the sender after signing a wallet authentication challenge.
3. **Trustless Safety & Liquidity Visibility:**
   - **On-chain Reclaim:** If a gift expires unclaimed, the original sender signs a `refund_sol` / `refund_token` transaction to reclaim funds directly from the escrow PDA.
   - **Treasury & Off-Ramp Monitor:** `/api/liquidity/status` tracks on-chain Solana Treasury reserves (`SOL` + `USDC` valued in GHS via CoinGecko) against the Paystack GHS float and active escrow obligations.

---

## 3. Technical Architecture
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, `@solana/kit` + `@solana/react`, `qrcode.react`
- **Smart Contract:** Anchor program on Solana Devnet (`lock_sol`, `lock_token`, `release_sol`, `release_token`, `refund_sol`, `refund_token`)
- **Backend & Persistence:** Express API (Vercel serverless-ready via `api/index.ts`), Prisma 6 + PostgreSQL (Supabase)
- **Live Data & Payouts:** CoinGecko API (real-time GHS & USD rates), Paystack Transfers API (Ghana MoMo + HMAC-SHA512 webhooks)

---

## 4. Security Highlights
- **Zero plaintext secrets on-chain or in DB:** Claim tokens are stored as one-way SHA-256 hashes; PINs use salted scrypt hashes with server-side secret peppering and brute-force lockout.
- **Escrow-first payout guarantee:** Paystack transfers are only initiated after the Solana escrow settlement confirms on-chain, with idempotent payout keys and webhook signature verification.
- **Wallet-bound private feedback:** Thank-you notes are never exposed in public wallet history; senders must sign a one-time wallet challenge to unlock them.

---

## 5. 2-Minute Live Demo Script
1. **Landing (`/`):** Show the live CoinGecko GH¢ calculator and the floating CoinGecko live converter.
2. **Send Flow (`/app/send` → `/app/send/review` → `/app/send/done/:id`):**
   - Connect Devnet wallet, pick `SOL` or `USDC`, enter `GH¢50`, enable PIN protection, and approve the escrow transaction in Phantom/Solflare.
   - Show the generated private claim link + QR code + one-time PIN.
3. **Claim Flow (`/claim/:slug`):**
   - Open the link in an incognito window (no wallet installed), verify the PIN, enter a Ghana MoMo number, and show the escrow release + payout status.
4. **Dashboard, Reclaim & Liquidity (`/app`, `/app/gifts/:id`, `/app/settings`):**
   - Show live Devnet balances, transfer timeline with Solana Explorer link, on-chain Reclaim for expired gifts, and the **Treasury & off-ramp liquidity** panel in Settings.

---

## 6. Roadmap After Hackathon
- Automated treasury-to-GHS rebalancing via licensed liquidity partners / market makers.
- Multi-currency African Mobile Money corridors (NGN, KES, XOF).
- Mainnet-beta security audit and hardware-backed settlement authority.
