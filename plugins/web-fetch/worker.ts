// The tool on a session's worker, for each of its chats, unless Radius's own web fetch is there and switched on,
// and the gate on Radius's web search and fetch.

import { contribute, defineFacet, untilAborted, withTicks } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { type Extension, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	HarnessPlugins,
	type HeldThing,
	HeldThings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type Radius, SettingsKind } from "./contract.ts";
import { webFetchPlugin } from "./plugin.ts";
import { radiusGate } from "./radius-gate.ts";
import { webFetch } from "./web-fetch.ts";

/** Radius's web fetch, as its MCP server lists it. */
const RADIUS_TOOL = "tools_webFetch_run";

export default defineFacet((host) => {
	contribute(host, webFetchPlugin.id("agent"), (self) => {
		// Without a part, even an empty one, a chat does not hold our setting.
		thingHarness(self, SettingsKind, () => ({}));
		const held = self.registry(HeldThings);
		const tool = webFetch();
		const gate = radiusGate({ session: self.registry(WorkerRuntime).value.session });
		const given = self.writable<readonly Extension[]>([tool]);
		self.contribute(HarnessPlugins, given);

		// Looks at our setting and the MCP servers the agents may use, and again whenever any of it changes.
		// One that waits for a sign-in, or failed and tries again, still lists its tools, but they can't be called: ours
		// comes back. On its first connect, as when a chat wakes, it lists none yet: with a sign-in from another plugin
		// it is likely Radius's, and ours waits, so that no chat has it only for a moment.
		self.onLive(async (ctx) => {
			let stop = () => {};
			function look(): void {
				stop();
				const things = held.value?.things.get(McpServerKind.name) as
					| readonly HeldThing<typeof McpServerKind>[]
					| undefined;
				const servers = (things ?? []).flatMap(({ ref }) => withTicks(ref, "use") ?? []);
				const radius = servers.some(({ status: { value: now }, tools, source }) => {
					const isFirst = now.kind === "connecting" && now.problem === null;
					const isListed = tools.value.some(({ name }) => name === RADIUS_TOOL);
					return (
						((now.kind === "connected" || isFirst) && isListed) ||
						(isFirst && tools.value.length === 0 && source.value !== null)
					);
				});
				const ours = held.value?.things.get(SettingsKind.name) as
					| readonly HeldThing<typeof SettingsKind>[]
					| undefined;
				const settings = (ours ?? []).flatMap(({ ref }) => withTicks(ref, "use") ?? []);
				// Every setting held has a say, and the strictest wins.
				const allowed: Radius | undefined = held.value
					? {
							fetch: settings.every(({ radius }) => radius.value.fetch),
							search: settings.every(({ radius }) => radius.value.search),
							askSearch: settings.some(({ radius }) => radius.value.askSearch),
						}
					: undefined;
				given.set([...(allowed?.fetch !== false && radius ? [] : [tool]), gate({ allowed, again: look })]);
				stop = againWhen<unknown, unknown>(
					[
						held,
						...settings.map(({ radius }) => radius),
						...servers.flatMap(({ status, tools, source }) => [status, tools, source]),
					],
					(now) => now,
				)(look);
			}
			look();
			await untilAborted(ctx);
			stop();
		});
	});
});
