// ---------------------------------------------------------------------------
// FREEMIUS LICENSING, ENTITLEMENT & PRICING CATALOG MODULE
// ---------------------------------------------------------------------------
// Note: This module is shared across Node (native.ts), Cloudflare Workers
// (plugin.ts), and browser admin UI (src/admin/*). Keep it Web-API-only and
// never place product secret keys or management Bearer tokens here.

export interface FreemiusPublicConfig {
	productId: string;
	apiUrl: string;
	checkoutUrl: string;
}

export const FREEMIUS_CONFIG: FreemiusPublicConfig = {
	productId: "47019",
	apiUrl: "https://api.freemius.com/v1",
	checkoutUrl: "https://checkout.freemius.com",
};

export type ProFeature =
	| "unlimited_bars"
	| "countdown_timer"
	| "lead_form"
	| "coupon_discount"
	| "attention_effects"
	| "advanced_targeting"
	| "custom_css"
	| "analytics_export";

export const ALL_PRO_FEATURES: readonly ProFeature[] = [
	"unlimited_bars",
	"countdown_timer",
	"lead_form",
	"coupon_discount",
	"attention_effects",
	"advanced_targeting",
	"custom_css",
	"analytics_export",
] as const;

export const PRO_FEATURES_LIST: ReadonlyArray<{
	id: ProFeature;
	title: string;
	description: string;
}> = [
	{
		id: "unlimited_bars",
		title: "Multiple Active Bars",
		description: "Publish and display multiple announcement bars simultaneously across your site.",
	},
	{
		id: "countdown_timer",
		title: "Countdown Timers",
		description: "Add live countdown timers to highlight time-sensitive promotions.",
	},
	{
		id: "lead_form",
		title: "Email Lead Capture & Export",
		description: "Collect visitor emails directly in the bar and manage or export subscribers.",
	},
	{
		id: "coupon_discount",
		title: "Coupon Display & Reveal",
		description: "Display coupon codes with one-click copy and post-click or post-signup reveal.",
	},
	{
		id: "attention_effects",
		title: "Attention Animations",
		description: "Add attention animations such as Flash, Shake, Swing, Tada, Heartbeat, Wobble, Pulse, and Bounce.",
	},
	{
		id: "advanced_targeting",
		title: "Audience & URL Targeting",
		description: "Target visitors by country, language, OS, browser, visitor type, and URL/page rules.",
	},
	{
		id: "custom_css",
		title: "Custom CSS",
		description: "Customize bar appearance with your own CSS rules.",
	},
	{
		id: "analytics_export",
		title: "Advanced Analytics & Export",
		description: "Access detailed bar analytics and data export where available.",
	},
];

// Authoritative mapping from verified Freemius Plan IDs to internal feature IDs.
// Monthly, annual, and lifetime billing options on the same plan ID share the
// same feature set.
export const PLAN_FEATURE_MAP: Record<string, ReadonlyArray<ProFeature>> = {
	"82832": ALL_PRO_FEATURES,
};

export const REVALIDATION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const NETWORK_GRACE_PERIOD_MS = 24 * 60 * 60 * 1000; // 24 hours for transient network failures only
export const PRICING_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export type LicenseValidationStatus = "free" | "active" | "expired" | "cancelled" | "invalid";

/**
 * Server-side persisted license & installation record.
 * Never expose `installApiToken`, full `licenseKey`, or `uid` to browser/public APIs.
 */
export interface LicenseRecord {
	uid: string;
	installId?: string;
	installApiToken?: string;
	licenseKey?: string;
	planId?: string;
	planTitle?: string;
	pricingId?: string;
	quota?: number | null;
	billingCycle?: "monthly" | "annual" | "lifetime" | string;
	expiration?: string | null;
	isCancelled?: boolean;
	isBlockFeatures?: boolean;
	userEmail?: string;
	activatedAt?: string;
	lastValidatedAt?: string;
	validationStatus?: LicenseValidationStatus;
}

/**
 * Safe, minimal license status returned to admin UI components.
 */
export interface SafeLicenseStatus {
	isPro: boolean;
	status: LicenseValidationStatus;
	features: Record<ProFeature, boolean>;
	planId?: string;
	planTitle?: string;
	pricingId?: string;
	quota?: number | null;
	billingCycle?: string;
	validUntil?: string | null;
	isLifetime?: boolean;
	maskedLicenseKey?: string;
	userEmail?: string;
	activatedAt?: string;
	lastValidatedAt?: string;
	inGracePeriod?: boolean;
}

// Legacy alias kept for type compatibility across internal helpers
export type LicenseState = SafeLicenseStatus;

export function createEmptyFeatureMap(): Record<ProFeature, boolean> {
	return {
		unlimited_bars: false,
		countdown_timer: false,
		lead_form: false,
		coupon_discount: false,
		attention_effects: false,
		advanced_targeting: false,
		custom_css: false,
		analytics_export: false,
	};
}

export const defaultLicenseState: SafeLicenseStatus = {
	isPro: false,
	status: "free",
	features: createEmptyFeatureMap(),
};

export function maskLicenseKey(key?: string | null): string | undefined {
	if (!key || typeof key !== "string") return undefined;
	const trimmed = key.trim();
	if (!trimmed) return undefined;
	if (trimmed.length <= 8) return "****";
	return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

/**
 * Parses Freemius UTC datetime strings (`YYYY-MM-DD HH:MM:SS`) or ISO timestamps
 * preserving full timestamp precision.
 */
export function parseFreemiusTimestamp(value?: string | null): number | null {
	if (!value || typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	// Freemius returns `YYYY-MM-DD HH:MM:SS` in UTC
	const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
		? trimmed.replace(" ", "T") + "Z"
		: trimmed;
	const ms = Date.parse(normalized);
	return Number.isFinite(ms) ? ms : null;
}

export function isValidInstallUid(uid?: string | null): uid is string {
	return typeof uid === "string" && uid.length >= 32;
}

export function generateInstallUid(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Resolves authoritative entitlement from a persisted server LicenseRecord.
 * Missing, malformed, cancelled, or expired (when isBlockFeatures !== false)
 * records never grant Pro.
 */
export function resolveEntitlement(
	record?: Partial<LicenseRecord> | null,
	nowMs: number = Date.now(),
	options?: { inGracePeriod?: boolean }
): SafeLicenseStatus {
	const emptyFeatures = createEmptyFeatureMap();

	if (!record || typeof record !== "object") {
		return { isPro: false, status: "free", features: emptyFeatures };
	}

	if (record.isCancelled === true || record.validationStatus === "cancelled") {
		return {
			isPro: false,
			status: "cancelled",
			features: emptyFeatures,
			planId: record.planId,
			planTitle: record.planTitle,
			pricingId: record.pricingId,
			quota: record.quota,
			billingCycle: record.billingCycle,
			validUntil: record.expiration ?? null,
			isLifetime: record.expiration === null,
			maskedLicenseKey: maskLicenseKey(record.licenseKey),
			userEmail: record.userEmail,
			activatedAt: record.activatedAt,
			lastValidatedAt: record.lastValidatedAt,
		};
	}

	if (record.validationStatus === "invalid") {
		return {
			isPro: false,
			status: "invalid",
			features: emptyFeatures,
			maskedLicenseKey: maskLicenseKey(record.licenseKey),
			lastValidatedAt: record.lastValidatedAt,
		};
	}

	const hasInstall = typeof record.installId === "string" && record.installId.trim().length > 0;
	const planId = record.planId !== undefined && record.planId !== null ? String(record.planId) : undefined;
	const grantedFeaturesList = planId ? PLAN_FEATURE_MAP[planId] : undefined;

	if (!hasInstall || !planId || !grantedFeaturesList || grantedFeaturesList.length === 0) {
		return {
			isPro: false,
			status: record.licenseKey ? "invalid" : "free",
			features: emptyFeatures,
			maskedLicenseKey: maskLicenseKey(record.licenseKey),
			lastValidatedAt: record.lastValidatedAt,
		};
	}

	// Check expiration with timestamp precision. `null` expiration = lifetime license.
	const isLifetime = record.expiration === null;
	if (!isLifetime && record.expiration !== undefined) {
		const expMs = parseFreemiusTimestamp(record.expiration);
		if (expMs === null) {
			// Malformed expiration string must not grant Pro
			return {
				isPro: false,
				status: "invalid",
				features: emptyFeatures,
				planId,
				maskedLicenseKey: maskLicenseKey(record.licenseKey),
				lastValidatedAt: record.lastValidatedAt,
			};
		}
		if (nowMs > expMs && record.isBlockFeatures !== false) {
			return {
				isPro: false,
				status: "expired",
				features: emptyFeatures,
				planId,
				planTitle: record.planTitle,
				pricingId: record.pricingId,
				quota: record.quota,
				billingCycle: record.billingCycle,
				validUntil: record.expiration,
				isLifetime: false,
				maskedLicenseKey: maskLicenseKey(record.licenseKey),
				userEmail: record.userEmail,
				activatedAt: record.activatedAt,
				lastValidatedAt: record.lastValidatedAt,
			};
		}
	}

	const features = createEmptyFeatureMap();
	for (const f of grantedFeaturesList) {
		features[f] = true;
	}

	return {
		isPro: true,
		status: "active",
		features,
		planId,
		planTitle: record.planTitle,
		pricingId: record.pricingId,
		quota: record.quota,
		billingCycle: record.billingCycle,
		validUntil: isLifetime ? null : (record.expiration ?? null),
		isLifetime,
		maskedLicenseKey: maskLicenseKey(record.licenseKey),
		userEmail: record.userEmail,
		activatedAt: record.activatedAt,
		lastValidatedAt: record.lastValidatedAt,
		inGracePeriod: Boolean(options?.inGracePeriod),
	};
}

/**
 * Checks whether a specific feature is permitted under the current entitlement.
 */
export function isFeatureAllowed(
	feature: ProFeature,
	entitlement?: SafeLicenseStatus | null
): boolean {
	if (!entitlement || !entitlement.isPro) {
		return false;
	}
	return Boolean(entitlement.features?.[feature]);
}

// ---------------------------------------------------------------------------
// FREEMIUS LICENSE ACTIVATION, VALIDATION & DEACTIVATION (NO SECRET KEY)
// ---------------------------------------------------------------------------

function mapFreemiusError(code?: string, message?: string, status?: number): string {
	switch (code) {
		case "invalid_license_key":
			return "The license key is invalid. Please check your Freemius receipt and try again.";
		case "license_expired":
			return "This license key has expired. Please renew your subscription to activate.";
		case "license_utilized":
			return "This license key has reached its maximum site activation quota.";
		case "license_activated":
			return "This license key is already activated on this installation.";
		case "license_cancelled":
			return "This license key has been cancelled and cannot be activated.";
		default:
			return message || (status ? `Freemius returned HTTP ${status}.` : "License request failed.");
	}
}

export async function fetchFreemiusInstallLicense(params: {
	installId: string;
	uid: string;
	licenseKey: string;
	fetchImpl?: typeof fetch;
}): Promise<{ ok: true; license: Record<string, any> } | { ok: false; explicitInvalid: boolean; status?: number; code?: string; error: string }> {
	const fetchFn = params.fetchImpl ?? fetch;
	const url = `${FREEMIUS_CONFIG.apiUrl}/products/${FREEMIUS_CONFIG.productId}/installs/${encodeURIComponent(params.installId)}/license.json?uid=${encodeURIComponent(params.uid)}&license_key=${encodeURIComponent(params.licenseKey)}`;

	try {
		const res = await fetchFn(url, {
			method: "GET",
			headers: { Accept: "application/json" },
		});
		const data = (await res.json().catch(() => null)) as Record<string, any> | null;

		if (!res.ok || data?.error) {
			const code = data?.error?.code as string | undefined;
			const msg = data?.error?.message as string | undefined;
			// 4xx or explicit Freemius error codes mean explicit invalidation (no grace period)
			const explicitInvalid = res.status >= 400 && res.status < 500;
			return {
				ok: false,
				explicitInvalid,
				status: res.status,
				code,
				error: mapFreemiusError(code, msg, res.status),
			};
		}

		if (!data || typeof data !== "object" || (!data.plan_id && !data.id)) {
			return {
				ok: false,
				explicitInvalid: false,
				status: res.status,
				error: "Unexpected license response shape from Freemius.",
			};
		}

		return { ok: true, license: data };
	} catch (err: any) {
		return {
			ok: false,
			explicitInvalid: false,
			error: err?.message || "Network error reaching Freemius licensing API.",
		};
	}
}

export async function activateFreemiusLicenseServer(params: {
	licenseKey: string;
	uid: string;
	siteUrl: string;
	siteTitle?: string;
	pluginVersion?: string;
	fetchImpl?: typeof fetch;
}): Promise<{ success: true; record: LicenseRecord } | { success: false; error: string }> {
	const trimmedKey = params.licenseKey.trim();
	if (!trimmedKey) {
		return { success: false, error: "Please enter a valid license key." };
	}
	if (!isValidInstallUid(params.uid)) {
		return { success: false, error: "Invalid installation identifier." };
	}

	const fetchFn = params.fetchImpl ?? fetch;
	const activateUrl = `${FREEMIUS_CONFIG.apiUrl}/products/${FREEMIUS_CONFIG.productId}/licenses/activate.json`;

	try {
		const res = await fetchFn(activateUrl, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/json",
			},
			body: JSON.stringify({
				license_key: trimmedKey,
				uid: params.uid,
				url: params.siteUrl,
				...(params.siteTitle ? { title: params.siteTitle } : {}),
				...(params.pluginVersion ? { version: params.pluginVersion } : {}),
			}),
		});

		const data = (await res.json().catch(() => null)) as Record<string, any> | null;
		if (!res.ok || data?.error) {
			const code = data?.error?.code as string | undefined;
			const msg = data?.error?.message as string | undefined;
			return { success: false, error: mapFreemiusError(code, msg, res.status) };
		}

		const installIdRaw = data?.install_id ?? data?.id;
		if (!installIdRaw) {
			return { success: false, error: "Freemius activation did not return an install_id." };
		}
		const installId = String(installIdRaw);

		// Retrieve authoritative license details (plan_id, pricing_id, quota, expiration, is_cancelled)
		const licenseRes = await fetchFreemiusInstallLicense({
			installId,
			uid: params.uid,
			licenseKey: trimmedKey,
			fetchImpl: fetchFn,
		});

		if (!licenseRes.ok) {
			return { success: false, error: licenseRes.error };
		}

		const lic = licenseRes.license;
		const nowIso = new Date().toISOString();
		const record: LicenseRecord = {
			uid: params.uid,
			installId,
			installApiToken: typeof data?.install_api_token === "string" ? data.install_api_token : undefined,
			licenseKey: trimmedKey,
			planId: lic.plan_id !== undefined && lic.plan_id !== null ? String(lic.plan_id) : undefined,
			planTitle: typeof data?.license_plan_name === "string" ? data.license_plan_name : undefined,
			pricingId: lic.pricing_id !== undefined && lic.pricing_id !== null ? String(lic.pricing_id) : undefined,
			quota: lic.quota === null ? null : typeof lic.quota === "number" ? lic.quota : undefined,
			expiration: lic.expiration === null ? null : typeof lic.expiration === "string" ? lic.expiration : undefined,
			isCancelled: Boolean(lic.is_cancelled),
			isBlockFeatures: lic.is_block_features !== undefined ? Boolean(lic.is_block_features) : true,
			activatedAt: nowIso,
			lastValidatedAt: nowIso,
			validationStatus: lic.is_cancelled ? "cancelled" : "active",
		};

		const entitlement = resolveEntitlement(record);
		if (!entitlement.isPro) {
			return {
				success: false,
				error:
					entitlement.status === "cancelled"
						? "This license has been cancelled."
						: entitlement.status === "expired"
							? "This license has expired."
							: "This license does not grant an active Pro plan for this plugin.",
			};
		}

		return { success: true, record };
	} catch (err: any) {
		return {
			success: false,
			error: err?.message || "Failed to reach Freemius licensing server.",
		};
	}
}

export async function revalidateFreemiusLicense(params: {
	record: LicenseRecord;
	nowMs?: number;
	force?: boolean;
	fetchImpl?: typeof fetch;
}): Promise<{ record: LicenseRecord; updated: boolean; inGracePeriod: boolean }> {
	const nowMs = params.nowMs ?? Date.now();
	const { record } = params;

	if (!record.installId || !record.licenseKey || !isValidInstallUid(record.uid)) {
		return { record, updated: false, inGracePeriod: false };
	}

	const lastValidatedMs = record.lastValidatedAt ? Date.parse(record.lastValidatedAt) : 0;
	if (!params.force && lastValidatedMs > 0 && nowMs - lastValidatedMs < REVALIDATION_TTL_MS) {
		return { record, updated: false, inGracePeriod: false };
	}

	const res = await fetchFreemiusInstallLicense({
		installId: record.installId,
		uid: record.uid,
		licenseKey: record.licenseKey,
		fetchImpl: params.fetchImpl,
	});

	if (res.ok) {
		const lic = res.license;
		const updatedRecord: LicenseRecord = {
			...record,
			planId: lic.plan_id !== undefined && lic.plan_id !== null ? String(lic.plan_id) : record.planId,
			pricingId: lic.pricing_id !== undefined && lic.pricing_id !== null ? String(lic.pricing_id) : record.pricingId,
			quota: lic.quota === null ? null : typeof lic.quota === "number" ? lic.quota : record.quota,
			expiration: lic.expiration === null ? null : typeof lic.expiration === "string" ? lic.expiration : record.expiration,
			isCancelled: Boolean(lic.is_cancelled),
			isBlockFeatures: lic.is_block_features !== undefined ? Boolean(lic.is_block_features) : record.isBlockFeatures,
			lastValidatedAt: new Date(nowMs).toISOString(),
			validationStatus: lic.is_cancelled ? "cancelled" : "active",
		};
		return { record: updatedRecord, updated: true, inGracePeriod: false };
	}

	// Explicit invalidation (4xx / cancelled / invalid key) NEVER receives a grace period
	if (res.explicitInvalid) {
		const revokedRecord: LicenseRecord = {
			...record,
			isCancelled: res.code === "license_cancelled" ? true : record.isCancelled,
			lastValidatedAt: new Date(nowMs).toISOString(),
			validationStatus: res.code === "license_expired" ? "expired" : "invalid",
		};
		return { record: revokedRecord, updated: true, inGracePeriod: false };
	}

	// Transient network/5xx failure: allow bounded grace period ONLY for previously validated licenses
	const withinGrace =
		record.validationStatus === "active" &&
		lastValidatedMs > 0 &&
		nowMs - lastValidatedMs <= NETWORK_GRACE_PERIOD_MS;

	return { record, updated: false, inGracePeriod: withinGrace };
}

export async function deactivateFreemiusLicenseServer(params: {
	record: LicenseRecord;
	fetchImpl?: typeof fetch;
}): Promise<{ success: true } | { success: false; error: string }> {
	const { record } = params;
	if (!record.installId || !record.licenseKey || !isValidInstallUid(record.uid)) {
		return { success: false, error: "No active Freemius installation found to deactivate." };
	}

	const fetchFn = params.fetchImpl ?? fetch;
	const deactivateUrl = `${FREEMIUS_CONFIG.apiUrl}/products/${FREEMIUS_CONFIG.productId}/licenses/deactivate.json`;

	try {
		const res = await fetchFn(deactivateUrl, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/json",
			},
			body: JSON.stringify({
				uid: record.uid,
				install_id: Number(record.installId),
				license_key: record.licenseKey,
			}),
		});

		const data = (await res.json().catch(() => null)) as Record<string, any> | null;
		if (!res.ok || data?.error) {
			const code = data?.error?.code as string | undefined;
			const msg = data?.error?.message as string | undefined;
			return { success: false, error: mapFreemiusError(code, msg, res.status) };
		}

		return { success: true };
	} catch (err: any) {
		return {
			success: false,
			error: err?.message || "Failed to reach Freemius to deactivate license.",
		};
	}
}

// ---------------------------------------------------------------------------
// DYNAMIC PRICING CATALOG TYPES & VALIDATION
// ---------------------------------------------------------------------------

export interface CatalogFeature {
	id?: string;
	title: string;
	description?: string;
	value?: string | null;
}

export interface CatalogPricingTier {
	pricingId: number;
	planId: number;
	currency: string;
	licenses: number | null; // null = unlimited sites
	monthlyPrice: number | null;
	annualPrice: number | null;
	lifetimePrice: number | null;
}

export interface CatalogPlan {
	id: number;
	name: string;
	title: string;
	description?: string | null;
	features: CatalogFeature[];
	pricing: CatalogPricingTier[];
}

export interface PricingCatalog {
	productId: string;
	fetchedAt: string;
	plans: CatalogPlan[];
}

export function validatePricingCatalog(raw: unknown, fallbackProductId = FREEMIUS_CONFIG.productId): PricingCatalog | null {
	if (!raw || typeof raw !== "object") return null;
	const obj = raw as Record<string, unknown>;
	const rawPlans = Array.isArray(obj.plans) ? obj.plans : null;
	if (!rawPlans) return null;

	const plans: CatalogPlan[] = [];
	for (const p of rawPlans) {
		if (!p || typeof p !== "object") continue;
		const planObj = p as Record<string, unknown>;
		if (planObj.is_hidden === true) continue;
		const id = Number(planObj.id);
		if (!Number.isFinite(id) || id <= 0) continue;

		const rawPricing = Array.isArray(planObj.pricing) ? planObj.pricing : [];
		const pricing: CatalogPricingTier[] = [];
		for (const tier of rawPricing) {
			if (!tier || typeof tier !== "object") continue;
			const t = tier as Record<string, unknown>;
			if (t.is_hidden === true) continue;
			const pricingId = Number(t.pricingId ?? t.id);
			if (!Number.isFinite(pricingId) || pricingId <= 0) continue;

			const toNullableNumber = (v: unknown): number | null => {
				if (v === null || v === undefined || v === "") return null;
				const n = Number(v);
				return Number.isFinite(n) && n >= 0 ? n : null;
			};

			const monthlyPrice = toNullableNumber(t.monthlyPrice ?? t.monthly_price);
			const annualPrice = toNullableNumber(t.annualPrice ?? t.annual_price);
			const lifetimePrice = toNullableNumber(t.lifetimePrice ?? t.lifetime_price);

			// Skip tiers with no purchasable billing cycles at all
			if (monthlyPrice === null && annualPrice === null && lifetimePrice === null) continue;

			const licensesRaw = t.licenses;
			const licenses =
				licensesRaw === null || licensesRaw === undefined
					? null
					: Number.isFinite(Number(licensesRaw))
						? Number(licensesRaw)
						: null;

			const currency = typeof t.currency === "string" && t.currency.trim() ? t.currency.trim().toLowerCase() : "usd";

			pricing.push({
				pricingId,
				planId: id,
				currency,
				licenses,
				monthlyPrice,
				annualPrice,
				lifetimePrice,
			});
		}

		if (pricing.length === 0) continue;

		const rawFeatures = Array.isArray(planObj.features) ? planObj.features : [];
		const features: CatalogFeature[] = [];
		for (const f of rawFeatures) {
			if (!f || typeof f !== "object") continue;
			const feat = f as Record<string, unknown>;
			const title = typeof feat.title === "string" ? feat.title.trim() : "";
			if (!title) continue;
			features.push({
				id: feat.id !== undefined ? String(feat.id) : undefined,
				title,
				description: typeof feat.description === "string" ? feat.description : undefined,
				value: feat.value === null ? null : typeof feat.value === "string" ? feat.value : undefined,
			});
		}

		plans.push({
			id,
			name: typeof planObj.name === "string" ? planObj.name : String(id),
			title: typeof planObj.title === "string" ? planObj.title : String(planObj.name || `Plan ${id}`),
			description: typeof planObj.description === "string" ? planObj.description : null,
			features,
			pricing,
		});
	}

	if (plans.length === 0) return null;

	return {
		productId: typeof obj.productId === "string" ? obj.productId : fallbackProductId,
		fetchedAt: typeof obj.fetchedAt === "string" ? obj.fetchedAt : new Date().toISOString(),
		plans,
	};
}

export function buildFreemiusCheckoutUrl(params: {
	productId?: string;
	planId: number;
	pricingId: number;
	billingCycle: "monthly" | "annual" | "lifetime";
	currency: string;
}): string {
	const productId = encodeURIComponent(params.productId || FREEMIUS_CONFIG.productId);
	const planId = encodeURIComponent(String(params.planId));
	const currency = encodeURIComponent(params.currency.toLowerCase());
	const query = new URLSearchParams({
		pricing_id: String(params.pricingId),
		billing_cycle: params.billingCycle,
	});
	return `${FREEMIUS_CONFIG.checkoutUrl}/product/${productId}/plan/${planId}/currency/${currency}/?${query.toString()}`;
}

// ---------------------------------------------------------------------------
// SHARED FEATURE ENFORCEMENT & DOWNGRADE HELPERS
// ---------------------------------------------------------------------------

export interface EnforcedBarLike {
	id?: string;
	enabled?: boolean;
	position?: string;
	attentionEffect?: string;
	actionOnClick?: string;
	countdownEnabled?: boolean;
	leadFormEnabled?: boolean;
	discountEnabled?: boolean;
	customCss?: string;
	userTargeting?: string;
	desktopOs?: string;
	desktopBrowser?: string;
	mobileOs?: string;
	mobileBrowser?: string;
	countryTargeting?: string;
	languageTargetingEnabled?: boolean;
	languageTargeting?: string[];
	targetLanguage?: string;
	pageRules?: Array<{ id: string; mode: string; rule: string; value?: string }>;
	targetPages?: string;
	targetUrls?: string;
}

export function isCouponAction(actionOnClick?: string): boolean {
	return actionOnClick === "show_coupon" || actionOnClick === "copy_code";
}

export function hasAdvancedTargeting(bar: EnforcedBarLike): boolean {
	if (bar.countryTargeting && bar.countryTargeting !== "all") return true;
	if (bar.languageTargetingEnabled) return true;
	if (bar.desktopOs && bar.desktopOs !== "all") return true;
	if (bar.desktopBrowser && bar.desktopBrowser !== "all") return true;
	if (bar.mobileOs && bar.mobileOs !== "all") return true;
	if (bar.mobileBrowser && bar.mobileBrowser !== "all") return true;
	if (bar.userTargeting && bar.userTargeting !== "all") return true;
	if (bar.targetPages && bar.targetPages !== "all") return true;
	if (bar.targetUrls && bar.targetUrls.trim().length > 0) return true;
	if (Array.isArray(bar.pageRules) && bar.pageRules.some((r) => r && r.rule && r.rule !== "select_rule" && r.rule !== "all")) {
		return true;
	}
	return false;
}

export function validateBarForEntitlement(
	bar: EnforcedBarLike,
	entitlement: SafeLicenseStatus
): { allowed: boolean; violations: string[] } {
	const violations: string[] = [];

	if (bar.countdownEnabled && !isFeatureAllowed("countdown_timer", entitlement)) {
		violations.push("Countdown Timers");
	}
	if (bar.leadFormEnabled && !isFeatureAllowed("lead_form", entitlement)) {
		violations.push("Contact Lead Forms");
	}
	if ((bar.discountEnabled || isCouponAction(bar.actionOnClick)) && !isFeatureAllowed("coupon_discount", entitlement)) {
		violations.push("Coupon & Discount Codes");
	}
	if (bar.attentionEffect && bar.attentionEffect !== "none" && !isFeatureAllowed("attention_effects", entitlement)) {
		violations.push("Attention Animations");
	}
	if (bar.customCss && bar.customCss.trim().length > 0 && !isFeatureAllowed("custom_css", entitlement)) {
		violations.push("Custom CSS");
	}
	if (hasAdvancedTargeting(bar) && !isFeatureAllowed("advanced_targeting", entitlement)) {
		violations.push("Advanced Audience & URL Targeting");
	}

	return { allowed: violations.length === 0, violations };
}

/**
 * Strips unauthorized Pro fields for runtime execution/rendering without
 * erasing the customer's saved configuration on disk.
 */
export function sanitizeBarForEntitlement<T extends EnforcedBarLike>(
	bar: T,
	entitlement: SafeLicenseStatus
): T {
	const copy: T = { ...bar };

	if (!isFeatureAllowed("countdown_timer", entitlement)) {
		copy.countdownEnabled = false;
	}
	if (!isFeatureAllowed("lead_form", entitlement)) {
		copy.leadFormEnabled = false;
	}
	if (!isFeatureAllowed("coupon_discount", entitlement)) {
		copy.discountEnabled = false;
		if (isCouponAction(copy.actionOnClick)) {
			copy.actionOnClick = "close";
		}
	}
	if (!isFeatureAllowed("attention_effects", entitlement)) {
		copy.attentionEffect = "none";
	}
	if (!isFeatureAllowed("custom_css", entitlement)) {
		copy.customCss = "";
	}
	if (!isFeatureAllowed("advanced_targeting", entitlement)) {
		copy.countryTargeting = "all";
		copy.languageTargetingEnabled = false;
		copy.languageTargeting = [];
		copy.desktopOs = "all";
		copy.desktopBrowser = "all";
		copy.mobileOs = "all";
		copy.mobileBrowser = "all";
		copy.userTargeting = "all";
		copy.targetPages = "all";
		copy.targetUrls = "";
		copy.pageRules = [];
	}

	return copy;
}

/**
 * Deterministically selects which active bars may render under the current entitlement.
 * Selection rule when `unlimited_bars` is not granted (Free tier):
 *   - Keep at most ONE active bar across the entire site, regardless of position:
 *     the first bar in the saved list with `enabled === true`.
 *   - All other bars remain preserved in storage for later reactivation.
 */
export function selectActiveBarsForEntitlement<T extends EnforcedBarLike>(
	bars: T[],
	entitlement: SafeLicenseStatus
): T[] {
	const enabledBars = bars.filter((b) => Boolean(b && b.enabled));
	if (enabledBars.length === 0) return [];
	const selected = isFeatureAllowed("unlimited_bars", entitlement)
		? enabledBars
		: enabledBars.slice(0, 1);
	return selected.map((b) => sanitizeBarForEntitlement(b, entitlement));
}
