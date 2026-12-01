import React, { useState, useEffect, useCallback } from "react";
import {
	Check,
	Crown,
	Sparkle,
	Key,
	CreditCard,
	ArrowsClockwise,
	ShieldCheck,
	ArrowRight,
	X,
	CheckCircle,
	WarningCircle,
} from "@phosphor-icons/react";
import {
	PRO_FEATURES_LIST,
	buildFreemiusCheckoutUrl,
	validatePricingCatalog,
	type CatalogPlan,
	type CatalogPricingTier,
	type PricingCatalog,
} from "../licensing";
import { emdashApiFetch, useLicense } from "./useLicense";

type BillingCycle = "monthly" | "annual" | "lifetime";

function formatCurrencyAmount(amount: number, currency: string): string {
	if (amount === 0) {
		try {
			return new Intl.NumberFormat(undefined, {
				style: "currency",
				currency: currency.toUpperCase(),
				maximumFractionDigits: 0,
			}).format(0);
		} catch {
			return `${currency.toUpperCase()} 0`;
		}
	}
	try {
		return new Intl.NumberFormat(undefined, {
			style: "currency",
			currency: currency.toUpperCase(),
			minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
			maximumFractionDigits: 2,
		}).format(amount);
	} catch {
		return `${currency.toUpperCase()} ${amount}`;
	}
}

function formatLicensesLabel(licenses: number | null): string {
	if (licenses === null) return "Unlimited sites";
	return licenses === 1 ? "1 site" : `${licenses} sites`;
}

export function PricingPage() {
	const { license, loading: licenseLoading, isPro, activate, deactivate } = useLicense();
	const [catalog, setCatalog] = useState<PricingCatalog | null>(null);
	const [pricingLoading, setPricingLoading] = useState(true);
	const [pricingError, setPricingError] = useState<string | null>(null);
	const [selectedCurrency, setSelectedCurrency] = useState<string>("usd");
	const [selectedTierByPlan, setSelectedTierByPlan] = useState<Record<number, number>>({});

	const [licenseKeyInput, setLicenseKeyInput] = useState("");
	const [activating, setActivating] = useState(false);
	const [deactivating, setDeactivating] = useState(false);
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

	const loadPricingCatalog = useCallback(async () => {
		setPricingLoading(true);
		setPricingError(null);
		try {
			const res = await emdashApiFetch("/pricing", { method: "GET" });
			const json = await res.json().catch(() => null);
			const payload = json?.data ?? json;
			if (!res.ok || !payload?.success) {
				setCatalog(null);
				setPricingError(payload?.error || "Pricing temporarily unavailable.");
				return;
			}
			const validated = validatePricingCatalog(payload.catalog ?? payload.data);
			if (!validated) {
				setCatalog(null);
				setPricingError("Pricing temporarily unavailable.");
				return;
			}
			setCatalog(validated);

			// Initialize currency and default pricing tier selection per plan
			const allCurrencies = Array.from(
				new Set(validated.plans.flatMap((p) => p.pricing.map((t) => t.currency)))
			);
			const initialCurrency = allCurrencies.includes("usd") ? "usd" : allCurrencies[0] || "usd";
			setSelectedCurrency(initialCurrency);

			const initialTiers: Record<number, number> = {};
			for (const plan of validated.plans) {
				const matching = plan.pricing.filter((t) => t.currency === initialCurrency);
				const firstTier = matching[0] ?? plan.pricing[0];
				if (firstTier) initialTiers[plan.id] = firstTier.pricingId;
			}
			setSelectedTierByPlan(initialTiers);
		} catch {
			setCatalog(null);
			setPricingError("Pricing temporarily unavailable.");
		} finally {
			setPricingLoading(false);
		}
	}, []);

	useEffect(() => {
		loadPricingCatalog();
	}, [loadPricingCatalog]);

	const handleActivate = async (e: React.FormEvent) => {
		e.preventDefault();
		const key = licenseKeyInput.trim();
		if (!key) {
			setFeedback({ type: "error", message: "Please enter your Freemius license key." });
			return;
		}

		setActivating(true);
		setFeedback(null);

		const result = await activate(key);
		setActivating(false);

		if (result.success && result.license) {
			setFeedback({
				type: "success",
				message: `License activated successfully! ${result.license.planTitle ? `(${result.license.planTitle})` : ""}`,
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
		setDeactivating(true);
		setFeedback(null);
		const res = await deactivate();
		setDeactivating(false);

		if (res.success) {
			setFeedback({
				type: "success",
				message: "License deactivated. The plugin is now in Free mode.",
			});
		} else {
			setFeedback({
				type: "error",
				message: res.error || "Failed to deactivate license.",
			});
		}
	};

	const handleCheckout = (plan: CatalogPlan, tier: CatalogPricingTier, cycle: BillingCycle) => {
		const checkoutUrl = buildFreemiusCheckoutUrl({
			productId: catalog?.productId,
			planId: plan.id,
			pricingId: tier.pricingId,
			billingCycle: cycle,
			currency: tier.currency,
		});
		window.open(checkoutUrl, "_blank", "noopener,noreferrer,width=650,height=800");
	};

	const availableCurrencies = catalog
		? Array.from(new Set(catalog.plans.flatMap((p) => p.pricing.map((t) => t.currency))))
		: [];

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
						Unlock multiple active bars, countdown timers, email lead capture, coupon display, attention animations, targeting, and custom CSS.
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

				{/* Active Pro Subscription Banner */}
				{!licenseLoading && isPro ? (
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
									{license.maskedLicenseKey || "Active"}
								</code>
								{license.isLifetime ? (
									<span style={{ color: "#94a3b8" }}>• Lifetime license</span>
								) : license.validUntil ? (
									<span style={{ color: "#94a3b8" }}>• Valid until {license.validUntil}</span>
								) : null}
								{license.quota !== undefined && (
									<span style={{ color: "#94a3b8" }}>• {formatLicensesLabel(license.quota)}</span>
								)}
							</div>
						</div>

						<div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
							<button
								type="button"
								onClick={handleDeactivate}
								disabled={deactivating}
								style={{
									backgroundColor: "transparent",
									color: "#f87171",
									border: "1px solid rgba(248, 113, 113, 0.4)",
									padding: "9px 16px",
									borderRadius: "8px",
									fontSize: "13px",
									fontWeight: "600",
									cursor: deactivating ? "not-allowed" : "pointer",
									transition: "all 0.15s ease",
								}}
							>
								{deactivating ? "Deactivating..." : "Deactivate License"}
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
							>
								<span>Open Bar Builder</span>
								<ArrowRight size={15} weight="bold" />
							</a>
						</div>
					</div>
				) : null}

				{/* Dynamic Plans & Pricing Section */}
				{pricingLoading ? (
					<div style={{
						backgroundColor: "#ffffff",
						border: "1px solid #e2e8f0",
						borderRadius: "14px",
						padding: "48px 24px",
						marginBottom: "40px",
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						gap: "10px",
						color: "#64748b",
						fontSize: "15px",
					}}>
						<ArrowsClockwise size={22} weight="bold" style={{ animation: "spin 1s linear infinite", color: "#2563eb" }} />
						<span>Loading live plans from Freemius...</span>
					</div>
				) : pricingError || !catalog || catalog.plans.length === 0 ? (
					<div style={{
						backgroundColor: "#ffffff",
						border: "1px solid #e2e8f0",
						borderRadius: "14px",
						padding: "36px 24px",
						marginBottom: "40px",
						textAlign: "center",
					}}>
						<div style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#b45309", fontWeight: "700", fontSize: "16px", marginBottom: "8px" }}>
							<WarningCircle size={22} weight="fill" />
							<span>{pricingError || "Pricing temporarily unavailable."}</span>
						</div>
						<p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 18px 0" }}>
							You can still manage or activate an existing license key below.
						</p>
						<button
							type="button"
							onClick={loadPricingCatalog}
							style={{
								backgroundColor: "#0f172a",
								color: "#ffffff",
								padding: "9px 18px",
								borderRadius: "8px",
								fontSize: "13px",
								fontWeight: "600",
								border: "none",
								cursor: "pointer",
								display: "inline-flex",
								alignItems: "center",
								gap: "6px",
							}}
						>
							<ArrowsClockwise size={15} weight="bold" />
							<span>Retry</span>
						</button>
					</div>
				) : (
					<div style={{ marginBottom: "40px" }}>
						{/* Currency Selector if multiple currencies exist */}
						{availableCurrencies.length > 1 && (
							<div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "8px", marginBottom: "18px" }}>
								<span style={{ fontSize: "12px", fontWeight: "600", color: "#64748b" }}>Currency:</span>
								{availableCurrencies.map((cur) => (
									<button
										key={cur}
										type="button"
										onClick={() => {
											setSelectedCurrency(cur);
											const nextTiers: Record<number, number> = {};
											for (const plan of catalog.plans) {
												const match = plan.pricing.find((t) => t.currency === cur) ?? plan.pricing[0];
												if (match) nextTiers[plan.id] = match.pricingId;
											}
											setSelectedTierByPlan(nextTiers);
										}}
										style={{
											padding: "5px 12px",
											borderRadius: "6px",
											fontSize: "12px",
											fontWeight: "700",
											border: selectedCurrency === cur ? "1px solid #2563eb" : "1px solid #cbd5e1",
											backgroundColor: selectedCurrency === cur ? "#eff6ff" : "#ffffff",
											color: selectedCurrency === cur ? "#1d4ed8" : "#475569",
											cursor: "pointer",
											textTransform: "uppercase",
										}}
									>
										{cur}
									</button>
								))}
							</div>
						)}

						{catalog.plans.map((plan) => {
							const currencyTiers = plan.pricing.filter((t) => t.currency === selectedCurrency);
							const tiersForPlan = currencyTiers.length > 0 ? currencyTiers : plan.pricing;
							const activeTier =
								tiersForPlan.find((t) => t.pricingId === selectedTierByPlan[plan.id]) ?? tiersForPlan[0];

							if (!activeTier) return null;

							const billingCards: Array<{
								cycle: BillingCycle;
								label: string;
								price: number;
								period: string;
								savingsPct: number | null;
								popular: boolean;
							}> = [];

							if (activeTier.monthlyPrice !== null) {
								billingCards.push({
									cycle: "monthly",
									label: `${plan.title} Monthly`,
									price: activeTier.monthlyPrice,
									period: "/month",
									savingsPct: null,
									popular: false,
								});
							}

							if (activeTier.annualPrice !== null) {
								let savingsPct: number | null = null;
								if (
									activeTier.monthlyPrice !== null &&
									activeTier.monthlyPrice > 0 &&
									activeTier.annualPrice < activeTier.monthlyPrice * 12
								) {
									const pct = Math.round(
										(1 - activeTier.annualPrice / (activeTier.monthlyPrice * 12)) * 100
									);
									if (pct > 0) savingsPct = pct;
								}
								billingCards.push({
									cycle: "annual",
									label: `${plan.title} Annual`,
									price: activeTier.annualPrice,
									period: "/year",
									savingsPct,
									popular: true,
								});
							}

							if (activeTier.lifetimePrice !== null) {
								billingCards.push({
									cycle: "lifetime",
									label: `${plan.title} Lifetime`,
									price: activeTier.lifetimePrice,
									period: "one-time",
									savingsPct: null,
									popular: false,
								});
							}

							if (billingCards.length === 0) return null;

							return (
								<div key={plan.id} style={{ marginBottom: "36px" }}>
									{/* Plan Header & Activation Quantity Selector */}
									<div style={{
										display: "flex",
										flexWrap: "wrap",
										alignItems: "center",
										justifyContent: "space-between",
										gap: "12px",
										marginBottom: "18px",
									}}>
										<div>
											<h2 style={{ fontSize: "20px", fontWeight: "800", color: "#0f172a", margin: "0 0 4px 0" }}>
												{plan.title}
											</h2>
											{plan.description && (
												<p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>{plan.description}</p>
											)}
										</div>

										{tiersForPlan.length > 1 && (
											<div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
												<span style={{ fontSize: "12px", fontWeight: "600", color: "#64748b" }}>Site Quota:</span>
												{tiersForPlan.map((tier) => {
													const isSelected = tier.pricingId === activeTier.pricingId;
													return (
														<button
															key={tier.pricingId}
															type="button"
															onClick={() =>
																setSelectedTierByPlan((prev) => ({
																	...prev,
																	[plan.id]: tier.pricingId,
																}))
															}
															style={{
																padding: "6px 12px",
																borderRadius: "8px",
																fontSize: "12px",
																fontWeight: "700",
																border: isSelected ? "1px solid #2563eb" : "1px solid #cbd5e1",
																backgroundColor: isSelected ? "#eff6ff" : "#ffffff",
																color: isSelected ? "#1d4ed8" : "#334155",
																cursor: "pointer",
															}}
														>
															{formatLicensesLabel(tier.licenses)}
														</button>
													);
												})}
											</div>
										)}
									</div>

									{/* Billing Options Grid */}
									<div style={{
										display: "grid",
										gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
										gap: "24px",
										alignItems: "stretch",
									}}>
										{billingCards.map((card) => (
											<div
												key={`${plan.id}-${activeTier.pricingId}-${card.cycle}`}
												className={`pricing-card ${card.popular ? "pricing-card-popular" : ""}`}
											>
												{card.savingsPct !== null && (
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
														Save {card.savingsPct}%
													</div>
												)}

												<div>
													<div style={{ marginBottom: "20px" }}>
														<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "8px" }}>
															<h3 style={{ fontSize: "18px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
																{card.label}
															</h3>
															<span style={{
																fontSize: "11px",
																fontWeight: "700",
																color: "#475569",
																backgroundColor: "#f1f5f9",
																padding: "3px 8px",
																borderRadius: "9999px",
															}}>
																{formatLicensesLabel(activeTier.licenses)}
															</span>
														</div>
														<div style={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
															<span style={{ fontSize: "38px", fontWeight: "800", color: "#0f172a", letterSpacing: "-0.03em" }}>
																{formatCurrencyAmount(card.price, activeTier.currency)}
															</span>
															<span style={{ fontSize: "14px", fontWeight: "500", color: "#64748b" }}>
																{card.period}
															</span>
														</div>
													</div>

													<div style={{ height: "1px", backgroundColor: "#f1f5f9", margin: "16px 0 20px 0" }} />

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

														{plan.features.length > 0 ? (
															<ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
																{plan.features.map((feat, idx) => (
																	<li key={feat.id ?? idx} style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "13px", color: "#334155", lineHeight: "1.4" }}>
																		<Check size={16} weight="bold" style={{ color: "#16a34a", flexShrink: 0, marginTop: "2px" }} />
																		<span>
																			{feat.title}
																			{feat.value ? `: ${feat.value}` : ""}
																			{feat.description ? ` — ${feat.description}` : ""}
																		</span>
																	</li>
																))}
															</ul>
														) : (
															<p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
																Includes all Pro plugin features for {formatLicensesLabel(activeTier.licenses)}.
															</p>
														)}
													</div>
												</div>

												<div style={{ paddingTop: "14px", borderTop: "1px solid #f1f5f9" }}>
													<button
														type="button"
														onClick={() => handleCheckout(plan, activeTier, card.cycle)}
														className={`btn-checkout ${card.popular ? "btn-checkout-primary" : "btn-checkout-secondary"}`}
													>
														<CreditCard size={18} weight="bold" />
														<span>Purchase {card.label}</span>
													</button>
												</div>
											</div>
										))}
									</div>
								</div>
							);
						})}
					</div>
				)}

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
								placeholder="Enter your Freemius license key"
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
						</div>
					</div>
				</div>

				{/* Everything Included in Pro Grid */}
				<div>
					<div style={{ textAlign: "center", marginBottom: "24px" }}>
						<h2 style={{ fontSize: "20px", fontWeight: "700", color: "#0f172a", margin: "0 0 6px 0" }}>
							Pro Capabilities Overview
						</h2>
						<p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
							Features unlocked with a valid Pro entitlement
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
