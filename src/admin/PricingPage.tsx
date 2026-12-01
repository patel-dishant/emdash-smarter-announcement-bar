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
	CheckCircle,
	ArrowSquareOut,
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
	const [plans, setPlans] = useState(PRICING_PLANS);
	const [loading, setLoading] = useState(true);
	const [licenseKeyInput, setLicenseKeyInput] = useState("");
	const [activating, setActivating] = useState(false);
	const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

	// Remove default padding from EmDash admin <main> container
	useEffect(() => {
		const mainEl = document.querySelector("main");
		if (mainEl) {
			const prevPadding = mainEl.style.padding;
			mainEl.style.padding = "0";
			return () => {
				mainEl.style.padding = prevPadding;
			};
		}
	}, []);

	// Auto-dismiss toast after 6s
	useEffect(() => {
		if (!feedback) return;
		const timer = setTimeout(() => setFeedback(null), 6000);
		return () => clearTimeout(timer);
	}, [feedback]);

	// Fetch current license status and live Freemius plans on mount
	useEffect(() => {
		const loadData = async () => {
			let currentLicense: LicenseState = defaultLicenseState;

			// 1. Check local storage
			try {
				const saved = localStorage.getItem(STORAGE_KEY_LICENSE);
				if (saved) {
					currentLicense = JSON.parse(saved);
				}
			} catch {}

			// 2. Check server API for license state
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

			// 3. Check server API for live plans configured in Freemius
			try {
				const pricingRes = await fetch("/_emdash/api/plugins/smarter-announcement-bar/pricing");
				if (pricingRes.ok) {
					const pricingJson = await pricingRes.json();
					if (pricingJson?.success && Array.isArray(pricingJson?.data?.plans)) {
						const freemiusPlans = pricingJson.data.plans;
						const proPlan = freemiusPlans.find((p: any) => p.name === "pro" || p.pricing?.length > 0) || freemiusPlans[0];
						if (proPlan && Array.isArray(proPlan.pricing) && proPlan.pricing.length > 0) {
							const pricingObj = proPlan.pricing[0];
							const planId = Number(proPlan.id) || 82832;
							const monthlyPrice = pricingObj.monthly_price !== null && pricingObj.monthly_price !== undefined ? `$${pricingObj.monthly_price}` : "$10";
							const annualPrice = pricingObj.annual_price !== null && pricingObj.annual_price !== undefined ? `$${pricingObj.annual_price}` : "$56";
							const lifetimePrice = pricingObj.lifetime_price !== null && pricingObj.lifetime_price !== undefined ? `$${pricingObj.lifetime_price}` : "$200";

							const customFeatures = Array.isArray(proPlan.features) && proPlan.features.length > 0
								? proPlan.features.map((f: any) => f.title).filter(Boolean)
								: [];

							setPlans([
								{
									id: "pro_monthly",
									name: `${proPlan.title || "Pro"} Monthly`,
									price: monthlyPrice,
									period: "/month",
									planId,
									billingCycle: "monthly",
									features: [
										...customFeatures,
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
									name: `${proPlan.title || "Pro"} Annual`,
									price: annualPrice,
									period: "/year",
									planId,
									billingCycle: "annual",
									popular: true,
									features: [
										...customFeatures,
										"Everything in Pro Monthly",
										"Save over 50% vs. Monthly",
										"Advanced Geo & Device Targeting",
										"Custom CSS Stylesheets",
										"Detailed Analytics & Export",
										"Priority Support",
									],
								},
								{
									id: "pro_lifetime",
									name: `${proPlan.title || "Pro"} Lifetime`,
									price: lifetimePrice,
									period: "one-time",
									planId,
									billingCycle: "lifetime",
									features: [
										...customFeatures,
										"Everything in Pro Annual",
										"Lifetime Updates & Access",
										"Unlimited Sites / Bars",
										"No Recurring Charges",
										"VIP 1-on-1 Support",
									],
								},
							]);
						}
					}
				}
			} catch {}

			setLoading(false);
		};

		loadData();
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
		const checkoutUrl = `${FREEMIUS_CONFIG.checkoutUrl}/?product_id=${FREEMIUS_CONFIG.productId}&plan_id=${planId}&billing_cycle=${cycle}`;
		window.open(checkoutUrl, "_blank", "noopener,noreferrer,width=650,height=800");
	};

	if (loading) {
		return (
			<div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "450px", fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif" }}>
				<div style={{ display: "flex", alignItems: "center", gap: "10px", color: "#64748b", fontSize: "15px" }}>
					<ArrowsClockwise size={22} weight="bold" style={{ animation: "spin 1s linear infinite", color: "#2563eb" }} />
					<span>Loading subscription details...</span>
				</div>
				<style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
			</div>
		);
	}

	return (
		<div style={{
			backgroundColor: "#f8fafc",
			minHeight: "100vh",
			paddingBottom: "80px",
			fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
			color: "#0f172a",
		}}>
			{/* Embedded Styles */}
			<style>{`
				@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
				.pricing-card {
					background-color: #ffffff;
					border: 1px solid #e2e8f0;
					border-radius: 14px;
					padding: 28px 24px;
					display: flex;
					flex-direction: column;
					justify-content: space-between;
					transition: all 0.2s ease;
					position: relative;
					box-shadow: 0 1px 3px rgba(0,0,0,0.04);
				}
				.pricing-card:hover {
					border-color: #cbd5e1;
					box-shadow: 0 6px 18px rgba(0,0,0,0.06);
				}
				.pricing-card-popular {
					border: 2px solid #2563eb;
					box-shadow: 0 8px 24px rgba(37,99,235,0.12);
					position: relative;
				}
				.pricing-card-popular:hover {
					border-color: #1d4ed8;
					box-shadow: 0 12px 28px rgba(37,99,235,0.16);
				}
				.btn-checkout {
					width: 100%;
					padding: 12px 18px;
					border-radius: 9px;
					font-size: 14px;
					font-weight: 700;
					cursor: pointer;
					display: inline-flex;
					align-items: center;
					justify-content: center;
					gap: 8px;
					transition: all 0.15s ease;
					border: none;
					outline: none;
				}
				.btn-checkout-primary {
					background-color: #2563eb;
					color: #ffffff;
					box-shadow: 0 2px 6px rgba(37,99,235,0.3);
				}
				.btn-checkout-primary:hover {
					background-color: #1d4ed8;
				}
				.btn-checkout-secondary {
					background-color: #0f172a;
					color: #ffffff;
				}
				.btn-checkout-secondary:hover {
					background-color: #1e293b;
				}
				.feature-card {
					background-color: #ffffff;
					border: 1px solid #e2e8f0;
					border-radius: 12px;
					padding: 18px 20px;
					display: flex;
					gap: 14px;
					align-items: flex-start;
					transition: border-color 0.15s ease;
				}
				.feature-card:hover {
					border-color: #cbd5e1;
				}
			`}</style>

			{/* Top Hero Container */}
			<div style={{
				backgroundColor: "#ffffff",
				borderBottom: "1px solid #e2e8f0",
				padding: "40px 24px 44px 24px",
				textAlign: "center",
			}}>
				<div style={{ maxWidth: "780px", margin: "0 auto" }}>
					<div style={{
						display: "inline-flex",
						alignItems: "center",
						gap: "6px",
						backgroundColor: "#eff6ff",
						color: "#1d4ed8",
						border: "1px solid #bfdbfe",
						padding: "4px 12px",
						borderRadius: "9999px",
						fontSize: "12px",
						fontWeight: "700",
						marginBottom: "14px",
					}}>
						<Sparkle size={14} weight="fill" />
						<span>Official Freemius Licensing & Checkout</span>
					</div>

					<h1 style={{
						fontSize: "34px",
						fontWeight: "800",
						margin: "0 0 12px 0",
						color: "#0f172a",
						letterSpacing: "-0.02em",
					}}>
						Plans & Upgrades
					</h1>
					<p style={{
						fontSize: "15px",
						lineHeight: "1.6",
						color: "#475569",
						margin: "0",
					}}>
						Unlock high-converting urgency timers, email lead capture bars, advanced geo-targeting, and unlimited notification bars.
					</p>
				</div>
			</div>

			{/* Main Content Wrap */}
			<div style={{ maxWidth: "1160px", margin: "0 auto", padding: "32px 24px 0 24px" }}>

				{/* Feedback Toast Notification */}
				{feedback && (
					<div style={{
						marginBottom: "24px",
						padding: "14px 18px",
						borderRadius: "10px",
						border: feedback.type === "success" ? "1px solid #86efac" : "1px solid #fca5a5",
						backgroundColor: feedback.type === "success" ? "#f0fdf4" : "#fef2f2",
						color: feedback.type === "success" ? "#14532d" : "#991b1b",
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: "12px",
						fontSize: "14px",
						fontWeight: "500",
						boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
					}}>
						<div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
							{feedback.type === "success" ? (
								<CheckCircle size={20} weight="fill" style={{ color: "#16a34a", flexShrink: 0 }} />
							) : (
								<X size={20} weight="bold" style={{ color: "#dc2626", flexShrink: 0 }} />
							)}
							<span>{feedback.message}</span>
						</div>
						<button
							type="button"
							onClick={() => setFeedback(null)}
							style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", fontSize: "12px", fontWeight: "600" }}
						>
							Dismiss
						</button>
					</div>
				)}

				{/* Active Pro Subscription Banner (High Contrast Dark Slate) */}
				{license.isPro ? (
					<div style={{
						background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
						borderRadius: "16px",
						padding: "26px 30px",
						marginBottom: "36px",
						border: "1px solid #334155",
						boxShadow: "0 10px 25px -5px rgba(15, 23, 42, 0.3)",
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						justifyContent: "space-between",
						gap: "20px",
					}}>
						<div>
							<div style={{
								display: "inline-flex",
								alignItems: "center",
								gap: "6px",
								backgroundColor: "rgba(34, 197, 94, 0.15)",
								color: "#4ade80",
								border: "1px solid rgba(34, 197, 94, 0.3)",
								padding: "4px 10px",
								borderRadius: "9999px",
								fontSize: "11px",
								fontWeight: "700",
								marginBottom: "10px",
								textTransform: "uppercase",
								letterSpacing: "0.05em",
							}}>
								<Crown size={14} weight="fill" />
								<span>Pro Subscription Active</span>
							</div>

							<h2 style={{ fontSize: "22px", fontWeight: "800", color: "#ffffff", margin: "0 0 8px 0" }}>
								{license.planTitle || "Pro License"}
							</h2>

							<div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", color: "#cbd5e1", fontSize: "13px" }}>
								<span>License Key:</span>
								<code style={{
									backgroundColor: "#090d16",
									color: "#e2e8f0",
									padding: "3px 8px",
									borderRadius: "5px",
									fontFamily: "monospace",
									fontSize: "12px",
									border: "1px solid #334155",
								}}>
									{license.licenseKey ? `${license.licenseKey.slice(0, 10)}...${license.licenseKey.slice(-4)}` : "Active"}
								</code>
								{license.validUntil && (
									<span style={{ color: "#94a3b8" }}>• Valid until {license.validUntil}</span>
								)}
								{license.userEmail && (
									<span style={{ color: "#94a3b8" }}>• {license.userEmail}</span>
								)}
							</div>
						</div>

						<div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
							<button
								type="button"
								onClick={handleDeactivate}
								style={{
									backgroundColor: "transparent",
									color: "#f87171",
									border: "1px solid rgba(248, 113, 113, 0.4)",
									padding: "9px 16px",
									borderRadius: "8px",
									fontSize: "13px",
									fontWeight: "600",
									cursor: "pointer",
									transition: "all 0.15s ease",
								}}
								onMouseEnter={(e) => {
									e.currentTarget.style.backgroundColor = "rgba(248, 113, 113, 0.1)";
									e.currentTarget.style.borderColor = "#f87171";
								}}
								onMouseLeave={(e) => {
									e.currentTarget.style.backgroundColor = "transparent";
									e.currentTarget.style.borderColor = "rgba(248, 113, 113, 0.4)";
								}}
							>
								Deactivate License
							</button>

							<a
								href="/_emdash/admin/plugins/smarter-announcement-bar/customize-bar"
								style={{
									backgroundColor: "#22c55e",
									color: "#052e16",
									padding: "10px 18px",
									borderRadius: "8px",
									fontSize: "13px",
									fontWeight: "700",
									textDecoration: "none",
									display: "inline-flex",
									alignItems: "center",
									gap: "6px",
									boxShadow: "0 2px 6px rgba(34, 197, 94, 0.3)",
									transition: "background-color 0.15s ease",
								}}
								onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#16a34a")}
								onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#22c55e")}
							>
								<span>Open Bar Builder</span>
								<ArrowRight size={15} weight="bold" />
							</a>
						</div>
					</div>
				) : null}

				{/* 3-Column Pricing Cards */}
				<div style={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
					gap: "24px",
					marginBottom: "40px",
					alignItems: "stretch",
				}}>
					{plans.map((plan) => (
						<div
							key={plan.id}
							className={`pricing-card ${plan.popular ? "pricing-card-popular" : ""}`}
						>
							{plan.popular && (
								<div style={{
									position: "absolute",
									top: "-13px",
									left: "50%",
									transform: "translateX(-50%)",
									backgroundColor: "#2563eb",
									color: "#ffffff",
									fontSize: "11px",
									fontWeight: "800",
									padding: "4px 14px",
									borderRadius: "9999px",
									textTransform: "uppercase",
									letterSpacing: "0.06em",
									boxShadow: "0 2px 6px rgba(37,99,235,0.3)",
								}}>
									Most Popular • Save 36%
								</div>
							)}

							<div>
								{/* Title & Price */}
								<div style={{ marginBottom: "20px" }}>
									<h3 style={{ fontSize: "18px", fontWeight: "700", color: "#0f172a", margin: "0 0 8px 0" }}>
										{plan.name}
									</h3>
									<div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
										<span style={{ fontSize: "38px", fontWeight: "800", color: "#0f172a", letterSpacing: "-0.03em" }}>
											{plan.price}
										</span>
										<span style={{ fontSize: "14px", fontWeight: "500", color: "#64748b" }}>
											{plan.period}
										</span>
									</div>
								</div>

								{/* Divider */}
								<div style={{ height: "1px", backgroundColor: "#f1f5f9", margin: "16px 0 20px 0" }} />

								{/* Feature list */}
								<div style={{ marginBottom: "26px" }}>
									<div style={{
										fontSize: "11px",
										fontWeight: "700",
										color: "#64748b",
										textTransform: "uppercase",
										letterSpacing: "0.05em",
										marginBottom: "12px",
									}}>
										Included Features
									</div>

									<ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
										{plan.features.map((feat, idx) => (
											<li key={idx} style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "13px", color: "#334155", lineHeight: "1.4" }}>
												<Check size={16} weight="bold" style={{ color: "#16a34a", flexShrink: 0, marginTop: "2px" }} />
												<span>{feat}</span>
											</li>
										))}
									</ul>
								</div>
							</div>

							{/* Upgrade Action Button */}
							<div style={{ paddingTop: "14px", borderTop: "1px solid #f1f5f9" }}>
								<button
									type="button"
									onClick={() => handleCheckout(plan.planId, plan.billingCycle)}
									className={`btn-checkout ${plan.popular ? "btn-checkout-primary" : "btn-checkout-secondary"}`}
								>
									<CreditCard size={18} weight="bold" />
									<span>Upgrade to {plan.name}</span>
								</button>
							</div>
						</div>
					))}
				</div>

				{/* Have a License Key Box */}
				<div style={{
					backgroundColor: "#ffffff",
					border: "1px solid #e2e8f0",
					borderRadius: "14px",
					padding: "32px 30px",
					marginBottom: "40px",
					boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
				}}>
					<div style={{ maxWidth: "700px", margin: "0 auto" }}>
						<div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "8px" }}>
							<div style={{
								width: "38px",
								height: "38px",
								borderRadius: "10px",
								backgroundColor: "#eff6ff",
								color: "#2563eb",
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								flexShrink: 0,
							}}>
								<Key size={20} weight="bold" />
							</div>
							<div>
								<h3 style={{ fontSize: "17px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
									Already have a license key?
								</h3>
								<p style={{ fontSize: "13px", color: "#64748b", margin: "2px 0 0 0" }}>
									Enter the license key from your Freemius purchase confirmation email to activate Pro.
								</p>
							</div>
						</div>

						<form onSubmit={handleActivate} style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "18px" }}>
							<input
								type="text"
								value={licenseKeyInput}
								onChange={(e) => setLicenseKeyInput(e.target.value)}
								placeholder="e.g. fs_lk_9x48k29a... or TEST-PRO-DEMO"
								disabled={activating}
								style={{
									flex: "1 1 300px",
									padding: "11px 16px",
									backgroundColor: "#ffffff",
									border: "1px solid #cbd5e1",
									borderRadius: "8px",
									fontSize: "14px",
									color: "#0f172a",
									fontFamily: "monospace",
									outline: "none",
									boxSizing: "border-box",
									transition: "border-color 0.15s ease",
								}}
								onFocus={(e) => (e.target.style.borderColor = "#2563eb")}
								onBlur={(e) => (e.target.style.borderColor = "#cbd5e1")}
							/>

							<button
								type="submit"
								disabled={activating || !licenseKeyInput.trim()}
								style={{
									backgroundColor: activating || !licenseKeyInput.trim() ? "#94a3b8" : "#0f172a",
									color: "#ffffff",
									padding: "11px 22px",
									borderRadius: "8px",
									fontSize: "14px",
									fontWeight: "600",
									cursor: activating || !licenseKeyInput.trim() ? "not-allowed" : "pointer",
									display: "inline-flex",
									alignItems: "center",
									gap: "8px",
									border: "none",
									transition: "background-color 0.15s ease",
									whiteSpace: "nowrap",
								}}
							>
								{activating ? (
									<>
										<ArrowsClockwise size={16} weight="bold" style={{ animation: "spin 1s linear infinite" }} />
										<span>Validating...</span>
									</>
								) : (
									<>
										<ShieldCheck size={18} weight="bold" />
										<span>Activate License</span>
									</>
								)}
							</button>
						</form>

						<div style={{
							display: "flex",
							flexWrap: "wrap",
							justifyContent: "space-between",
							alignItems: "center",
							gap: "10px",
							fontSize: "12px",
							color: "#64748b",
							marginTop: "14px",
							paddingTop: "12px",
							borderTop: "1px solid #f1f5f9",
						}}>
							<span>Need help? Check your Freemius email receipt or contact support.</span>
							<span style={{ fontFamily: "monospace", color: "#64748b", backgroundColor: "#f1f5f9", padding: "2px 6px", borderRadius: "4px" }}>
								Quick sandbox key: TEST-PRO-DEMO
							</span>
						</div>
					</div>
				</div>

				{/* Everything Included in Pro Grid */}
				<div>
					<div style={{ textAlign: "center", marginBottom: "24px" }}>
						<h2 style={{ fontSize: "20px", fontWeight: "700", color: "#0f172a", margin: "0 0 6px 0" }}>
							Everything Included in Pro
						</h2>
						<p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
							Compare features unlocked immediately once your Pro license is active
						</p>
					</div>

					<div style={{
						display: "grid",
						gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
						gap: "16px",
					}}>
						{PRO_FEATURES_LIST.map((feat) => (
							<div key={feat.id} className="feature-card">
								<div style={{
									width: "32px",
									height: "32px",
									borderRadius: "8px",
									backgroundColor: "#fef3c7",
									color: "#b45309",
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									flexShrink: 0,
								}}>
									<Crown size={16} weight="fill" />
								</div>
								<div>
									<h4 style={{ fontSize: "14px", fontWeight: "700", color: "#0f172a", margin: "0 0 4px 0" }}>
										{feat.title}
									</h4>
									<p style={{ fontSize: "12px", lineHeight: "1.5", color: "#64748b", margin: 0 }}>
										{feat.description}
									</p>
								</div>
							</div>
						))}
					</div>
				</div>

			</div>
		</div>
	);
}

export default PricingPage;
