# Agent instructions

Before editing this plugin, read `skills/creating-plugins/SKILL.md` completely. Codex discovers the same directory through `.agents/skills`; Claude discovers it through `.claude/skills` and reads these instructions through `.claude/CLAUDE.md`.
Keep `emdash-plugin.jsonc` aligned with the runtime implementation, declare every capability and host the plugin uses, and run the generated validation, typecheck, test, and build scripts after changes.

## Freemius Licensing & Monetization

See [FREEMIUS_INTEGRATION.md](FREEMIUS_INTEGRATION.md) for full architecture, API endpoints, signature generation, and gating rules. Key details for agents:

- **Manifest trust contract (`emdash-plugin.jsonc`)**: Declares `"network:request"` capability and `"allowedHosts"` (`api.freemius.com`, `fast-api.freemius.com`, `checkout.freemius.com`).
- **Core licensing module (`src/licensing.ts`)**: Holds `FREEMIUS_CONFIG` (Product `47019`), `LicenseState`, fallback `PRICING_PLANS` (Plan `82832`), `activateFreemiusLicense()` (including `TEST-PRO-*` sandbox keys), and `isFeatureAllowed()`.
- **Native host routes & public gating (`src/native.ts`)**:
  - `GET /_emdash/api/plugins/smarter-announcement-bar/pricing`: Fetches live Freemius pricing via HMAC-SHA256 signed URL (`getSignedFreemiusUrl` -> `fast-api.freemius.com/v1/products/47019/pricing.json`).
  - `GET` / `POST /_emdash/api/plugins/smarter-announcement-bar/license`: Reads/persists license state in `published-license.json`.
  - `page:fragments` hook: Restricts non-Pro sites to 1 active bar and strips countdown, lead form, discount, and custom CSS features.
- **Admin UI (`src/admin/`)**:
  - `PricingPage.tsx` (`/pricing`): Live plans grid, Freemius Checkout links, and license key activation (`localStorage` key `emdash_smarter_bar_license` + server sync).
  - `CustomizeBarPage.tsx` & `DashboardPage.tsx`: Enforce `PRO` badges, upgrade modal on locked toggles, publish guard, and 1-active-bar limit on Free tier.
  - Note: Admin UI uses inline/embedded CSS (no Tailwind build step in `scripts/build-admin.mjs`).
- **Sandboxed Block Kit (`src/plugin.ts`)**: Handles `/pricing` via `buildPricingBlocks()` and persists test license state in `ctx.kv` (`"state:license"`).
