import { webFetchPlugin } from "./plugin.ts";

/** The texts people read. */
export const messages = webFetchPlugin.messages({
	en: {
		settings: "continuo web fetch",
		tickRead: "See the web fetch setting",
		tickUse: "Follow the web fetch setting",
		tickEdit: "Change the web fetch setting",
		fetch: "Use Radius's web fetch",
		fetchNote: "Off: agents can't call it, and always have continuo's web fetch.",
		search: "Use Radius's web search",
		searchNote: "Off: agents can't call it. Radius's other tools stay.",
		askSearch: "Ask before a search with Radius",
		askSearchNote: "You're asked the first time a chat wants to. Your yes covers its next searches.",
		askTitle: "Search with Radius?",
	},
});
