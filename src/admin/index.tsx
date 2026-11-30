import { DashboardPage } from "./DashboardPage";
import { CustomizeBarPage } from "./CustomizeBarPage";
import { PricingPage } from "./PricingPage";

export const pages: Record<string, React.ComponentType> = {
	"/dashboard": DashboardPage,
	"/customize-bar": CustomizeBarPage,
	"/pricing": PricingPage,
};

export default { pages };
