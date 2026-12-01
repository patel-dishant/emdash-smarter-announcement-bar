# Freemius Integration & Licensing Guide

This document explains how **Freemius** monetization, dynamic plan fetching, license activation, and Pro feature gating are integrated into the **Smarter Announcement Bar** EmDash plugin.

---

## 1. Architecture Overview

The plugin spans three runtime layers inside EmDash CMS:

1. **Shared Licensing Module (`src/licensing.ts`)**: Defines `FREEMIUS_CONFIG`, `LicenseState`, fallback `PRICING_PLANS`, `PRO_FEATURES_LIST`, `activateFreemiusLicense()`, and `isFeatureAllowed()`.
2. **Native Host Runtime (`src/native.ts`)**: Runs in Node.js, signs Freemius API requests with HMAC-SHA256 (`getSignedFreemiusUrl`), exposes REST routes (`license`, `pricing`), persists license state to `published-license.json`, and enforces Pro gating on the public `page:fragments` hook.
3. **React Admin UI (`src/admin/`) & Sandboxed Runtime (`src/plugin.ts`)**:
   - `src/admin/PricingPage.tsx` renders the `/pricing` page, fetches live plans from Freemius, opens Freemius Checkout, and activates/deactivates license keys.
   - `src/admin/CustomizeBarPage.tsx` and `src/admin/DashboardPage.tsx` display `PRO` badges and block locked features when `isPro` is `false`.
   - `src/plugin.ts` provides the sandboxed Block Kit fallback for `/pricing` using `buildPricingBlocks()` and stores state in `ctx.kv` under `"state:license"`.

---

## 2. File Reference

| File | Purpose |
| :--- | :--- |
| [emdash-plugin.jsonc](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/emdash-plugin.jsonc) | Declares `"network:request"` capability, `"allowedHosts"` (`api.freemius.com`, `fast-api.freemius.com`, `checkout.freemius.com`), and the `/pricing` ("Plans") admin page. |
| [src/licensing.ts](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/licensing.ts) | Freemius credentials (`FREEMIUS_CONFIG`), `LicenseState` interface, fallback plans (`PRICING_PLANS`), `activateFreemiusLicense()`, and `isFeatureAllowed()`. |
| [src/native.ts](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/native.ts) | HMAC-SHA256 URL signer (`getSignedFreemiusUrl`), live plan fetcher (`fetchLiveFreemiusPlans`), file persistence (`getLicenseState`/`saveLicenseState`), `license` & `pricing` API routes, and public `page:fragments` feature enforcement. |
| [src/admin/PricingPage.tsx](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/admin/PricingPage.tsx) | React UI for `/pricing`: fetches live Freemius plans, opens hosted checkout, handles manual license key activation/deactivation, and displays active Pro subscription details. |
| [src/admin/CustomizeBarPage.tsx](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/admin/CustomizeBarPage.tsx) | Displays `ProBadge` on Pro features, intercepts Pro toggles with the `"Upgrade to Pro to Unlock"` modal (`upgradeModalFeature`), and blocks publishing Pro features in `handlePublish` when `!license.isPro`. |
| [src/admin/DashboardPage.tsx](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/admin/DashboardPage.tsx) | Displays `"Upgrade to Pro"` / `"Pro Plan Active"` header pill and limits Free tier users to 1 active bar in `handleToggleStatus`. |
| [src/admin/index.tsx](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/admin/index.tsx) | Registers `/dashboard`, `/customize-bar`, and `/pricing` React admin pages. |
| [src/plugin.ts](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/plugin.ts) | Sandboxed Block Kit handler for `/pricing` (`buildPricingBlocks`, `activate-test-license`, `deactivate-license`) persisted via `ctx.kv` (`"state:license"`). |
| [tests/plugin.test.ts](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/tests/plugin.test.ts) | Vitest suite covering `/pricing` Block Kit rendering and `activate-test-license`. |

---

## 3. API Routes & Endpoints

### Plugin Native Routes (`src/native.ts`)
Exposed by EmDash under `/_emdash/api/plugins/smarter-announcement-bar/<route>`:

1. **`GET /_emdash/api/plugins/smarter-announcement-bar/pricing`**
   - **Handler**: Calls `fetchLiveFreemiusPlans()`.
   - **Behavior**: Generates a signed URL for `GET https://fast-api.freemius.com/v1/products/{productId}/pricing.json` using `FS <productId>:<publicKey>:<base64UrlHmacSha256Signature>` and returns `{ success: true, data }` containing live Freemius plans, prices, and features.
   - **Consumer**: `src/admin/PricingPage.tsx` maps the `pro` plan (`id: 82832`) pricing (`monthly_price`, `annual_price`, `lifetime_price`) and `features` array into the 3-column pricing grid.

2. **`GET /_emdash/api/plugins/smarter-announcement-bar/license`**
   - **Handler**: Calls `getLicenseState()`.
   - **Behavior**: Reads `published-license.json` from the plugin root (or returns `defaultLicenseState` `{ isPro: false }`).

3. **`POST /_emdash/api/plugins/smarter-announcement-bar/license`**
   - **Payloads supported**:
     - `{ licenseKey: string }`: Calls `activateFreemiusLicense(input.licenseKey)` and persists the returned license to `published-license.json` via `saveLicenseState()`.
     - `{ license: LicenseState }`: Directly persists a validated or reset `LicenseState` (used by `PricingPage.tsx` after client-side activation or deactivation).

### External Freemius Endpoints Used

| Purpose | Method & URL | Auth Mechanism |
| :--- | :--- | :--- |
| Fetch Plans & Pricing | `GET https://fast-api.freemius.com/v1/products/{productId}/pricing.json` | Signed query params (`auth_date`, `authorization=FS {productId}:{publicKey}:{signature}`) generated in `src/native.ts` |
| Activate License Key | `POST https://api.freemius.com/v1/products/{productId}/licenses/activate.json` | `Bearer` header (`FREEMIUS_CONFIG.secretKey`) + JSON body `{ license_key, uid, url }` in `src/licensing.ts` |
| Hosted Checkout | `GET https://checkout.freemius.com/?product_id={productId}&plan_id={planId}&billing_cycle={cycle}` | Opened in a new window from `PricingPage.tsx` (`handleCheckout`) |

---

## 4. License Lifecycle & Persistence

1. **Initial State**: `defaultLicenseState` is `{ isPro: false }`.
2. **Activation Flow**:
   - User submits a license key on `/pricing` (`PricingPage.tsx`).
   - `activateFreemiusLicense(key, window.location.origin)` runs:
     - **Sandbox / Test Keys**: Keys starting with `TEST-PRO-` (e.g., `TEST-PRO-DEMO`) or equal to `PRO-PREMIUM-KEY` immediately return a simulated Pro `LicenseState` without calling Freemius.
     - **Live Keys**: Sends `POST` to `https://api.freemius.com/v1/products/47019/licenses/activate.json`. On success, extracts `planTitle`, `planId`, `billingCycle`, `validUntil`, `installId`, and `userEmail`.
   - `PricingPage.tsx` saves the resulting `LicenseState` to:
     - Browser `localStorage` key: `emdash_smarter_bar_license`
     - Server file via `POST /_emdash/api/plugins/smarter-announcement-bar/license` -> `published-license.json`
3. **Deactivation Flow**:
   - Clicking **Deactivate License** resets state to `{ isPro: false }` in both `localStorage` (`emdash_smarter_bar_license`) and `published-license.json`.
   - *(Note: Currently deactivation resets local/server plugin state; it does not call Freemius `licenses/deactivate.json`.)*
4. **Sandboxed Block Kit Storage (`src/plugin.ts`)**:
   - Sandboxed `/pricing` actions (`activate-test-license`, `deactivate-license`) persist `LicenseState` inside EmDash KV under key `"state:license"`.

---

## 5. Pro Feature Gating & Enforcement

Without an active Pro license (`isPro === false`), restrictions are enforced at three levels:

1. **Dashboard (`src/admin/DashboardPage.tsx`)**:
   - `handleToggleStatus` blocks enabling a second announcement bar if `1` bar is already active.
2. **Bar Customizer (`src/admin/CustomizeBarPage.tsx`)**:
   - **Visual Badges**: `ProBadge` is shown next to **Countdown**, **Contact Lead Form**, **Discount**, and **Custom Css**.
   - **Toggle Interception**: Toggling ON `countdownEnabled`, `leadFormEnabled`, or `discountEnabled` while `!license.isPro` prevents the state change and opens the `"Upgrade to Pro to Unlock"` modal (`upgradeModalFeature`).
   - **Publish Guard**: `handlePublish` rejects publishing if `countdownEnabled`, `leadFormEnabled`, or `discountEnabled` is `true` while `!license.isPro`.
3. **Public Storefront (`src/native.ts` `page:fragments` hook)**:
   - Reads `getLicenseState()` on every page render.
   - When `!isPro`, limits rendering to `activeBars.slice(0, 1)` and forces `countdownEnabled: false`, `leadFormEnabled: false`, `discountEnabled: false`, and `customCss: ""`.

---

## 6. Security & Maintenance Notes

- **Secret Key Exposure Warning**: Currently `FREEMIUS_CONFIG.secretKey` is defined in [src/licensing.ts](file:///opt/homebrew/var/www/emdashcms/emdash-smarter-announcement-bar/src/licensing.ts#L13-L20), which is imported by both server (`src/native.ts`) and browser admin bundles (`src/admin/PricingPage.tsx`). Before distributing or publishing the admin bundle publicly, move `secretKey` into server-only environment configuration or `src/native.ts` / `admin.settingsSchema` (`secret` fields) so `secretKey` is never bundled into `dist/admin/index.mjs`, and perform live license activation strictly through `POST /_emdash/api/plugins/smarter-announcement-bar/license` with `{ licenseKey }`.
- **Ignored Local State**: Consider adding `published-license.json` to `.gitignore` if you do not want local test activations committed to git.
- **Manifest Version Bumps**: Changing `capabilities` or `allowedHosts` in `emdash-plugin.jsonc` requires bumping `"version"` in `package.json` before publishing a release.

---

## 7. Verification Commands

```sh
npm run validate    # Validates emdash-plugin.jsonc schema
npm run typecheck   # Runs tsc --noEmit
npm run build       # Builds sandbox runtime (dist/plugin.mjs), admin UI (dist/admin/index.mjs), and native host (dist/native.mjs)
npm run test        # Runs manifest validation, vitest (requires workerd/Miniflare), and admin/native build
```
