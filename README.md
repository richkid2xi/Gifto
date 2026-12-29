# Staavlo

Staavlo is a Solana money-sending app. It lets anyone send crypto as SOL or USDC
on Solana via a private link; the recipient receives Ghana cedis (GH¢) through
Mobile Money, with no crypto wallet needed. Business payroll is coming soon.
Formerly Gifto.

> Real code names are unchanged: the Anchor program is still `gifto-escrow`,
> folders such as `src/`, `server/`, `anchor/` keep their names, environment
> variables (e.g. `SOLANA_ESCROW_PROGRAM_ID`, `COINGECKO_API_KEY`) keep their
> names, and browser storage keys are unchanged.

## What it does

- **People**: A sender connects a Solana wallet, funds an on-chain escrow in SOL
  or USDC, and shares a private claim link. The recipient opens the link and
  receives GH¢ via Mobile Money (MTN MoMo, Telecel Cash, AT Money). No wallet is
  needed by the recipient. Unclaimed transfers can be reclaimed by the sender
  after expiry.
- **Businesses**: Business payroll is coming soon. A waitlist is available on
  the business page.
- **Supported assets**: SOL and USDC on Solana. (The headline says "crypto"; only
  these two assets are supported.)
- **Countries**: Ghana first, available on Devnet. Kenya coming soon.
- **Payouts**: Mobile money first. Bank payouts coming soon.
- **Future chains**: Ethereum and Bitcoin are planned later; work has not
  started.

## Pages and sections

Public pages:

- `/` Home
- `/people` For people
- `/business` For businesses
- `/connect` Wallet connect
- `/claim/:giftId/*` Recipient claim flow
- `/terms`, `/privacy`, `/fees` Legal pages
- `/changelog` Changelog
- `/blog`, `/blog/:slug` Blog

App (wallet required):

- `/app` Dashboard
- `/app/activity` Activity and feedback
- `/app/send`, `/app/send/rules`, `/app/send/review`, `/app/send/done/:id` Send
  flow
- `/app/gifts`, `/app/gifts/:id` Sent transfers
- `/app/settings` Settings

Dev-only routes:

- `/ui-preview` is registered only when `import.meta.env.DEV` is true.
- `/design-system` and `/handoff` are not gated by the dev flag. They ship to
  production.

## Screenshots (Gifto-era, verify before reuse)

The screenshots below are from the Gifto version of the app and may not reflect
the current Staavlo design. They are kept as a reference; replace them with
current screenshots when available.

| Desktop — Send & Live Quotes | Desktop — Workspace Overview |
| :---: | :---: |
| ![Gifto Desktop View on MacBook Air](docs/screenshots/Macbook-Air.png) | ![Gifto Desktop View on Dell](docs/screenshots/Dell.png) |

| Mobile — Claim Flow | Mobile — MoMo Cash-Out |
| :---: | :---: |
| ![Gifto Mobile Claim Flow on iPhone 14 Pro Max](docs/screenshots/iPhone-14-PRO-MAX.png) | ![Gifto Mobile View on Galaxy S24 Ultra](docs/screenshots/Galaxy-S24-ULTRA.png) |

## How sending and receiving works

1. The sender connects a Solana wallet and creates a transfer in SOL or USDC.
2. Funds are locked in the `gifto-escrow` Anchor program on Solana Devnet.
3. The sender shares a private claim link (and an optional 4-digit PIN).
4. The recipient opens the link, enters the PIN if set, and enters a Ghana
   Mobile Money number.
5. The app converts and pays out GH¢ via the configured provider (Fonbnk or
   Paystack, selected by `PAYOUT_PROVIDER`).
6. If a payout fails, only the recipient can retry or change the mobile money
   number. Senders cannot retry a payout.
7. If a transfer expires unclaimed, the sender can reclaim the locked funds
   on-chain.

## Status

| Area | Status |
| --- | --- |
| Ghana (send + claim) | Live in test |
| Mobile money payout (MTN/Telecel/AT) | Live in test |
| Kenya | Coming soon |
| Bank payout | Coming soon |
| Business payroll | Coming soon |
| Waitlist (business) | Live in test |
| Changelog | Live in test |
| Blog | Live in test |

The app runs on Solana Devnet with test payouts. It is not a production or
mainnet payments service.

### Waitlist and changelog subscribe

The business waitlist and changelog subscribe forms call `POST /api/subscribe`.
This endpoint does not exist in `server/` or `api/`. The forms are frontend only;
submitted emails are not saved.

### Blog

Blog articles are Markdown files in `content/blog/`. At build time,
`scripts/build-blog-index.ts` reads them and generates `src/generated/blogIndex.ts`.
The build then runs `scripts/prerender-blog.ts`, which writes an HTML shell for
`/blog` and each `/blog/:slug` with title and description meta tags for SEO. The
full article body is rendered in the browser from the generated index.

### Remaining "gift" wording in the app

The landing and public pages now say "money" and "transfer", but parts of `/app`
and the claim screens still say "gift". Examples: "Send a gift", "Gift amount",
"Gift value", "Gift link", "Gift PIN", "Gifts" (nav and table), "Gift
transfer", "TOTAL GIFT VALUE", "Gift activity", "Gift defaults", "Create a
gift", "Gift link copied", "Gift paid, ...", "Gift service unavailable",
"Private gift", "Gift reference", "Open gift", "Your gift", "A GIFT FOR YOU",
"GIFT COLLECTED", "Collected with Gifto", "About the Gifto fee", "Fees ... of
the gift". These are code/UI strings to review with the team.

## Design system

- **Fonts:** Manrope Variable for headings and large amounts; DM Sans for body,
  forms, buttons, navigation and tables; Kanit 600 italic only for the "cedis"
  highlight; Plus Jakarta Sans for the "How fees work" popup headings.
- **Colours:** `#D3F770`, `#FFFFFF`, `#F77570`, `#20463B`, `#090909`, with
  light and dark mode (`.dark` class, no system-preference detection).
- **Tokens:** `src/styles/tokens.css` (`--gf-*` prefix).
- **Pages:** Home (`/`), For people (`/people`), For businesses (`/business`),
  Connect (`/connect`), changelog (`/changelog`), blog (`/blog`,
  `/blog/:slug`).
- **Animations:** hero headline letter stretch-in, hero image enter and float,
  scroll reveal, and mobile improvements (44px tap areas, slimmer navbar).

## Tech stack

- React 19 + Vite 8 (not Next.js)
- TypeScript 5.7, Tailwind CSS 4
- React Router 7
- Express 5 API (Node 22), Prisma 6, PostgreSQL
- @solana/kit 8.6, Anchor escrow program
- pnpm (package manager)

## Project structure

```
src/           React app (landing, app, claim, legal, components, lib, styles)
server/        Express API
api/           Vercel serverless entry (bundled from server/)
anchor/        Anchor escrow program
content/blog/  Blog Markdown source
scripts/       Build helpers (blog index, prerender)
prisma/        Database schema and migrations
public/        Static assets
docs/          Design, rebrand and history notes
.github/       CI workflow
```

## Setup with pnpm

1. Install dependencies:
   ```sh
   pnpm install
   ```
2. Create `.env` from `.env.example` and fill values.
3. Generate Prisma client and apply migrations (confirm `DATABASE_URL` first):
   ```sh
   pnpm run db:generate
   pnpm run db:deploy
   ```
4. Start the API and frontend in separate terminals:
   ```sh
   pnpm run dev:api
   pnpm run dev
   ```
   Frontend defaults to port 8443; API defaults to port 3001. Vite proxies
   `/api` to the API.
5. Build the frontend:
   ```sh
   pnpm run build
   ```

## Environment variables

Full list with defaults and descriptions: `.env.example`. Detailed notes:
`docs/HISTORY.md`.

Core groups:

- Database: `DATABASE_URL`
- Solana (Devnet): `SOLANA_RPC_URL`, `SOLANA_NETWORK`,
  `SOLANA_ESCROW_PROGRAM_ID`, `SOLANA_ESCROW_AUTHORITY_PUBKEY`,
  `SOLANA_ESCROW_AUTHORITY_SECRET`, `SOLANA_TREASURY_PUBKEY`
- Quotes: `COINGECKO_API_BASE_URL`, `COINGECKO_API_KEY`,
  `COINGECKO_API_KEY_HEADER`
- Payouts: `PAYOUT_PROVIDER`, `PAYSTACK_SECRET_KEY`, `PAYSTACK_BASE_URL`,
  `FONBNK_*`, `JUPITER_API_KEY`, `JUPITER_BASE_URL`
- Security and server: `PIN_HASH_SECRET`, `API_PORT`, `PORT`

Never put `SOLANA_ESCROW_AUTHORITY_SECRET` in a `VITE_` variable.

## Scripts

- `pnpm run dev` Frontend dev server (port 8443).
- `pnpm run dev:api` API dev server (port 3001).
- `pnpm run start:api` Run API without watch.
- `pnpm run check:api` Typecheck server.
- `pnpm exec tsc --noEmit` Typecheck frontend.
- `pnpm run test:*` Test suites (claim, api-cache, feedback, paystack, profile,
  solana-config, security, wallet-feedback, jupiter, fonbnk, routing).
- `pnpm run db:generate`, `pnpm run db:deploy`
- `pnpm run initialize:escrow`
- `pnpm run build` Build frontend (includes blog index and prerender).
- `pnpm run preview` Preview built app.

## Deployment notes

- Deploys to Vercel as a Vite frontend plus an Express API exported as a
  serverless function.
- `api/index.js` is a generated bundle of `server/index.ts`. Regenerate it after
  any server change (see `DEPLOYMENT.md`).
- Runs on Solana Devnet with test payouts; not a production or mainnet service.
- CI: `.github/workflows/ci.yml` runs on pull requests and pushes to `main` and
  `rebrand`: installs, `check:api`, frontend typecheck, test suites, and build.
- Anchor program must be built and deployed separately; see `DEPLOYMENT.md`.

## Documentation links

- `DEPLOYMENT.md` Vercel deployment guide.
- `docs/Rebrand_Staavlo.md` Rebrand and landing brief.
- `docs/REDESIGN.md` UI redesign notes.
- `docs/staavlo_rebrand_landing_page_fixes.md` Landing fixes.
- `docs/HISTORY.md` Hackathon build notes and technical payout details.
- `HANDOFF.md` Product route and state handoff.
- `.env.example` Environment variable template.
- Live app: https://sendgifto.vercel.app/ (may be outdated after the rebrand)
- YouTube explainer: https://www.youtube.com/watch?v=3S47uoM9YhU&feature=youtu.be
- X post: https://x.com/elitechcreative/status/2130231716195516768