# Vercel deployment guide

Gifto is a Vite frontend plus an Express API exported as a Vercel serverless
function. The app currently integrates with Solana **Devnet**; deploying it does
not make it a production/mainnet payments service.

## 1. Prepare the services

Before deploying, arrange:

- A PostgreSQL database that supports Prisma and serverless connections. Use the
  provider's pooled connection string for the running app if available.
- A deployed and initialized Gifto escrow program on Solana Devnet.
- A CoinGecko API key for live prices.
- A Paystack account with transfers enabled if you want to test MoMo payouts.
- A Fonbnk sandbox account/project (with `create-users` enabled) if you want
  to test the primary Fonbnk MoMo off-ramp, plus a funded
  `FONBNK_SENDER_WALLET_ADDRESS` (public Solana address holding at least the
  quoted `SOLANA_USDC` amount).
- A Jupiter API key only for mainnet SOL→USDC normalization (Devnet uses a
  simulated pass-through).
- A newly generated random `PIN_HASH_SECRET` with at least 32 characters.

The database contains transfer, payout, recipient, and feedback records. Create
a dedicated database for this deployment, keep its credentials private, and
confirm the database target before applying migrations.

## 2. Push the project to GitHub

The repository should include the application source, `api/`, `server/`,
`prisma/`, the Anchor program source, lockfiles, and the project documentation.
Do not upload `.env`, private keys, `anchor/target/`, `node_modules/`, `dist/`,
temporary files, or Figma Make's generated tooling. `.env.example` is safe to
share because its values are blank.

> **Generated file — do not edit `api/index.js` by hand.** Vercel serves
> `/api/*` from `api/index.js`, which is an esbuild bundle of
> `server/index.ts` (entry: a re-export of the Express app). It does **not**
> update when `server/` changes. After any `server/` change, regenerate it
> and commit the result, otherwise the deployment silently runs stale code
> (this previously shipped a Paystack-only, pre-Fonbnk bundle):
>
> ```sh
> # api/index.ts (bundle entry, not deployed itself):
> #   import app from "../server/index";
> #   export default app;
> npx esbuild api/index.ts --bundle --outfile=api/index.js --platform=node --format=esm --external:@prisma/client --external:@solana/kit --external:@solana/kit-plugin-rpc --external:@solana/kit-plugin-wallet --external:@solana/react --external:dotenv --external:express --external:qrcode.react --external:react --external:react-dom --external:react-router --external:zod --external:node:crypto --external:node:fs --external:node:path
> ```

## 3. Create the Vercel project

1. In Vercel, import `richkid2xi/Gifto`.
2. Keep the project root at the repository root.
3. Use the Vite preset, Node.js 22, `npm ci` for installation, `npm run build`
   for the build command, and `dist` as the output directory.
4. Keep the repository's `vercel.json`; it routes `/api/*` to `api/index.ts` and
   sends other paths to the SPA shell.

The API is not a permanently running Express server in Vercel. `api/index.ts`
exports the Express app as a serverless function. Do not configure a separate
always-on `npm run start:api` process on Vercel.

## 4. Apply database migrations

From a trusted local machine, set `DATABASE_URL` temporarily to the intended
database connection string, then run:

```sh
npm ci
npm run db:generate
npm run db:deploy
```

`db:deploy` applies the checked-in Prisma migrations. Verify the database name
and host before running it; never run it against an unknown database. Vercel's
install step also runs Prisma generation through the package `postinstall`
script.

## 5. Configure Vercel environment variables

Add these in **Vercel → Project → Settings → Environment Variables** for
Production and Preview as appropriate. Secret values must remain server-side;
never prefix them with `VITE_`.

| Variable                         | Purpose                                                             |
| -------------------------------- | ------------------------------------------------------------------- |
| `DATABASE_URL`                   | PostgreSQL runtime connection string                                |
| `SOLANA_RPC_URL`                 | Devnet RPC endpoint                                                 |
| `SOLANA_NETWORK`                 | Set to `devnet`                                                     |
| `SOLANA_ESCROW_PROGRAM_ID`       | Deployed Devnet program address                                     |
| `SOLANA_ESCROW_AUTHORITY_PUBKEY` | Escrow authority public address                                     |
| `SOLANA_ESCROW_AUTHORITY_SECRET` | Escrow authority keypair secret; server only                        |
| `SOLANA_TREASURY_PUBKEY`         | Devnet treasury address                                             |
| `COINGECKO_API_KEY`              | Live price API key                                                  |
| `COINGECKO_API_KEY_HEADER`       | Header matching the CoinGecko key type, usually `x-cg-pro-api-key`  |
| `PIN_HASH_SECRET`                | Random server-only PIN hashing secret, minimum 32 characters        |
| `PAYSTACK_SECRET_KEY`            | Paystack test or live secret key; server only                       |
| `PAYSTACK_BASE_URL`              | Optional; normally leave unset to use `https://api.paystack.co`     |
| `PAYOUT_PROVIDER`                | `auto` (default) \| `fonbnk` \| `paystack` MoMo routing             |
| `FONBNK_BASE_URL`                | Fonbnk host; sandbox is `https://sandbox-api.fonbnk.com`            |
| `FONBNK_CLIENT_ID`               | Fonbnk sandbox/live client ID; server only                          |
| `FONBNK_CLIENT_SECRET`           | Fonbnk signing secret; server only                                  |
| `FONBNK_WEBHOOK_SECRET`          | Fonbnk webhook signature secret; server only                        |
| `FONBNK_SENDER_WALLET_ADDRESS`   | Public Solana sender address funded with ≥ quoted `SOLANA_USDC`     |
| `FONBNK_FALLBACK_TO_PAYSTACK`    | `true` (default) enables Paystack fallback on recoverable errors    |
| `JUPITER_API_KEY`                | Jupiter Swap API v2 key for mainnet SOL→USDC (not needed on Devnet) |
| `JUPITER_BASE_URL`               | Optional; default `https://api.jup.ag/swap/v2`                      |

`SOLANA_USDC_MINT`, `SOLANA_PYTH_MINT`, and CoinGecko overrides are optional
when the documented defaults are correct. Leave unsupported token mints unset.
Do not configure `API_PORT` or `PORT` on Vercel.

Use **test** Paystack credentials for initial verification. A valid API key alone
does not guarantee transfers: Paystack's transfer capability must be enabled,
the account must be eligible (Paystack documents transfers as a registered
business feature), and the relevant test/live balance must cover the amount and
fees. A Devnet escrow settlement does not fund Paystack's balance. See
[Paystack's transfer requirements](https://paystack.com/docs/v2/gh/disbursements/transfers/how-transfers-work)
and [single transfer guide](https://paystack.com/docs/v2/gh/disbursements/transfers/single-transfers).

## 6. Verify Solana and Paystack configuration

1. Confirm the Devnet program address matches `declare_id!` in the Anchor
   program, `anchor/Anchor.toml`, and `SOLANA_ESCROW_PROGRAM_ID`.
2. Confirm the authority and treasury addresses match the initialized program
   configuration. Keep the authority keypair out of source control and Vercel
   client-side variables.
3. Set Paystack's webhook URL to
   `https://<your-vercel-domain>/api/paystack/webhook`. Keep status polling
   enabled; a webhook is needed for prompt asynchronous updates.
4. If Fonbnk is enabled, set its webhook URL to
   `https://<your-vercel-domain>/api/fonbnk/webhook`, fund
   `FONBNK_SENDER_WALLET_ADDRESS` with at least the quoted `SOLANA_USDC`
   amount (Fonbnk rejects underfunded senders at order creation), and verify
   a sandbox order surfaces as `deposit_awaiting` on the Fonbnk dashboard.
   Never set `PAYOUT_SIMULATE_ON_SANDBOX_FALLBACK` outside Devnet/sandbox:
   `sandbox_simulated` completion creates no provider order and sends no
   MoMo payment.
5. Make sure a test transfer balance is available before trying MoMo payouts.
   The app makes Paystack transfers from its balance; it does not convert the
   Solana treasury assets to GHS.

If the Devnet program is not already deployed, build/deploy and initialize it
using the project's Anchor setup instructions in [README.md](./README.md). Do
not use the exposed or old local authority secret; generate a replacement and
reconcile it with the on-chain authority before enabling claims.

## 7. Deploy and smoke-test

1. Deploy from Vercel and wait for the build and function deployment to finish.
2. Open the public site, confirm client-side routes load, and check the browser
   console and Vercel function logs for errors.
3. Visit `/api/rates` to verify the API function and CoinGecko configuration.
4. Connect a funded Devnet wallet and verify balances. Create a small test gift,
   then verify the claim link, PIN flow (if enabled), escrow settlement, and
   Paystack transfer status end-to-end.
5. Test a known-invalid/missing configuration in a Preview deployment if needed;
   the API should report configuration errors rather than simulate a live payout.
6. Confirm Vercel Preview deployments use a safe test database and Paystack test
   credentials; do not point previews at production services.

After changing Vercel environment variables, trigger a new deployment so the
serverless function receives the updated values.

## 8. Production-readiness boundary

This repository is configured for Solana Devnet. Do not switch only
`SOLANA_NETWORK` to mainnet. Mainnet requires a separately built, reviewed, and
deployed program; matching authority and treasury configuration; audited
settlement logic; production Paystack approval and liquidity; and a reviewed
database, legal, compliance, monitoring, and incident-response plan. Successful
Vercel deployment or Paystack test transfers do not establish production
readiness.

For the off-ramp specifically, also complete the mainnet cutover checklist in
[README.md](./README.md#mainnet-cutover-checklist): live Fonbnk credentials and
webhook with a funded `FONBNK_SENDER_WALLET_ADDRESS` and real USDC deposit
submission/confirmation, mainnet Jupiter SOL→USDC configuration, Paystack
Registered Business transfer readiness, and confirmation that
`sandbox_simulated` fallback can never fire on mainnet.
