import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Radius, SearchApproval, SettingsKind } from "./contract.ts";
import { webFetchPlugin } from "./plugin.ts";

/** Version 1 was one boolean for both tools. Who had them off is asked first once they turn search on. */
const RadiusValue = webFetchPlugin.thingValue(SettingsKind, "use-radius", {
	version: 2,
	schema: Radius,
	empty: { fetch: true, search: true, askSearch: false },
	migrate: (old) => ({ fetch: old as boolean, search: old as boolean, askSearch: !old }),
});

export default defineFacet((host, self) => {
	serveRequestTypes(self, [SearchApproval]);
	thingServer(host, SettingsKind, {
		values: [RadiusValue],
		implement: ({ thing, self }) => {
			const radius = RadiusValue.at(self, thing);
			return {
				radius: () => radius.value,
				setRadius: async (changes, ctx) => {
					await radius.update((now) => ({ ...now, ...changes }), ctx);
					return null;
				},
			};
		},
	});
});
