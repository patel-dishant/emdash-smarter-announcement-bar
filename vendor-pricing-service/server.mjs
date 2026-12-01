import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 8787);
const PRODUCT_ID = String(process.env.FREEMIUS_PRODUCT_ID || "47019").trim();
const API_KEY = String(process.env.FREEMIUS_API_KEY || "").trim();
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 3600_000);
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

let cachedCatalog = null;
let cachedAtMs = 0;

function toNullableNumber(val) {
	if (val === null || val === undefined || val === "") return null;
	const num = Number(val);
	return Number.isFinite(num) && num >= 0 ? num : null;
}

export function normalizeFreemiusPricingResponse(raw, productId = PRODUCT_ID) {
	if (!raw || typeof raw !== "object" || !Array.isArray(raw.plans)) {
		return null;
	}

	const plans = [];
	for (const p of raw.plans) {
		if (!p || typeof p !== "object" || p.is_hidden === true) continue;
		const planId = Number(p.id);
		if (!Number.isFinite(planId) || planId <= 0) continue;

		const rawPricing = Array.isArray(p.pricing) ? p.pricing : [];
		const pricing = [];
		for (const tier of rawPricing) {
			if (!tier || typeof tier !== "object" || tier.is_hidden === true) continue;
			const pricingId = Number(tier.id);
			if (!Number.isFinite(pricingId) || pricingId <= 0) continue;

			const monthlyPrice = toNullableNumber(tier.monthly_price);
			const annualPrice = toNullableNumber(tier.annual_price);
			const lifetimePrice = toNullableNumber(tier.lifetime_price);
			if (monthlyPrice === null && annualPrice === null && lifetimePrice === null) continue;

			pricing.push({
				pricingId,
				planId,
				currency: typeof tier.currency === "string" && tier.currency.trim() ? tier.currency.trim().toLowerCase() : "usd",
				licenses:
					tier.licenses === null || tier.licenses === undefined
						? null
						: Number.isFinite(Number(tier.licenses))
							? Number(tier.licenses)
							: null,
				monthlyPrice,
				annualPrice,
				lifetimePrice,
			});
		}

		if (pricing.length === 0) continue;

		const features = Array.isArray(p.features)
			? p.features
					.filter((f) => f && typeof f === "object" && typeof f.title === "string" && f.title.trim())
					.map((f) => ({
						id: f.id !== undefined ? String(f.id) : undefined,
						title: f.title.trim(),
						description: typeof f.description === "string" ? f.description : undefined,
						value: f.value === null ? null : typeof f.value === "string" ? f.value : undefined,
					}))
			: [];

		plans.push({
			id: planId,
			name: typeof p.name === "string" ? p.name : String(planId),
			title: typeof p.title === "string" ? p.title : String(p.name || `Plan ${planId}`),
			description: typeof p.description === "string" ? p.description : null,
			features,
			pricing,
		});
	}

	if (plans.length === 0) return null;

	return {
		productId: String(productId),
		fetchedAt: new Date().toISOString(),
		plans,
	};
}

async function fetchCatalogFromFreemius() {
	if (!API_KEY) {
		throw new Error("FREEMIUS_API_KEY is not configured on the vendor pricing service.");
	}

	const url = `https://api.freemius.com/v1/products/${encodeURIComponent(PRODUCT_ID)}/pricing.json?type=visible`;
	const res = await fetch(url, {
		method: "GET",
		headers: {
			Authorization: `Bearer ${API_KEY}`,
			Accept: "application/json",
		},
	});

	if (!res.ok) {
		throw new Error(`Freemius pricing API returned HTTP ${res.status}`);
	}

	const raw = await res.json();
	const normalized = normalizeFreemiusPricingResponse(raw, PRODUCT_ID);
	if (!normalized) {
		throw new Error("Freemius pricing API returned no visible purchasable plans.");
	}

	return normalized;
}

const server = createServer(async (req, res) => {
	const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

	res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
	res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
	res.setHeader("Content-Type", "application/json; charset=utf-8");

	if (req.method === "OPTIONS") {
		res.writeHead(204);
		res.end();
		return;
	}

	if (req.method === "GET" && reqUrl.pathname === "/health") {
		res.writeHead(200);
		res.end(JSON.stringify({ ok: true }));
		return;
	}

	if (req.method === "GET" && (reqUrl.pathname === "/pricing" || reqUrl.pathname === "/")) {
		const now = Date.now();
		if (cachedCatalog && now - cachedAtMs < CACHE_TTL_MS) {
			res.setHeader("Cache-Control", `public, max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);
			res.writeHead(200);
			res.end(JSON.stringify({ success: true, catalog: cachedCatalog }));
			return;
		}

		try {
			const catalog = await fetchCatalogFromFreemius();
			cachedCatalog = catalog;
			cachedAtMs = now;
			res.setHeader("Cache-Control", `public, max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);
			res.writeHead(200);
			res.end(JSON.stringify({ success: true, catalog }));
		} catch (err) {
			if (cachedCatalog) {
				res.writeHead(200);
				res.end(JSON.stringify({ success: true, catalog: cachedCatalog, stale: true }));
				return;
			}
			res.writeHead(503);
			res.end(
				JSON.stringify({
					success: false,
					error: "Pricing temporarily unavailable.",
					detail: err instanceof Error ? err.message : "Upstream error",
				})
			);
		}
		return;
	}

	res.writeHead(404);
	res.end(JSON.stringify({ success: false, error: "Not found" }));
});

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))) {
	server.listen(PORT, () => {
		console.log(`Vendor pricing catalog service listening on port ${PORT}`);
	});
}
