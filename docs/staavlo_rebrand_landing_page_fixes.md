# Staavlo — Landing Page, Copy & New Pages Specification

This document outlines the required UI/UX updates, copy revisions, and new pages for the **Staavlo** rebrand.

---

## 1. Main Landing Page (`/`) — Hero & General

### Visuals & Layout
- [ ] **Interactive Hero Background:** The current hero background feels too plain. Add a subtle grid or clean mesh background with light interactivity (e.g., cursor-reactive glow or gentle parallax/node movement) that fits the existing dark-green aesthetic.
- [ ] **Remove Hero Tag Above Heading:** Remove the `"Stablecoins to local money"` tag above the main hero heading. Leave that space completely empty—do not replace it with another tag.
- [ ] **Remove "Install App" CTA:** Remove the *Install app* button/link from the hero section.
- [ ] **Remove Payouts Badge Under Image:** Remove the `"Mobile money payouts Ghana / Kenya Coming soon"` badge currently sitting beneath the user image.

### Copy & Positioning
- [ ] **Change "Stablecoins" → "Crypto":** Update the hero headline and supporting copy to say **"Send crypto"** instead of **"Send stablecoins"**.
  > **Context for dev/copy:** Users shouldn't feel limited to sending only stablecoins. We handle the crypto-to-stablecoin conversion silently in the backend. Keep that logic invisible in user-facing copy.

### Partners & Floating Widget
- [ ] **Update "Our Partners" Marquee:**
  - **Remove:** `Paystack`, `Supabase`
  - **Keep:** Wallet providers only (e.g., Phantom, Solflare, Backpack, etc.)
  - **Add:** `Solana`, `CoinGecko`
- [ ] **Redesign CoinGecko Floating Modal:** Restyle the floating live-rates widget/modal so it looks clean, sleek, and seamlessly integrated with the current Staavlo design system (colors, border radius, typography, glass/dark theme).

---

## 2. Businesses Page

### Copy & Positioning
- [ ] **Broaden "Who Payroll Is For":** Replace the subheading/copy `"Built for teams in Ghana starting with mobile money"`.
  - **New direction:** Position payroll for **the diaspora who want to pay workers or employees across Africa easily**—not limited to Ghana.

### Features & UI Fixes
- [ ] **Payroll Dashboard (Coming Soon) Section:**
  - Replace the static dashboard preview mockup.
  - Instead, showcase **individual upcoming features** with clear descriptions highlighting ease of use.
  - Make this section **interactive** (e.g., clickable tabs, expandable cards, or a sleek feature switcher).
- [ ] **Join Waitlist Modal (Footer Link):**
  - Currently, the *Join waitlist* link in the footer has no functional flow.
  - Add a clean modal with an **email input field** and submit button.
  - Upon subscribing, show a clear **confirmation message / alert** letting the user know we received their email and will keep in touch with updates.
- [ ] **Fee Disclosure Modal Contrast Fix:**
  - Fix the visibility/contrast of the **percentage `div`** inside the Fee Disclosure modal (it is currently barely visible). Ensure text, background, and border colors have strong contrast in both light and dark modes.

---

## 3. People Landing Page

- [ ] **Remove Hero Tag:** Remove the `"Solana to mobile money"` tag from the hero section. Do not replace it with anything.
- [ ] **Update Step 2 Copy:** Do not restrict Step 2 to `SOL` and `USDC`. Update it to say **"Choose your token and enter amount"** (or equivalent general phrasing).

---

## 4. New Pages to Build

### A. Changelog Page (`/changelog`)
A clean, chronological feed where users can track weekly (or ad-hoc) product updates and releases.
- **Core features:**
  - Clean timeline/list layout showing release date, version/tag, title, and concise release notes.
  - **Email Subscription Box:** Allow users to subscribe with their email to receive automatic notifications whenever a new changelog entry is published.
- *Note: Design reference images will be shared separately.*

### B. Blog Section (`/blog` & `/blog/[slug]`)
A custom, statically managed (or local CMS/MDX) blog built to drive organic SEO—**do not fetch external blogs from third-party feeds.**
- **Content focus:**
  - Comparison articles (*e.g., Staavlo vs. traditional remittance / similar service providers*—explaining why to choose Staavlo).
  - Educational crypto articles and guides.
- **Core features:**
  - Blog index page with clean cards, tags/categories, read time, and publish date.
  - Individual article pages formatted for readability and SEO (proper meta tags, Open Graph tags, semantic headings).
- *Note: Design reference images will be shared separately.*