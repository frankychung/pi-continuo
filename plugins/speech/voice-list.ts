// The voices to pick from, of the server's computer and of this device, by language.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { messages } from "./messages.ts";
import type { ServerVoice } from "./server-voice.ts";

/** What a pick starts with: whose voice it is. The voice's id follows, or nothing for that place's own choice. */
export const SERVER = "server:";
export const HERE = "here:";

/** A voice to pick. `about`: its country, and whose it is if it isn't the server's. `search`: all it is found by. */
export type Option = { value: string; name: string; about: string; search: string };
/** `title`: a language, or empty for the voices the two places choose themselves. */
export type Group = { title: string; items: Option[] };

/** The groups: what the places choose, then the person's languages, then all others by name. The best voices first. */
export function groupsOf({
	serverVoices,
	browserVoices,
	picked,
	t,
}: {
	serverVoices: readonly ServerVoice[] | null;
	browserVoices: readonly SpeechSynthesisVoice[];
	picked: string;
	t: Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
}): Group[] {
	const own = [document.documentElement.lang, ...navigator.languages].map(languageOf);
	const languages = new Intl.DisplayNames(own[0] || undefined, { type: "language" });
	const regions = new Intl.DisplayNames(own[0] || undefined, { type: "region" });
	const optionOf = ({ value, name, about }: Omit<Option, "search">, language = ""): Option => ({
		value,
		name,
		about,
		search: `${name} ${about} ${language}`.toLocaleLowerCase(),
	});

	const found = [
		...(serverVoices ?? []).map((voice) => ({ ...voice, value: `${SERVER}${voice.id}`, place: "" })),
		...browserVoices.map(({ voiceURI, name, lang, localService }) => ({
			id: voiceURI,
			name,
			lang,
			value: `${HERE}${voiceURI}`,
			place: localService ? (serverVoices === null ? "" : t("thisDevice")) : t("onlineVoice"),
		})),
	];
	const groups = new Map<string, (Option & { rank: number })[]>();
	const seen = new Set<string>();
	for (const { id, name, lang, value, place } of found) {
		// Safari says a voice's quality only in its address, and macOS repeats the language after a name.
		const quality = /premium|enhanced/i.exec(`${name} ${id}`)?.[0].toLowerCase();
		const plain = name.replace(/ \(.*\)$/, "");
		const full = quality === "premium" ? t("premium", plain) : quality === "enhanced" ? t("enhanced", plain) : plain;
		// The same voice comes in two sizes, and from the server as well as from this device.
		const same = `${full} ${lang.replace("_", "-")}`;
		if (seen.has(same)) {
			continue;
		}
		seen.add(same);
		const language = languageOf(lang);
		const title = languages.of(language || "und")!;
		const region = /[-_]([a-z]{2})(?![a-z\d])/i.exec(lang)?.[1];
		const about = [region && regions.of(region.toUpperCase()), place].filter(Boolean).join(" · ");
		const group = groups.get(language) ?? [];
		groups.set(language, group);
		group.push({
			...optionOf({ value, name: full, about }, `${title} ${lang}`),
			// The Mac's sound effects and robots come last.
			rank: quality === "premium" ? 0 : quality === "enhanced" ? 1 : /eloquence|speech\.synthesis/.test(id) ? 3 : 2,
		});
	}

	const chosen =
		serverVoices === null
			? [optionOf({ value: SERVER, name: t("deviceVoice"), about: "" })]
			: [
					optionOf({ value: SERVER, name: t("systemVoice"), about: t("theServer") }),
					optionOf({ value: HERE, name: t("deviceVoice"), about: t("thisDevice") }),
				];
	const all = [...groups.values()].flat();
	if (picked !== HERE && ![...chosen, ...all].some(({ value }) => value === picked)) {
		chosen.unshift(optionOf({ value: picked, name: t("missingVoice"), about: "" }));
	}
	const place = (language: string) => (own.includes(language) ? own.indexOf(language) : own.length);
	return [
		{ title: "", items: chosen },
		...[...groups]
			.map(([language, items]) => ({ language, title: languages.of(language || "und")!, items }))
			.sort((a, b) => place(a.language) - place(b.language) || a.title.localeCompare(b.title))
			.map(({ title, items }) => ({
				title,
				items: items.sort(
					(a, b) => a.rank - b.rank || a.name.localeCompare(b.name) || a.about.localeCompare(b.about),
				),
			})),
	];
}

function languageOf(lang: string): string {
	return lang.split(/[-_]/)[0]!.toLowerCase();
}
