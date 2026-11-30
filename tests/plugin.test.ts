import { afterEach, describe, expect, it } from "vitest";

import { createPluginTestHost, type PluginTestHost } from "@emdash-cms/plugin-test";

let host: PluginTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

describe("hello route", () => {
	it("returns a greeting through the sandbox host", async () => {
		host = await createPluginTestHost();
		const result = await host.invokeRoute("hello");
		expect(result).toEqual({ greeting: "hello", pluginId: "smarter-announcement-bar" });
	});
});

describe("admin pages", () => {
	it("declares screenshot-aligned navigation and renders the dashboard", async () => {
		host = await createPluginTestHost();
		expect((host.manifest.admin.pages ?? []).map(({ path, label }) => ({ path, label }))).toEqual([
			{ path: "/dashboard", label: "Dashboard" },
			{ path: "/pricing", label: "Plans" },
			{ path: "/bar-analytics", label: "Analytics" },
			{ path: "/contact-form-leads", label: "Contact" },
			{ path: "/faqs", label: "FAQs" },
		]);

		const result = await host.invokeRoute("admin", { type: "page_load", page: "/dashboard" });
		expect(result).toMatchObject({
			blocks: [
				{ type: "header", text: "Smarter Announcement Bar" },
				{
					type: "banner",
					title: "No active announcement bars",
				},
				{
					type: "actions",
					elements: [
						{ type: "button", action_id: "create-announcement-bar", label: "Create Announcement Bar" },
					],
				},
				{
					type: "fields",
					fields: [
						{ label: "⚡ Flash Sales & Urgency" },
						{ label: "🎁 Coupon & Discount Codes" },
						{ label: "💌 Email Lead Capture" },
						{ label: "🎯 Smart Targeting" },
					],
				},
				{ type: "divider" },
				{
					type: "banner",
					variant: "alert",
				},
				{
					type: "actions",
					elements: [
						{ type: "button", action_id: "show-coupon-code", label: "Copy Coupon Code" },
					],
				},
				{
					type: "context",
					text: "💡 Tip: Sticky announcement bars increase click-through rates by up to 28%.",
				},
			],
		});
	});

	it("displays customize bar page when clicking create announcement bar", async () => {
		host = await createPluginTestHost();
		const createResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/dashboard",
			action_id: "create-announcement-bar",
		});
		expect(createResult).toMatchObject({
			blocks: expect.arrayContaining([
				expect.objectContaining({
					type: "banner",
					title: "🎉 Get 30% off your first purchase",
				}),
				expect.objectContaining({
					type: "header",
					text: "1. Customize Bar",
				}),
				expect.objectContaining({
					type: "form",
				}),
			]),
		});

		const backResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/dashboard",
			action_id: "back-to-dashboard",
		});
		expect(backResult).toMatchObject({
			blocks: expect.arrayContaining([
				expect.objectContaining({
					type: "banner",
					title: "No active announcement bars",
				}),
			]),
		});

		const couponResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/dashboard",
			action_id: "show-coupon-code",
		});
		const signupResult = await host.invokeRoute("admin", {
			type: "form_submit",
			page: "/dashboard",
			action_id: "claim-discount",
			values: { email: "visitor@example.com" },
		});
		const exploreResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/dashboard",
			action_id: "explore-templates",
		});

		expect(couponResult).toMatchObject({ toast: { message: "Preview coupon code: WELCOME20", type: "info" } });
		expect(signupResult).toMatchObject({ toast: { message: "Email sign-up is a preview and is not connected yet.", type: "info" } });
		expect(exploreResult).toMatchObject({ toast: { message: "Templates preview: Explore flash sales, urgency countdowns, and email captures below.", type: "info" } });
	});

	it("renders customize bar page with full builder UI matching the screenshot", async () => {
		host = await createPluginTestHost();
		const result = await host.invokeRoute("admin", { type: "page_load", page: "/customize-bar" });

		expect(result).toMatchObject({
			blocks: expect.arrayContaining([
				expect.objectContaining({
					type: "actions",
					elements: expect.arrayContaining([
						expect.objectContaining({ type: "link", label: "← Dashboard" }),
						expect.objectContaining({ type: "button", action_id: "tab-customize-bar" }),
						expect.objectContaining({ type: "button", action_id: "publish-bar" }),
					]),
				}),
				expect.objectContaining({
					type: "banner",
					title: "🎉 Get 30% off your first purchase",
				}),
				expect.objectContaining({
					type: "header",
					text: "1. Customize Bar",
				}),
				expect.objectContaining({
					type: "form",
				}),
			]),
		});

		// Check publish bar action
		const publishResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/customize-bar",
			action_id: "publish-bar",
		});
		expect(publishResult).toMatchObject({
			toast: { message: "Announcement bar published successfully!", type: "success" },
		});

		// Check next button form submit
		const nextResult = await host.invokeRoute("admin", {
			type: "form_submit",
			page: "/customize-bar",
			action_id: "customize-bar-next",
			values: {
				bar_name: "Smarter Announcement Bar",
				position: "top",
				bar_text: "Get 30% off your first purchase",
			},
		});
		expect(nextResult).toMatchObject({
			toast: { message: "Step 1 configuration saved! Proceeding to Customize Design.", type: "success" },
		});

		// Check clicking on third step tab: Display Rules
		const displayRulesTabResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/customize-bar",
			action_id: "tab-display-rules",
		});
		expect(displayRulesTabResult).toMatchObject({
			blocks: expect.arrayContaining([
				expect.objectContaining({
					type: "header",
					text: "3. Display Rules",
				}),
				expect.objectContaining({
					type: "form",
					submit: expect.objectContaining({
						action_id: "display-rules-save",
						label: "Save Bar",
					}),
				}),
			]),
		});

		// Check submitting step 3 Display Rules to save data
		const saveDisplayRulesResult = await host.invokeRoute("admin", {
			type: "form_submit",
			page: "/customize-bar",
			action_id: "display-rules-save",
			values: {
				devices: ["desktop", "mobile"],
				entry_effect: "slide",
				trigger_type: "seconds",
				trigger_seconds: 5,
				target_pages: "all",
			},
		});
		expect(saveDisplayRulesResult).toMatchObject({
			toast: { message: "Display Rules saved and announcement bar published successfully!", type: "success" },
			blocks: expect.arrayContaining([
				expect.objectContaining({
					type: "header",
					text: "3. Display Rules",
				}),
			]),
		});
	});

	it("renders pricing and plans page with licensing options", async () => {
		host = await createPluginTestHost();
		const result = await host.invokeRoute("admin", { type: "page_load", page: "/pricing" });
		expect(result).toMatchObject({
			blocks: expect.arrayContaining([
				expect.objectContaining({ type: "header", text: "Plans & Pricing — Freemius Licensing" }),
				expect.objectContaining({ type: "banner" }),
				expect.objectContaining({ type: "fields" }),
			]),
		});

		const activateResult = await host.invokeRoute("admin", {
			type: "block_action",
			page: "/pricing",
			action_id: "activate-test-license",
		});
		expect(activateResult).toMatchObject({
			toast: { message: "Test Pro license activated successfully!", type: "success" },
		});
	});

	it("keeps the other plugin pages clearly marked as in development", async () => {
		host = await createPluginTestHost();
		const result = await host.invokeRoute("admin", { type: "page_load", page: "/bar-analytics" });
		expect(result).toEqual({
			blocks: [
				{ type: "header", text: "Smarter Announcement Bar" },
				{ type: "section", text: "Analytics is coming soon." },
				{ type: "section", text: "This feature is being developed by Dishant Patel." },
				{
					type: "fields",
					fields: [
						{ label: "Status", value: "In development" },
						{ label: "Area", value: "Analytics" },
					],
				},
			],
		});
	});
});
