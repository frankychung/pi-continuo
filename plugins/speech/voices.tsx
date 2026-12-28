// Which voice reads and how fast. Both are kept on this device, as each device and browser offers other voices.

import { Button, SearchableDropdown } from "@earendil-works/elanor-react";
import { bool, num, str } from "@earendil-works/pi-roam/v1";
import {
	PickRow,
	plugin,
	RowList,
	RowNote,
	useMessages,
	usePageSlot,
	usePopup,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useMemo, useState } from "react";
import { voiceFor } from "./browser-voice.ts";
import { messages } from "./messages.ts";
import { speechPlugin } from "./plugin.ts";
import type { Choice, ServerVoice, ServerVoiceOf } from "./server-voice.ts";
import styles from "./speech.module.css";
import { type Group, groupsOf, HERE, type Option, SERVER } from "./voice-list.ts";

const speechWeb = plugin(speechPlugin.name);

/** What reads: `server:` and a voice's id, `here:` and its `voiceURI`, or empty for the server's system voice. */
export const Picked = speechWeb.pageSlot("picked", { initial: SERVER, stored: { version: 1, schema: str() } });
export const Rate = speechWeb.pageSlot("rate", { initial: 1, stored: { version: 1, schema: num() } });

/** Whether this browser ever read aloud. */
export const Used = speechWeb.pageSlot("used", { initial: false, stored: { version: 1, schema: bool() } });

/** Whether the person put the word about better Mac voices away for good. */
const HintSeen = speechWeb.pageSlot("hint-seen", { initial: false, stored: { version: 1, schema: bool() } });

/** What the last reading has to tell the person. `read`: only that there was one. */
export const News = speechWeb.pageSlot<"none" | "read" | "failed" | "no-voice">("news", { initial: "none" });

const RATES = Array.from({ length: 16 }, (_, at) => String((at + 5) / 10));

const MAC = navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints < 2;

/** Safari and Pi Roam's app list only the voices built into macOS, never a downloaded one. */
const BUILT_IN_ONLY = MAC && !/Chrome\/|Firefox\//.test(navigator.userAgent);

/** The names Apple gives voices that are only there once downloaded, for a browser that doesn't tell a voice's quality. */
const DOWNLOADED =
	/^(Zoe|Ava|Allison|Evan|Nathan|Joelle|Noelle|Susan|Tom|Serena|Jamie|Oliver|Stephanie|Kate|Matilda|Lee|Fiona|Isha)$/;

/**
 * What the pick means to the server's voices and to the browser's. Standing in for the server, the browser takes the
 * device's own voice, never an online one.
 */
export function choiceOf({ picked, rate }: { picked: string; rate: number }): {
	server: Choice;
	browser: { picked: string; rate: number };
} {
	return picked.startsWith(HERE)
		? { server: { voice: undefined, rate }, browser: { picked: picked.slice(HERE.length), rate } }
		: { server: { voice: picked.slice(SERVER.length), rate }, browser: { picked: "", rate } };
}

/** The section "Read aloud" of the person's settings. */
export function VoiceSection({ server }: { server: ServerVoiceOf }) {
	const { t } = useMessages(messages);
	const serverVoices = useServerVoices({ server });
	const browserVoices = useVoices();
	const [rate, setRate] = usePageSlot(Rate);
	return (
		<>
			<RowList>
				<VoiceRow browserVoices={browserVoices} serverVoices={serverVoices} />
				<PickRow
					label={t("speed")}
					onPick={(value) => setRate(Number(value))}
					options={RATES.map((value) => ({ value, label: `${value}×` }))}
					presentation="dropdown"
					value={String(rate)}
				/>
			</RowList>
			<RowNote>{t("saved")}</RowNote>
			{serverVoices ? <RowNote>{t("places")}</RowNote> : null}
			{browserVoices.some(({ localService }) => !localService) ? <RowNote>{t("online")}</RowNote> : null}
			{serverVoices ? (
				<section className={styles.help}>
					<h3>{t("moreVoices")}</h3>
					<p>{t("onServer")}</p>
					<MacHelp last={t("macPickHere")} />
				</section>
			) : serverVoices === null && BUILT_IN_ONLY ? (
				<RowNote>{t("builtInOnly")}</RowNote>
			) : serverVoices === null && MAC ? (
				<section className={styles.help}>
					<h3>{t("moreVoices")}</h3>
					<MacHelp last={t("macPick")} />
				</section>
			) : null}
		</>
	);
}

/** The voice, and its list with a search: by name, language, country or quality, in any order. */
function VoiceRow({
	serverVoices,
	browserVoices,
}: {
	serverVoices: readonly ServerVoice[] | null | undefined;
	browserVoices: readonly SpeechSynthesisVoice[];
}) {
	const { t } = useMessages(messages);
	const id = useId();
	const popup = usePopup();
	const [picked, pick] = usePageSlot(Picked);
	const groups = useMemo(
		() => (serverVoices === undefined ? [] : groupsOf({ serverVoices, browserVoices, picked, t })),
		[serverVoices, browserVoices, picked, t],
	);
	const all = groups.flatMap(({ items }) => items);
	// Without voices of the server, its system voice is this device's.
	const value = all.find((option) => option.value === picked) ?? all[0] ?? null;
	return (
		<ValueRow
			control={
				<SearchableDropdown.Root<Option>
					autoHighlight
					filter={(option: Option, query) =>
						query
							.toLocaleLowerCase()
							.split(/\s+/)
							.every((word) => option.search.includes(word))
					}
					items={groups}
					itemToStringLabel={({ name }) => name}
					onOpenChange={popup.onOpenChange}
					onValueChange={(next) => {
						if (next !== null) {
							pick(next.value);
						}
					}}
					open={popup.open}
					value={value}
				>
					<SearchableDropdown.Trigger
						aria-labelledby={`${id}-label ${id}-value`}
						disabled={value === null}
						id={id}
						variant="ghost"
					>
						<span id={`${id}-value`}>{value?.name ?? t("loading")}</span>
						<SearchableDropdown.Icon />
					</SearchableDropdown.Trigger>
					<SearchableDropdown.Portal>
						<SearchableDropdown.Positioner align="end">
							<SearchableDropdown.Popup aria-label={t("voice")} className={styles.voices}>
								<SearchableDropdown.InputGroup>
									<SearchableDropdown.Input aria-label={t("search")} placeholder={t("search")} />
								</SearchableDropdown.InputGroup>
								<SearchableDropdown.Empty>{t("noneFound")}</SearchableDropdown.Empty>
								<SearchableDropdown.List aria-label={t("voice")}>
									{(group: Group) => (
										<SearchableDropdown.Group className={styles.group} items={group.items} key={group.title}>
											{group.title === "" ? null : (
												<SearchableDropdown.GroupLabel>{group.title}</SearchableDropdown.GroupLabel>
											)}
											<SearchableDropdown.Collection>
												{(option: Option) => (
													<SearchableDropdown.Item key={option.value} value={option}>
														{option.name}
														<span className={styles.about}>{option.about}</span>
														<SearchableDropdown.ItemIndicator />
													</SearchableDropdown.Item>
												)}
											</SearchableDropdown.Collection>
										</SearchableDropdown.Group>
									)}
								</SearchableDropdown.List>
							</SearchableDropdown.Popup>
						</SearchableDropdown.Positioner>
					</SearchableDropdown.Portal>
				</SearchableDropdown.Root>
			}
			label={
				<label htmlFor={id} id={`${id}-label`}>
					{t("voice")}
				</label>
			}
		/>
	);
}

/** Has the server load the voice with the page, about a second's work, for those who read aloud. */
export function WarmHold({ server }: { server: ServerVoiceOf }) {
	const [used] = usePageSlot(Used);
	const [picked] = usePageSlot(Picked);
	useEffect(() => {
		if (used) {
			server.prepare({ text: "a", choice: choiceOf({ picked, rate: 1 }).server });
		}
	}, [used, picked, server]);
	return null;
}

/** After a reading: why it stopped, or once on a Mac with only its basic voices, how to get a better one. */
export function NewsHold({ server }: { server: ServerVoiceOf }) {
	const { t } = useMessages(messages);
	const voices = useVoices();
	const [news, setNews] = usePageSlot(News);
	const [picked] = usePageSlot(Picked);
	const [seen, setSeen] = usePageSlot(HintSeen);
	const basic =
		voices.length > 0 &&
		!voices.some(
			({ name, voiceURI, localService }) =>
				localService && (/premium|enhanced/i.test(`${name} ${voiceURI}`) || DOWNLOADED.test(name)),
		);
	// Someone who picked an online voice has a good one.
	const hint =
		!server.reads() &&
		news === "read" &&
		MAC &&
		!BUILT_IN_ONLY &&
		!seen &&
		basic &&
		voiceFor({ picked: choiceOf({ picked, rate: 1 }).browser.picked })?.voice?.localService !== false;
	if (!hint && news !== "failed" && news !== "no-voice") {
		return null;
	}
	return (
		<aside aria-label={t("title")} className={styles.news} aria-live="polite" data-continuo-speech-news={news}>
			{hint ? (
				<>
					<strong>{t("wantBetter")}</strong>
					<MacHelp last={t("macPick")} />
				</>
			) : (
				<p>{t(news === "failed" ? "failed" : "noVoice")}</p>
			)}
			<Button
				hierarchy="secondary"
				onClick={() => {
					setNews("none");
					if (hint) {
						setSeen(true);
					}
				}}
			>
				{t(hint ? "dontShow" : "close")}
			</Button>
		</aside>
	);
}

/** No page can tell which voices could be downloaded, or open the system's settings. */
function MacHelp({ last }: { last: string }) {
	const { t } = useMessages(messages);
	return (
		<>
			<ol>
				<li>{t("macSettings")}</li>
				<li>{t("macBrowse")}</li>
				<li>{t("macDownload")}</li>
				<li>{last}</li>
			</ol>
			<a href="https://support.apple.com/guide/mac-help/mchlp2290/mac" rel="noreferrer" target="_blank">
				{t("appleHelp")}
			</a>
		</>
	);
}

/** The browser's voices, as they come. */
function useVoices(): readonly SpeechSynthesisVoice[] {
	const [voices, setVoices] = useState(() => speechSynthesis.getVoices());
	useEffect(() => {
		const changed = () => setVoices(speechSynthesis.getVoices());
		changed();
		speechSynthesis.addEventListener("voiceschanged", changed);
		return () => speechSynthesis.removeEventListener("voiceschanged", changed);
	}, []);
	return voices;
}

/** The server's voices, asked for anew, as one may have been downloaded: null if it has none, undefined until known. */
function useServerVoices({ server }: { server: ServerVoiceOf }): readonly ServerVoice[] | null | undefined {
	const [voices, setVoices] = useState<readonly ServerVoice[] | null>();
	useEffect(() => {
		let gone = false;
		void server
			.voices()
			.catch(() => null)
			.then((found) => {
				if (!gone) {
					setVoices(found);
				}
			});
		return () => {
			gone = true;
		};
	}, [server]);
	return voices;
}
