import { useState, useEffect, useCallback } from "react";
import {
	type SafeLicenseStatus,
	type ProFeature,
	defaultLicenseState,
	isFeatureAllowed,
} from "../licensing";

export const STORAGE_KEY_LICENSE = "emdash_smarter_bar_license";
export const LICENSE_UPDATED_EVENT = "emdash-sab-license-updated";
const API_BASE = "/_emdash/api/plugins/smarter-announcement-bar";

export function emdashApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
	const headers = new Headers(init.headers);
	headers.set("X-EmDash-Request", "1");
	if (init.body && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}
	return fetch(`${API_BASE}${path}`, {
		...init,
		headers,
	});
}

function syncLocalPresentationCache(next: SafeLicenseStatus): void {
	try {
		localStorage.setItem(STORAGE_KEY_LICENSE, JSON.stringify(next));
	} catch {}
}

function broadcastLicenseChange(next: SafeLicenseStatus): void {
	syncLocalPresentationCache(next);
	try {
		window.dispatchEvent(new CustomEvent(LICENSE_UPDATED_EVENT, { detail: next }));
	} catch {}
}

export function useLicense() {
	// Never trust localStorage to authorize Pro on initial render.
	// Always start as Free while loading so Pro controls are never briefly enabled.
	const [license, setLicense] = useState<SafeLicenseStatus>(defaultLicenseState);
	const [loading, setLoading] = useState(true);

	const refresh = useCallback(async () => {
		try {
			const res = await emdashApiFetch("/license", { method: "GET" });
			if (res.ok) {
				const json = await res.json();
				const serverLicense: SafeLicenseStatus =
					json?.data?.license ?? json?.license ?? defaultLicenseState;
				const normalized: SafeLicenseStatus = serverLicense.isPro
					? serverLicense
					: { ...defaultLicenseState, status: serverLicense.status || "free" };
				setLicense(normalized);
				syncLocalPresentationCache(normalized);
			} else {
				setLicense(defaultLicenseState);
				syncLocalPresentationCache(defaultLicenseState);
			}
		} catch {
			setLicense(defaultLicenseState);
			syncLocalPresentationCache(defaultLicenseState);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		refresh();

		const onCustomUpdate = (e: Event) => {
			const detail = (e as CustomEvent<SafeLicenseStatus>).detail;
			if (detail) {
				setLicense(detail);
				setLoading(false);
			}
		};
		const onStorage = (e: StorageEvent) => {
			if (e.key === STORAGE_KEY_LICENSE) {
				refresh();
			}
		};

		window.addEventListener(LICENSE_UPDATED_EVENT, onCustomUpdate);
		window.addEventListener("storage", onStorage);
		return () => {
			window.removeEventListener(LICENSE_UPDATED_EVENT, onCustomUpdate);
			window.removeEventListener("storage", onStorage);
		};
	}, [refresh]);

	const activate = useCallback(
		async (licenseKey: string): Promise<{ success: boolean; license?: SafeLicenseStatus; error?: string }> => {
			try {
				const res = await emdashApiFetch("/license", {
					method: "POST",
					body: JSON.stringify({ licenseKey }),
				});
				const json = await res.json().catch(() => null);
				const payload = json?.data ?? json;
				if (res.ok && payload?.success && payload?.license) {
					const next: SafeLicenseStatus = payload.license;
					setLicense(next);
					broadcastLicenseChange(next);
					return { success: true, license: next };
				}
				return {
					success: false,
					error: payload?.error || json?.error?.message || "License activation failed.",
				};
			} catch (err: any) {
				return {
					success: false,
					error: err?.message || "Failed to reach server for license activation.",
				};
			}
		},
		[]
	);

	const deactivate = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
		try {
			const res = await emdashApiFetch("/license", {
				method: "POST",
				body: JSON.stringify({ action: "deactivate" }),
			});
			const json = await res.json().catch(() => null);
			const payload = json?.data ?? json;
			if (res.ok && payload?.success) {
				setLicense(defaultLicenseState);
				broadcastLicenseChange(defaultLicenseState);
				return { success: true };
			}
			return {
				success: false,
				error: payload?.error || json?.error?.message || "License deactivation failed.",
			};
		} catch (err: any) {
			return {
				success: false,
				error: err?.message || "Failed to reach server for license deactivation.",
			};
		}
	}, []);

	const canUse = useCallback(
		(feature: ProFeature) => !loading && isFeatureAllowed(feature, license),
		[loading, license]
	);

	return {
		license,
		loading,
		isPro: !loading && Boolean(license.isPro),
		canUse,
		refresh,
		activate,
		deactivate,
	};
}
