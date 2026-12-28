# Gifto UI redesign

## Staavlo rebrand

The landing brief in `docs/Rebrand_Staavlo.md` is the current source for product name and wording. Its content rules override older rules in this document where they conflict.

Standing rule: never commit, push, merge or stash unless I explicitly ask in that message.

## Scope

This is a UI redesign only. Do not change wallet, escrow, payment, auth, API or database logic. Keep routes and API shapes unchanged. Do not edit, create or delete files outside the UI scope without approval.

Out of scope: wallet, escrow, payment, API, database, claim state logic.

## Order

1. Audit (done)
2. Foundation
3. Landing page
4. Dashboard
5. Final check

## Design

- Font: Manrope. Kanit italic for the "cedis" highlight.
- Colours: #D3F770, #FFFFFF, #F77570, #20463B, #090909.
- Light and dark mode.

## Tokens (src/styles/tokens.css)

Base colours (gf- prefix):
- --gf-lime: #D3F770
- --gf-white: #FFFFFF
- --gf-coral: #F77570
- --gf-deep-green: #20463B
- --gf-ink: #090909

Semantic tokens (light and .dark): --gf-bg, --gf-surface, --gf-text, --gf-text-muted, --gf-line, --gf-success, --gf-warning, --gf-danger.

Fonts:
- --gf-font-body: DM Sans (body, forms, buttons, navigation, tables)
- --gf-font-heading: Manrope Variable (headings and large amounts)
- --gf-font-accent: Kanit 600 italic (only the "cedis" highlight)
- Landing "How fees work" popup uses Plus Jakarta Sans for headings and Manrope for body text; this font change applies to that popup only.

Font loading: DM Sans via Google Fonts (existing import in src/index.css). Manrope via @fontsource-variable/manrope. Kanit 600 italic only via @fontsource/kanit.

## Findings from Steps 1 to 3 and baseline results

### Step 1 (stack and flow audit)

- Stack: React 19, Vite 8, Tailwind CSS v4, React Router 7, @solana/kit 8.6, Prisma 6, Express 5, TypeScript 5.7, Node 22, pnpm.
- Frontend and backend connect through the Vite proxy `/api` to `127.0.0.1:API_PORT` (default 3001). Solana RPC goes through `/api/solana-rpc`.
- `src/App.tsx` is one large file (~4,080 lines) mixing UI and logic. A visual redesign must keep the state and routing logic intact.
- `src/claim/ClaimExperience.tsx` is the recipient flow (intro, PIN, receive, confirm, processing, done). It has its own state machine and sessionStorage keys.
- Styling uses CSS variables in `src/index.css` and a manual `.dark` class. No system-preference detection.
- Shared components are limited (`Icons`, `InstallAppButton`, `PushNotifications`). `Button`/`Modal` in `src/App.tsx` duplicate `ActionButton`/`Sheet` in the claim flow.
- The gift flow spans sender (wallet-signed escrow) and recipient (no-wallet MoMo payout) with many statuses.
- Files that are UI only (safe to redesign): `src/App.tsx` visuals, `src/claim/ClaimExperience.tsx` visuals, `src/index.css`, `src/claim/claim.css`, `src/components/*`, `src/app/routes.tsx`, `src/lib/pwa.ts`.
- Files that hold logic (do not touch without asking): `src/lib/giftoApi.ts`, `src/lib/claim/*`, `src/lib/solana/client.ts`, `src/lib/tokenRegistry.ts`, `server/*`, `api/index.js`, `prisma/*`, `anchor/*`, `src/lib/mock*.ts`, `src/lib/senderProfile.ts`.
- Docs/config mismatches: `API_PORT` (3001 vs 4000 in `.env.example`), `SOLANA_USDC_MINT` vs hardcoded `SOLANA_DEVNET_USDC_MINT`, CoinGecko host/header defaults, required `SOLANA_PYTH_MINT` while PYTH is disabled in the UI, README says npm but the project uses pnpm.
- `HANDOFF.md` route map omits `/app/activity`.
- `src/lib/claim/constants.ts` marks `FEE_RATE` as `// TEMP: to be reworked`.

### Step 2 (baseline check)

- Branch: `redesign`. `package-lock.json` was deleted (not untracked). Removed `node_modules` and ran `pnpm install --frozen-lockfile`. Install succeeded (247 packages, Prisma client generated).
- Tests: all 11 safe test scripts passed. Total 52 tests, 0 failures. (Mocked fetch/env; no real DB/chain/payment.)
- Type checks: `pnpm run check:api` passed; frontend `tsc --noEmit` passed.
- Build: `pnpm run build` passed. Main chunk 564.65 kB (warning: >500 kB). Built in 1.89s.
- Existing warnings: routing test prints missing-env-var startup warning (expected without `.env`); build chunk-size warning; Tailwind resolves to 4.2.2 while declared `^4.0.0`.
- Installed versions: react 19.3.1, vite 8.1.7, react-router 7.13.1, tailwindcss 4.2.2.

### Step 3 (UI and flow audit)

- `src/App.tsx` is ~4,080 lines with many page components inline: Landing (771–1295), ConnectPage (1296–1405), Dashboard (1892–2246), ActivityPage (2247–2383), SendWhat (2424–2548), SendRules (2549–2682), SendReview (2683–3017), LinkReady (3018–3133), GiftsPage (3134–3267), GiftDetail (3281–3556), SettingsPage (3557–3767), DesignSystemPage (3768–3846), HandoffPage (3847–3910), NotFound (3911–3920).
- Landing copy claims: "Send money to anyone in Ghana." / "They get cedis, not crypto." Service fee 2% shown before approval. "Most successful gifts arrive in about four minutes." "No wallet or new account needed for the receiver." CoinGecko-powered market intelligence.
- CSS: `src/index.css` (~5,100 lines) has many hardcoded hex colours and only `.dark` overrides at top. `src/claim/claim.css` has its own token set (`--claim-*`) and no `.dark` rules, so the claim flow has no dark mode. Two parallel design systems.
- Accessibility: focus-visible only in a few places; modal has `role="dialog"` and `aria-modal`. Viewport meta present. Reduced motion handled in a few components only. Contrast and touch targets not verified.
- Failed payout actions (claim side): Retry (max 3), Change MoMo number, Contact support (mailto). Timed-out state: Check again, Change MoMo number. Sender side (GiftDetail): no retry/refund action; only reclaim for expired locked gifts.

## Landing section order

The redesigned landing page must use this section order:

1. Hero
2. Calculator with live rates
3. "Gifting money, made personal"
4. Occasions
5. Why Gifto
6. Three steps
7. "Every gift in one place"
8. "Your gift, looked after"
9. Testimonials (hidden until real quotes exist)
10. FAQ
11. Final CTA
12. Footer

Rules:
- No invented testimonials, stats or partners.
- Keep current copy and behaviour unless approved.

Wording rules:
- Say "mobile money" for the recipient payout. Do not name a payout provider (Paystack or Fonbnk).
- Only recipients retry failed payouts. Never describe a sender retry.
- When mentioning escrow, also mention expiry and reclaim.
- Say "a Solana wallet", not a specific wallet brand.

## Landing move (move only, no visual change)

- Move `Landing` and its landing-only helpers (`PhoneMockup`, `MarketSparkline`, `FloatingConverter` if landing-only) into `src/landing/` (e.g. `src/landing/Landing.tsx` and `src/landing/landing.css`).
- Before moving, check each helper and CSS rule is not used elsewhere.
- This is a move only. No visual change. Commit separately.
- Update imports in `src/app/routes.tsx` / `AppContent` to use the new component. Keep props (`go`, `dark`, `setDark`) and behaviour identical.
- Verify with `tsc --noEmit` and `pnpm run build` after the move.

## Shared light and dark colour tokens

- Define shared light and dark colour tokens (CSS variables) so both themes use the same names.
- Apply tokens without restyling dashboard or claim pages by accident. Scope token changes to shared/global variables first; do not change component-level styles in dashboard or claim pages unless approved.
- Add dark mode to `src/claim/claim.css` using the shared tokens, but only after the token foundation is approved.

## Accessibility

- Visible focus on all interactive elements.
- Escape closes modals.
- Contrast checked for text and UI.
- 44px minimum touch targets.
- Respect reduced motion (`prefers-reduced-motion`).

## Out of scope

Wallet, escrow, payment, API, database, claim state logic. Do not touch these without approval.

## Progress checklist

Update this checklist after each approved step.

- [x] Audit (Phase 1, Step 1)
- [x] Baseline check (Phase 1, Step 2)
- [x] UI and flow audit (Phase 1, Step 3)
- [x] Plan written (Phase 1, Step 4)
- [ ] Foundation
- [ ] Landing page
- [ ] Dashboard
- [ ] Final check

## Phase checklists

### Foundation

- [ ] Shared light/dark tokens defined.
- [ ] Claim CSS gains dark mode (optional, after approval).
- [ ] `tsc --noEmit` passes.
- [ ] `pnpm run check:api` passes.
- [ ] Safe tests pass.
- [ ] `pnpm run build` passes.

### Landing page

- [ ] Landing moved to `src/landing/` with `landing.css` (move only, no visual change).
- [ ] Helpers and CSS rules verified unused elsewhere.
- [ ] Section order matches the list above.
- [ ] No invented testimonials, stats or partners.
- [ ] Copy kept unless approved.
- [ ] `tsc --noEmit` passes.
- [ ] Safe tests pass.
- [ ] `pnpm run build` passes.

### Dashboard

- [ ] Dashboard restyled using shared tokens only.
- [ ] No change to data logic.
- [ ] `tsc --noEmit` passes.
- [ ] Safe tests pass.
- [ ] `pnpm run build` passes.

### Final check

- [ ] All phases complete.
- [ ] `tsc --noEmit` passes.
- [ ] `pnpm run check:api` passes.
- [ ] Safe tests pass.
- [ ] `pnpm run build` passes.
- [ ] No source changes outside approved scope.
## Open issues (visual, to fix later)

- **Resolve before launch:** The landing estimate subtracts 2% service fee and 2% estimated delivery (4% total) and rounds to a whole number, while the server claim quote subtracts only the 2% service fee (`deliveryCost = 0`) and rounds to 2 decimals. The landing estimate therefore understates what the receiver gets by about 2% of the gift amount. Do not change the calculation without approval; align the estimate with the server quote before launch.
- Hero image `public/gift-hand.png` is a stock-style photo; may need a branded illustration.
- Glass cards on hero are illustrative only; refine copy and placement.
- Header pill nav hides on mobile; verify tap targets at 360px.
- Calculator result uses rounded integer internally; display shows two decimals.
- CoinGecko market section still duplicated until removal is approved.
- Dark mode contrast on glass cards not yet verified visually.
