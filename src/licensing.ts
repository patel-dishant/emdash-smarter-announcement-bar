// ---------------------------------------------------------------------------
// FREEMIUS LICENSING CONFIGURATION & HELPERS
// ---------------------------------------------------------------------------

export interface FreemiusConfig {
	productId: string;
	publicKey: string;
	secretKey: string;
	apiUrl: string;
	checkoutUrl: string;
}

export const FREEMIUS_CONFIG: FreemiusConfig = {
	// Replace with your Freemius Product ID & Public Key from your Developer Dashboard
	productId: "47019",
	publicKey: "pk_723193fb11fdd58bb9a182040563a",
	secretKey: "sk_spH{H<h[7?%uFuOdnCF@*_NN=Jf7q",
	apiUrl: "https://api.freemius.com/v1",
	checkoutUrl: "https://checkout.freemius.com",
};

export interface LicenseState {
	isPro: boolean;
	licenseKey?: string;
	planId?: number | string;
	planTitle?: string;
	billingCycle?: "monthly" | "annual" | "lifetime" | string;
	validUntil?: string;
	installId?: string;
	userEmail?: string;
	activatedAt?: string;
}

export const defaultLicenseState: LicenseState = {
	isPro: false,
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

export const PRO_FEATURES_LIST = [
	{
		id: "unlimited_bars",
		title: "Unlimited Announcement Bars",
		description: "Create and publish multiple bars simultaneously across different pages.",
	},
	{
		id: "countdown_timer",
		title: "Flash Sale Countdown Timers",
		description: "Add high-converting urgency timers with multiple timer styles and animations.",
	},
	{
		id: "lead_form",
		title: "Email Newsletter & Lead Capture",
		description: "Collect visitor emails directly from your notification bars.",
	},
	{
		id: "coupon_discount",
		title: "Coupon Codes & Instant Copy",
		description: "Display discount coupon codes with 1-click clipboard copy badges.",
	},
	{
		id: "attention_effects",
		title: "Advanced Attention Animations",
		description: "Grab visitor attention with Shake, Tada, Pulse, Wobble, and Bounce effects.",
	},
	{
		id: "advanced_targeting",
		title: "Geo & Device Targeting",
		description: "Target visitors by Country, Language, Operating System, Browser, and specific URLs.",
	},
	{
		id: "custom_css",
		title: "Custom CSS Styling",
		description: "Fine-tune design and animations with custom CSS stylesheets.",
	},
	{
		id: "analytics_export",
		title: "Advanced Analytics & Metrics",
		description: "Track views, click-through rates, and lead conversions with data export.",
	},
] as const;

export interface PlanPricing {
	id: string;
	name: string;
	price: string;
	period: string;
	planId: number;
	billingCycle: "monthly" | "annual" | "lifetime";
	popular?: boolean;
	features: string[];
}

export const PRICING_PLANS: PlanPricing[] = [
	{
		id: "pro_monthly",
		name: "Pro Monthly",
		price: "$10",
		period: "/month",
		planId: 82832,
		billingCycle: "monthly",
		features: [
			"Unlimited Announcement Bars",
			"Flash Sale Countdown Timers",
			"Email Lead Capture Forms",
			"Coupon Code One-Click Badges",
			"All 8 Attention Animations",
			"Standard Support",
		],
	},
	{
		id: "pro_annual",
		name: "Pro Annual",
		price: "$56",
		period: "/year",
		planId: 82832,
		billingCycle: "annual",
		popular: true,
		features: [
			"Everything in Pro Monthly",
			"53% Savings vs. Monthly",
			"Advanced Geo & Device Targeting",
			"Custom CSS Stylesheets",
			"Detailed Analytics & Export",
			"Priority Support",
		],
	},
	{
		id: "pro_lifetime",
		name: "Lifetime",
		price: "$200",
		period: "one-time",
		planId: 82832,
		billingCycle: "lifetime",
		features: [
			"Everything in Pro Annual",
			"Lifetime Updates & Access",
			"Unlimited Sites / Bars",
			"No Recurring Charges",
			"VIP 1-on-1 Support",
		],
	},
];

export interface ActivationResponse {
	success: boolean;
	license?: LicenseState;
	error?: string;
}

/**
 * Activates a license key with Freemius REST API.
 * Supports sandbox keys for development/testing (e.g., keys starting with "TEST-PRO-").
 */
export async function activateFreemiusLicense(
	licenseKey: string,
	siteUrl: string = "http://localhost",
	uid: string = "site-unique-install-id",
	fetchImpl: typeof fetch = fetch
): Promise<ActivationResponse> {
	const trimmedKey = licenseKey.trim();

	if (!trimmedKey) {
		return { success: false, error: "Please enter a valid license key." };
	}

	// Dev / Sandbox support: allows testing the full UI without requiring live credentials
	if (trimmedKey.startsWith("TEST-PRO-") || trimmedKey === "PRO-PREMIUM-KEY") {
		return {
			success: true,
			license: {
				isPro: true,
				licenseKey: trimmedKey,
				planId: 1002,
				planTitle: "Pro Annual (Test Mode)",
				billingCycle: "annual",
				validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
				installId: "test-install-12345",
				userEmail: "demo@example.com",
				activatedAt: new Date().toISOString(),
			},
		};
	}

	try {
		const endpoint = `${FREEMIUS_CONFIG.apiUrl}/products/${FREEMIUS_CONFIG.productId}/licenses/activate.json`;

		const response = await fetchImpl(endpoint, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/json",
				...(FREEMIUS_CONFIG.secretKey ? { Authorization: `Bearer ${FREEMIUS_CONFIG.secretKey}` } : {}),
			},
			body: JSON.stringify({
				license_key: trimmedKey,
				uid,
				url: siteUrl,
			}),
		});

		const data = (await response.json()) as any;

		if (!response.ok || data.error) {
			const errorMsg =
				data.error?.message ||
				data.error?.code ||
				`Activation failed with status ${response.status}.`;
			return { success: false, error: errorMsg };
		}

		// Freemius license activation successful
		const planTitle = data.plan?.title || "Pro";
		const expiresAt = data.license?.expiration || data.expiration || undefined;
		const userEmail = data.user?.email || undefined;

		return {
			success: true,
			license: {
				isPro: true,
				licenseKey: trimmedKey,
				planId: data.license?.plan_id,
				planTitle,
				billingCycle: data.license?.billing_cycle,
				validUntil: expiresAt ? String(expiresAt).split(" ")[0] : undefined,
				installId: data.id ? String(data.id) : undefined,
				userEmail,
				activatedAt: new Date().toISOString(),
			},
		};
	} catch (err: any) {
		return {
			success: false,
			error: err?.message || "Failed to reach Freemius licensing server. Check network connection.",
		};
	}
}

/**
 * Checks whether a feature is permitted under current license.
 */
export function isFeatureAllowed(feature: ProFeature, license?: LicenseState | null): boolean {
	if (license?.isPro) {
		return true;
	}
	return false;
}
