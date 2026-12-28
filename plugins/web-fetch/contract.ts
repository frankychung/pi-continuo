// The plugin's settings, a kind with one thing in Pi, and the question before a search with Radius.

import { bool, editor, method, nul, obj, opt, type Static, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { webFetchPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** What agents may do with Radius's web tools, each on its own. Our web fetch hides while `fetch` is on and Radius's is there. */
export const Radius = obj({
	fetch: bool(),
	search: bool(),
	/** Whether a person is asked before a chat searches with Radius. */
	askSearch: bool(),
});
export type Radius = Static<typeof Radius>;

const SettingsKindV1 = webFetchPlugin.thing("settings", {
	version: 1,
	seed: { name: "continuo web fetch", input: {} },
	input: obj({}),
	/** One switch for both tools. */
	state: { useRadius: bool() },
	methods: { setUseRadius: method(obj({ on: bool() }), nul()) },
	ticks: {
		read: { label: messages.message("tickRead"), for: "people", gives: ["useRadius"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["useRadius"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), for: "people", gives: ["read", "setUseRadius"], atLeast: editor },
	},
});
/** Version 2 has a switch for each tool, and one to ask first. */
export const SettingsKind = SettingsKindV1.evolve((edit) =>
	edit
		.removeState("useRadius")
		.removeMethod("setUseRadius")
		.addState("radius", Radius)
		.addMethod("setRadius", obj({ fetch: opt(bool()), search: opt(bool()), askSearch: opt(bool()) }), nul())
		.changeTick("read", { gives: ["radius"] })
		.changeTick("use", { gives: ["radius"] })
		.changeTick("edit", { gives: ["read", "setRadius"] }),
);

/** A chat wants to search with Radius: may it? Asked from the waiting call, which hears the answer itself. */
export const SearchApproval = webFetchPlugin.request("search", {
	version: 1,
	input: obj({ query: str() }),
	answer: obj({ allow: bool() }),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("askTitle"),
	describe: ({ query }) =>
		`This goes to Radius and its search provider, and may use Radius credits: "${query}". A yes also covers this chat's next searches.`,
	waiting: "Waiting for a person to allow a search with Radius",
});
