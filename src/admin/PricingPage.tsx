import React, { useState, useEffect } from "react";
import {
	Check,
	Crown,
	Sparkle,
	Lightning,
	Lock,
	Key,
	CreditCard,
	ArrowsClockwise,
	ShieldCheck,
	ArrowRight,
	X,
} from "@phosphor-icons/react";
import {
	FREEMIUS_CONFIG,
	PRICING_PLANS,
	PRO_FEATURES_LIST,
	activateFreemiusLicense,
	type LicenseState,
	defaultLicenseState,
} from "../licensing";

const STORAGE_KEY_LICENSE = "emdash_smarter_bar_license";

export function PricingPage() {
	const [license, setLicense] = useState<LicenseState>(defaultLicenseState);
	const [loading, setLoading] = useState(true);
	const [licenseKeyInput, setLicenseKeyInput] = useState("");
	const [activating, setActivating] = useState(false);
	const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

	// Fetch current license status from API or local storage
	useEffect(() => {
		const loadLicense = async () => {
			let currentLicense: LicenseState = defaultLicenseState;

			// 1. Check local storage
			try {
				const saved = localStorage.getItem(STORAGE_KEY_LICENSE);
				if (saved) {
					currentLicense = JSON.parse(saved);
				}
			} catch {}

			// 2. Check server API
			try {
				const res = await fetch("/_emdash/api/plugins/smarter-announcement-bar/license");
				if (res.ok) {
					const json = await res.json();
					if (json && json.license) {
						currentLicense = json.license;
						localStorage.setItem(STORAGE_KEY_LICENSE, JSON.stringify(currentLicense));
					}
				}
			} catch {}

			setLicense(currentLicense);
			setLoading(false);
		};

		loadLicense();
	}, []);

	const saveLicenseState = async (newLicense: LicenseState) => {
		setLicense(newLicense);
		try {
			localStorage.setItem(STORAGE_KEY_LICENSE, JSON.stringify(newLicense));
		} catch {}

		// Sync with server API
		try {
			await fetch("/_emdash/api/plugins/smarter-announcement-bar/license", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ license: newLicense }),
			});
		} catch {}
	};

	const handleActivate = async (e: React.FormEvent) => {
		e.preventDefault();
		const key = licenseKeyInput.trim();
		if (!key) {
			setFeedback({ type: "error", message: "Please enter your Freemius license key." });
			return;
		}

		setActivating(true);
		setFeedback(null);

		const result = await activateFreemiusLicense(key, window.location.origin);

		setActivating(false);

		if (result.success && result.license) {
			await saveLicenseState(result.license);
			setFeedback({
				type: "success",
				message: `License activated successfully! Enjoy ${result.license.planTitle || "Pro"} features.`,
			});
			setLicenseKeyInput("");
		} else {
			setFeedback({
				type: "error",
				message: result.error || "License activation failed. Please check your key and try again.",
			});
		}
	};

	const handleDeactivate = async () => {
		if (!confirm("Are you sure you want to deactivate your Pro license on this site?")) {
			return;
		}

		const resetState: LicenseState = { isPro: false };
		await saveLicenseState(resetState);
		setFeedback({
			type: "success",
			message: "License deactivated. The plugin is now in Free mode.",
		});
	};

	const handleCheckout = (planId: number, cycle: string) => {
		// Construct direct Freemius checkout link
		const checkoutUrl = `${FREEMIUS_CONFIG.checkoutUrl}/?product_id=${FREEMIUS_CONFIG.productId}&plan_id=${planId}&billing_cycle=${cycle}`;
		window.open(checkoutUrl, "_blank", "noopener,noreferrer,width=600,height=750");
	};

	if (loading) {
		return (
			<div className="p-8 flex items-center justify-center min-h-[400px]">
				<div className="flex items-center gap-3 text-neutral-500">
					<ArrowsClockwise className="w-5 h-5 animate-spin text-lime-600" />
					<span>Loading subscription details...</span>
				</div>
			</div>
		);
	}

	return (
		<div className="max-w-6xl mx-auto px-4 py-8 space-y-8 font-sans">
			{/* Page Header */}
			<div className="text-center max-w-2xl mx-auto space-y-3">
				<div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-lime-100 text-lime-800 border border-lime-200">
					<Sparkle className="w-3.5 h-3.5" />
					<span>Powered by Freemius Licensing & Payments</span>
				</div>
				<h1 className="text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
					Plans & Pricing
				</h1>
				<p className="text-base text-neutral-600">
					Unlock high-converting urgency timers, email lead capture bars, geo-targeting, and unlimited notification bars.
				</p>
			</div>

			{/* Feedback Toast / Alert */}
			{feedback && (
				<div
					className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
						feedback.type === "success"
							? "bg-emerald-50 border-emerald-200 text-emerald-900"
							: "bg-red-50 border-red-200 text-red-900"
					}`}
				>
					<div className="flex items-center gap-2 text-sm font-medium">
						{feedback.type === "success" ? (
							<Check className="w-5 h-5 text-emerald-600 flex-shrink-0" />
						) : (
							<X className="w-5 h-5 text-red-600 flex-shrink-0" />
						)}
						<span>{feedback.message}</span>
					</div>
					<button
						type="button"
						onClick={() => setFeedback(null)}
						className="text-neutral-400 hover:text-neutral-600 text-xs"
					>
						Dismiss
					</button>
				</div>
			)}

			{/* Active License Banner (if Pro) */}
			{license.isPro ? (
				<div className="p-6 bg-gradient-to-r from-neutral-900 via-neutral-800 to-neutral-900 text-white rounded-2xl shadow-xl border border-neutral-700 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
					<div className="space-y-2">
						<div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-lime-500/20 text-lime-400 text-xs font-bold border border-lime-500/30">
							<Crown className="w-4 h-4 text-lime-400" />
							<span>Active Pro Subscription</span>
						</div>
						<h2 className="text-xl font-bold text-white">
							{license.planTitle || "Pro Annual"}
						</h2>
						<p className="text-sm text-neutral-300">
							License Key: <code className="bg-neutral-800 px-2 py-0.5 rounded text-neutral-200 text-xs">{license.licenseKey ? `${license.licenseKey.slice(0, 10)}...${license.licenseKey.slice(-4)}` : "Active"}</code>
							{license.validUntil && <span> • Valid until {license.validUntil}</span>}
							{license.userEmail && <span> • Registered to {license.userEmail}</span>}
						</p>
					</div>
					<div className="flex items-center gap-3">
						<button
							type="button"
							onClick={handleDeactivate}
							className="px-4 py-2 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-600 rounded-lg transition"
						>
							Deactivate License
						</button>
						<a
							href="/_emdash/admin/plugins/smarter-announcement-bar/customize-bar"
							className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-black bg-lime-400 hover:bg-lime-300 rounded-lg transition shadow-md"
						>
							<span>Open Bar Builder</span>
							<ArrowRight className="w-3.5 h-3.5" />
						</a>
					</div>
				</div>
			) : null}

			{/* Pricing Grid */}
			<div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
				{PRICING_PLANS.map((plan) => (
					<div
						key={plan.id}
						className={`relative rounded-2xl p-6 bg-white border flex flex-col justify-between transition-all duration-200 ${
							plan.popular
								? "border-lime-500 ring-2 ring-lime-500/20 shadow-xl"
								: "border-neutral-200 hover:border-neutral-300 shadow-sm"
						}`}
					>
						{plan.popular && (
							<div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-lime-500 text-black text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider shadow-sm">
								Most Popular
							</div>
						)}

						<div className="space-y-4">
							<div className="space-y-1">
								<h3 className="text-lg font-bold text-neutral-900">{plan.name}</h3>
								<div className="flex items-baseline gap-1">
									<span className="text-4xl font-extrabold text-neutral-900">{plan.price}</span>
									<span className="text-sm font-medium text-neutral-500">{plan.period}</span>
								</div>
							</div>

							<div className="border-t border-neutral-100 pt-4">
								<p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">
									Included Features
								</p>
								<ul className="space-y-2.5 text-sm text-neutral-700">
									{plan.features.map((feat, idx) => (
										<li key={idx} className="flex items-start gap-2.5">
											<Check className="w-4 h-4 text-lime-600 flex-shrink-0 mt-0.5" />
											<span className="text-xs leading-relaxed">{feat}</span>
										</li>
									))}
								</ul>
							</div>
						</div>

						<div className="pt-6 mt-6 border-t border-neutral-100">
							<button
								type="button"
								onClick={() => handleCheckout(plan.planId, plan.billingCycle)}
								className={`w-full py-2.5 px-4 rounded-xl text-sm font-bold transition flex items-center justify-center gap-2 shadow-sm ${
									plan.popular
										? "bg-lime-500 hover:bg-lime-400 text-black shadow-lime-500/25"
										: "bg-neutral-900 hover:bg-neutral-800 text-white"
								}`}
							>
								<CreditCard className="w-4 h-4" />
								<span>Upgrade to {plan.name}</span>
							</button>
						</div>
					</div>
				))}
			</div>

			{/* Manual License Key Activation Box */}
			<div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-6 sm:p-8">
				<div className="max-w-2xl mx-auto space-y-4">
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 rounded-xl bg-lime-100 text-lime-800 flex items-center justify-center flex-shrink-0">
							<Key className="w-5 h-5" />
						</div>
						<div>
							<h3 className="text-base font-bold text-neutral-900">
								Already have a license key?
							</h3>
							<p className="text-xs text-neutral-500">
								Enter the license key received in your Freemius purchase confirmation email.
							</p>
						</div>
					</div>

					<form onSubmit={handleActivate} className="flex flex-col sm:flex-row gap-3 pt-2">
						<input
							type="text"
							value={licenseKeyInput}
							onChange={(e) => setLicenseKeyInput(e.target.value)}
							placeholder="e.g. fs_lk_9x48k29a... or TEST-PRO-12345"
							disabled={activating}
							className="flex-1 px-4 py-2.5 bg-white border border-neutral-300 rounded-xl text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-lime-500 focus:border-transparent font-mono placeholder:font-sans placeholder:text-neutral-400"
						/>
						<button
							type="submit"
							disabled={activating || !licenseKeyInput.trim()}
							className="px-6 py-2.5 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl transition flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
						>
							{activating ? (
								<>
									<ArrowsClockwise className="w-4 h-4 animate-spin text-lime-400" />
									<span>Activating...</span>
								</>
							) : (
								<>
									<ShieldCheck className="w-4 h-4" />
									<span>Activate License</span>
								</>
							)}
						</button>
					</form>

					<div className="flex items-center justify-between text-xs text-neutral-400 pt-2 border-t border-neutral-200">
						<span>Need help? Contact support or check your Freemius receipt.</span>
						<span className="font-mono text-[11px] text-neutral-400">Sandbox test key: TEST-PRO-DEMO</span>
					</div>
				</div>
			</div>

			{/* Pro Features Showcase */}
			<div className="pt-6 space-y-4">
				<div className="text-center space-y-1">
					<h2 className="text-xl font-bold text-neutral-900">Everything Included in Pro</h2>
					<p className="text-xs text-neutral-500">Compare what unlocks once you activate your license</p>
				</div>

				<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-2">
					{PRO_FEATURES_LIST.map((feat) => (
						<div key={feat.id} className="p-4 rounded-xl bg-white border border-neutral-200 space-y-2">
							<div className="w-7 h-7 rounded-lg bg-lime-50 text-lime-700 flex items-center justify-center">
								<Crown className="w-4 h-4" />
							</div>
							<h4 className="text-sm font-bold text-neutral-900">{feat.title}</h4>
							<p className="text-xs text-neutral-500 leading-relaxed">{feat.description}</p>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

export default PricingPage;
