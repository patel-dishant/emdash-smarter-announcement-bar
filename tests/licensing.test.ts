import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
	ALL_PRO_FEATURES,
	FREEMIUS_CONFIG,
	NETWORK_GRACE_PERIOD_MS,
	REVALIDATION_TTL_MS,
	activateFreemiusLicenseServer,
	buildFreemiusCheckoutUrl,
	deactivateFreemiusLicenseServer,
	defaultLicenseState,
	generateInstallUid,
	isFeatureAllowed,
	resolveEntitlement,
	revalidateFreemiusLicense,
	sanitizeBarForEntitlement,
	selectActiveBarsForEntitlement,
	validateBarForEntitlement,
	validatePricingCatalog,
	type LicenseRecord,
} from "../src/licensing";
import { createPlugin } from "../src/native";
// @ts-expect-error - untyped ESM helper module
import { normalizeFreemiusPricingResponse } from "../vendor-pricing-service/server.mjs";

let tempDir: string;

beforeEach(() => {
	tempDir = mkdtempSync(join(tmpdir(), "sab-test-"));
});

afterEach(() => {
	try {
		rmSync(tempDir, { recursive: true, force: true });
	} catch {}
});

function createMockFetch(
	handler: (url: string, init?: RequestInit) => Promise<{ status?: number; ok?: boolean; body: any }>
): typeof fetch {
	return (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = typeof input === "string" ? input : input.toString();
		const res = await handler(url, init);
		const status = res.status ?? (res.ok === false ? 400 : 200);
		return new Response(JSON.stringify(res.body), {
			status,
			headers: { "Content-Type": "application/json" },
		});
	}) as typeof fetch;
}

describe("Entitlement & feature policy", () => {
	it("defaults to Free and denies all Pro features", () => {
		expect(defaultLicenseState.isPro).toBe(false);
		for (const feat of ALL_PRO_FEATURES) {
			expect(isFeatureAllowed(feat, defaultLicenseState)).toBe(false);
		}
		expect(isFeatureAllowed("countdown_timer", null)).toBe(false);
		expect(isFeatureAllowed("countdown_timer", { ...defaultLicenseState, isPro: true })).toBe(false);
	});

	it("maps verified Freemius planId consistently across monthly, annual, and lifetime", () => {
		const uid = generateInstallUid();
		for (const billingCycle of ["monthly", "annual", "lifetime"] as const) {
			const ent = resolveEntitlement({
				uid,
				installId: "9001",
				licenseKey: "fs_lk_real_key",
				planId: "82832",
				billingCycle,
				expiration: billingCycle === "lifetime" ? null : "2099-12-31 23:59:59",
				isCancelled: false,
				validationStatus: "active",
			});
			expect(ent.isPro).toBe(true);
			expect(ent.isLifetime).toBe(billingCycle === "lifetime");
			for (const feat of ALL_PRO_FEATURES) {
				expect(isFeatureAllowed(feat, ent)).toBe(true);
			}
		}
	});

	it("rejects missing, malformed, cancelled, or expired licenses", () => {
		const uid = generateInstallUid();
		// Cancelled
		const cancelled = resolveEntitlement({
			uid,
			installId: "9001",
			planId: "82832",
			expiration: null,
			isCancelled: true,
		});
		expect(cancelled.isPro).toBe(false);
		expect(cancelled.status).toBe("cancelled");

		// Expired with timestamp precision
		const expired = resolveEntitlement(
			{
				uid,
				installId: "9001",
				planId: "82832",
				expiration: "2026-01-01 12:00:00",
				isBlockFeatures: true,
			},
			Date.parse("2026-01-01T12:00:01Z")
		);
		expect(expired.isPro).toBe(false);
		expect(expired.status).toBe("expired");

		// Malformed expiration
		const malformed = resolveEntitlement({
			uid,
			installId: "9001",
			planId: "82832",
			expiration: "not-a-date",
		});
		expect(malformed.isPro).toBe(false);
		expect(malformed.status).toBe("invalid");
	});
});

describe("Freemius activation, revalidation, deactivation & no demo bypass", () => {
	it("rejects demo keys (TEST-PRO-*, PRO-PREMIUM-KEY) by sending them to Freemius", async () => {
		const uid = generateInstallUid();
		const mockFetch = createMockFetch(async () => ({
			status: 400,
			body: { error: { code: "invalid_license_key", message: "Invalid license key" } },
		}));

		for (const demoKey of ["TEST-PRO-DEMO", "PRO-PREMIUM-KEY"]) {
			const res = await activateFreemiusLicenseServer({
				licenseKey: demoKey,
				uid,
				siteUrl: "https://example.com",
				fetchImpl: mockFetch,
			});
			expect(res.success).toBe(false);
		}
	});

	it("activates a valid license, retrieves install license details, and deactivates cleanly", async () => {
		const uid = generateInstallUid();
		let deactivatedCalled = false;

		const mockFetch = createMockFetch(async (url, init) => {
			if (url.endsWith("/licenses/activate.json")) {
				const body = JSON.parse(String(init?.body));
				expect(body.uid).toBe(uid);
				expect(body.url).toBe("https://store.example.com");
				return {
					body: {
						install_id: 555111,
						install_api_token: "inst_tok_secret",
						license_plan_name: "Pro",
					},
				};
			}
			if (url.includes("/installs/555111/license.json")) {
				return {
					body: {
						id: 777,
						plan_id: 82832,
						pricing_id: 991,
						quota: 3,
						expiration: "2028-06-15 10:30:00",
						is_cancelled: false,
						is_block_features: true,
					},
				};
			}
			if (url.endsWith("/licenses/deactivate.json")) {
				deactivatedCalled = true;
				return { body: { id: 555111, is_activated: false } };
			}
			return { status: 404, body: { error: { code: "not_found" } } };
		});

		const actRes = await activateFreemiusLicenseServer({
			licenseKey: "fs_lk_valid_123456",
			uid,
			siteUrl: "https://store.example.com",
			fetchImpl: mockFetch,
		});
		expect(actRes.success).toBe(true);
		if (!actRes.success) return;

		expect(actRes.record.installId).toBe("555111");
		expect(actRes.record.planId).toBe("82832");
		expect(actRes.record.pricingId).toBe("991");
		expect(actRes.record.quota).toBe(3);

		const ent = resolveEntitlement(actRes.record);
		expect(ent.isPro).toBe(true);
		expect(ent.maskedLicenseKey).toBe("fs_lk_...3456");
		expect((ent as any).installApiToken).toBeUndefined();

		const deactRes = await deactivateFreemiusLicenseServer({
			record: actRes.record,
			fetchImpl: mockFetch,
		});
		expect(deactRes.success).toBe(true);
		expect(deactivatedCalled).toBe(true);
	});

	it("grants short grace period on transient network failure but revokes immediately on explicit invalidation", async () => {
		const uid = generateInstallUid();
		const now = Date.parse("2026-06-01T12:00:00Z");
		const record: LicenseRecord = {
			uid,
			installId: "555111",
			licenseKey: "fs_lk_valid_123456",
			planId: "82832",
			expiration: "2027-01-01 00:00:00",
			isCancelled: false,
			isBlockFeatures: true,
			lastValidatedAt: new Date(now - REVALIDATION_TTL_MS - 1000).toISOString(),
			validationStatus: "active",
		};

		// Transient 503 error -> within grace period
		const netErrFetch = createMockFetch(async () => ({
			status: 503,
			body: { error: { message: "Upstream unavailable" } },
		}));
		const graceRes = await revalidateFreemiusLicense({ record, nowMs: now, fetchImpl: netErrFetch });
		expect(graceRes.inGracePeriod).toBe(true);
		expect(resolveEntitlement(graceRes.record, now, { inGracePeriod: graceRes.inGracePeriod }).isPro).toBe(true);

		// Beyond grace period -> no longer in grace
		const pastGraceRes = await revalidateFreemiusLicense({
			record,
			nowMs: now + NETWORK_GRACE_PERIOD_MS + 1000,
			fetchImpl: netErrFetch,
		});
		expect(pastGraceRes.inGracePeriod).toBe(false);

		// Explicit invalidation (404 / cancelled) -> immediate revocation, no grace
		const revokedFetch = createMockFetch(async () => ({
			status: 404,
			body: { error: { code: "license_cancelled", message: "Cancelled" } },
		}));
		const revRes = await revalidateFreemiusLicense({ record, nowMs: now, fetchImpl: revokedFetch });
		expect(revRes.inGracePeriod).toBe(false);
		expect(resolveEntitlement(revRes.record, now).isPro).toBe(false);
	});
});

describe("Native routes, security & downgrade behavior", () => {
	it("rejects client-supplied license/isPro objects and enforces admin-only route flags", async () => {
		const plugin = createPlugin({ dataDir: tempDir });
		expect(plugin.routes.license.public).toBe(false);
		expect(plugin.routes.publish.public).toBe(false);
		expect(plugin.routes.bars.public).toBe(false);
		expect(plugin.routes.pricing.public).toBe(false);
		expect(plugin.routes.subscribers.public).toBe(false);
		expect(plugin.routes.track.public).toBe(true);

		const spoofRes = await plugin.routes.license.handler({
			method: "POST",
			input: { license: { isPro: true, planId: "82832" } },
		});
		expect(spoofRes.success).toBe(false);

		const getRes = (await plugin.routes.license.handler({ method: "GET" })) as any;
		expect(getRes.license.isPro).toBe(false);
	});

	it("enforces Free tier limits on publish/bars and blocks unauthorized tracking/subscriber access", async () => {
		const plugin = createPlugin({ dataDir: tempDir });

		// Attempt to publish a bar with Pro features on Free tier
		const proBarRes = await plugin.routes.publish.handler({
			input: {
				bar: {
					id: "bar_pro",
					name: "Pro Bar",
					enabled: true,
					countdownEnabled: true,
					customCss: ".x { color: red; }",
					actionOnClick: "copy_code",
				},
			},
		});
		expect(proBarRes.success).toBe(false);

		// Attempt to publish 2 active bars on Free tier
		const twoBarsRes = await plugin.routes.publish.handler({
			input: {
				bars: [
					{ id: "bar_1", name: "Bar 1", enabled: true, position: "top" },
					{ id: "bar_2", name: "Bar 2", enabled: true, position: "bottom" },
				],
			},
		});
		expect(twoBarsRes.success).toBe(false);

		// Subscribers endpoint blocked on Free
		const subRes = await plugin.routes.subscribers.handler();
		expect(subRes.success).toBe(false);

		// Public track route rejects lead capture on Free
		const leadRes = await plugin.routes.track.handler({
			input: { barId: "bar_1", event: "lead", lead: { email: "a@b.com" } },
		});
		expect(leadRes.success).toBe(false);
	});

	it("preserves saved bars, Pro config, and subscribers on downgrade while rendering only 1 sanitized bar", async () => {
		const uid = generateInstallUid();
		// Write a Pro-created multi-bar config & subscribers to disk
		writeFileSync(
			join(tempDir, "published-bars.json"),
			JSON.stringify([
				{
					id: "bar_a",
					name: "First Active",
					enabled: true,
					position: "top",
					text: "Free-safe text A",
					countdownEnabled: true,
					leadFormEnabled: true,
					discountEnabled: true,
					actionOnClick: "show_coupon",
					attentionEffect: "shake",
					customCss: ".hack { color: red; }",
					countryTargeting: "US",
				},
				{
					id: "bar_b",
					name: "Second Active",
					enabled: true,
					position: "bottom",
					text: "Bar B",
				},
			]),
			"utf-8"
		);
		writeFileSync(
			join(tempDir, "subscribers.json"),
			JSON.stringify([{ barId: "bar_a", email: "vip@example.com" }]),
			"utf-8"
		);
		// Expired/cancelled license -> downgraded to Free
		writeFileSync(
			join(tempDir, "published-license.json"),
			JSON.stringify({
				uid,
				installId: "555111",
				planId: "82832",
				isCancelled: true,
				validationStatus: "cancelled",
			}),
			"utf-8"
		);

		const plugin = createPlugin({ dataDir: tempDir });
		const fragments = await plugin.hooks["page:fragments"].handler();
		expect(fragments).toHaveLength(1);
		expect(fragments![0].placement).toBe("body:start");
		expect(fragments![0].html).toContain("Free-safe text A");
		expect(fragments![0].html).not.toContain("Bar B");
		expect(fragments![0].html).not.toContain('<div id="smarter-countdown-');
		expect(fragments![0].html).not.toContain('<form id="smarter-lead-form-');
		expect(fragments![0].html).not.toContain('var isClaimsIt = true');
		expect(fragments![0].html).not.toContain("smarter-cta-btn effect-shake");
		expect(fragments![0].html).not.toContain(".hack { color: red; }");

		// Verify saved data on disk was NOT erased
		const savedBars = JSON.parse(readFileSync(join(tempDir, "published-bars.json"), "utf-8"));
		expect(savedBars).toHaveLength(2);
		expect(savedBars[0].countdownEnabled).toBe(true);
		expect(savedBars[1].enabled).toBe(true);
		expect(existsSync(join(tempDir, "subscribers.json"))).toBe(true);
	});

	it("does not report success when upstream deactivation fails", async () => {
		const uid = generateInstallUid();
		writeFileSync(
			join(tempDir, "published-license.json"),
			JSON.stringify({
				uid,
				installId: "555111",
				licenseKey: "fs_lk_valid_123456",
				planId: "82832",
				expiration: null,
				validationStatus: "active",
				lastValidatedAt: new Date().toISOString(),
			}),
			"utf-8"
		);

		const failingFetch = createMockFetch(async () => ({
			status: 500,
			body: { error: { message: "Freemius down" } },
		}));

		const plugin = createPlugin({ dataDir: tempDir, fetchImpl: failingFetch });
		const res = await plugin.routes.license.handler({
			method: "POST",
			input: { action: "deactivate" },
		});
		expect(res.success).toBe(false);

		// License record must still be intact
		const stored = JSON.parse(readFileSync(join(tempDir, "published-license.json"), "utf-8"));
		expect(stored.installId).toBe("555111");
	});
});

describe("Dynamic pricing catalog, multi-plan/currency & checkout matching", () => {
	it("normalizes multiple plans, currencies, activation quotas, zero prices, and missing billing periods", () => {
		const rawFreemius = {
			plans: [
				{
					id: 82832,
					name: "pro",
					title: "Pro",
					features: [
						{ id: 1, title: "Countdown Timers", value: "Included" },
					],
					pricing: [
						{
							id: 101,
							currency: "usd",
							licenses: 1,
							monthly_price: 10,
							annual_price: 60,
							lifetime_price: null,
						},
						{
							id: 102,
							currency: "eur",
							licenses: 5,
							monthly_price: null,
							annual_price: 99,
							lifetime_price: 0,
						},
					],
				},
				{
					id: 99999,
					name: "hidden",
					title: "Hidden",
					is_hidden: true,
					pricing: [{ id: 201, currency: "usd", monthly_price: 5 }],
				},
			],
		};

		const normalized = normalizeFreemiusPricingResponse(rawFreemius, "47019");
		expect(normalized).not.toBeNull();
		const validated = validatePricingCatalog(normalized);
		expect(validated).not.toBeNull();
		expect(validated!.plans).toHaveLength(1);
		expect(validated!.plans[0].pricing).toHaveLength(2);
		expect(validated!.plans[0].pricing[0].lifetimePrice).toBeNull();
		expect(validated!.plans[0].pricing[1].monthlyPrice).toBeNull();
		expect(validated!.plans[0].pricing[1].lifetimePrice).toBe(0);
		expect(validated!.plans[0].pricing[1].licenses).toBe(5);

		const checkoutUrl = buildFreemiusCheckoutUrl({
			planId: 82832,
			pricingId: 102,
			billingCycle: "annual",
			currency: "eur",
		});
		expect(checkoutUrl).toBe(
			`${FREEMIUS_CONFIG.checkoutUrl}/product/47019/plan/82832/currency/eur/?pricing_id=102&billing_cycle=annual`
		);
	});

	it("returns unavailable error instead of hardcoded fallback when pricing service fails", async () => {
		const plugin = createPlugin({
			dataDir: tempDir,
			pricingServiceUrl: "https://pricing.example.com/pricing",
			fetchImpl: createMockFetch(async () => ({ status: 503, body: { error: "down" } })),
		});

		const res = await plugin.routes.pricing.handler();
		expect(res.success).toBe(false);
		expect((res as any).error).toBe("Pricing temporarily unavailable.");
		expect((res as any).catalog).toBeUndefined();
	});

	it("consistently enforces shared helpers across native and sandbox", () => {
		const bar = {
			id: "b1",
			enabled: true,
			countdownEnabled: true,
			actionOnClick: "copy_code",
			attentionEffect: "tada",
			customCss: "body {}",
			countryTargeting: "US",
		};
		expect(validateBarForEntitlement(bar, defaultLicenseState).allowed).toBe(false);
		const sanitized = sanitizeBarForEntitlement(bar, defaultLicenseState);
		expect(sanitized.countdownEnabled).toBe(false);
		expect(sanitized.actionOnClick).toBe("close");
		expect(sanitized.attentionEffect).toBe("none");
		expect(sanitized.customCss).toBe("");
		expect(sanitized.countryTargeting).toBe("all");

		const selected = selectActiveBarsForEntitlement(
			[
				{ id: "b1", enabled: false },
				{ id: "b2", enabled: true, position: "top" },
				{ id: "b3", enabled: true, position: "bottom" },
			],
			defaultLicenseState
		);
		expect(selected.map((b) => b.id)).toEqual(["b2"]);
	});
});
