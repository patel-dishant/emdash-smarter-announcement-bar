# Vendor Pricing Catalog Service

Freemius's `/v1/products/{product_id}/pricing.json` endpoint requires a product-scoped Bearer token (`FREEMIUS_API_KEY`). Because product-level credentials must **never** be shipped inside distributed plugins or frontend bundles, this small standalone service runs on vendor-controlled infrastructure and exposes only validated, public catalog data.

## Setup & Deployment

1. Copy `.env.example` to `.env` on your vendor server (never commit `.env`):
   - `FREEMIUS_PRODUCT_ID`: Your Freemius product ID (e.g. `47019`).
   - `FREEMIUS_API_KEY`: Product-scoped API Bearer token from Freemius Developer Dashboard → Product Settings → API & Keys.
2. Run with Node.js 18+:
   ```sh
   node server.mjs
   ```
3. Point your EmDash plugin host to the deployed endpoint using `FREEMIUS_PRICING_SERVICE_URL` (e.g., `https://pricing.yourdomain.com/pricing`).
4. If running the sandboxed runtime (`src/plugin.ts`) with `ctx.http.fetch`, add your vendor pricing domain to `allowedHosts` in `emdash-plugin.jsonc`.
