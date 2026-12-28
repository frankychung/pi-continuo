// Read aloud, as in continuo (see the README): a speaker at the right end of the row under each answer, a pause
// in the chat's corner while it is read, and a click on a sentence that reads from there.

import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold, slotOf, useHost, useMessages, useNarrowViewport, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { unfold } from "../answers/contract.web.ts";
import { type AnswerPartProps, AnswerParts } from "../core/contract.web.ts";
import { browserSpeaker } from "./browser-voice.ts";
import { ServerVoices } from "./contract.ts";
import { messages } from "./messages.ts";
import { speechPlugin } from "./plugin.ts";
import { read, type Step, stepsOf, stopReading } from "./reading.ts";
import { type ServerVoiceOf, serverVoiceOf } from "./server-voice.ts";
import styles from "./speech.module.css";
import { choiceOf, News, NewsHold, Picked, Rate, Used, VoiceSection, WarmHold } from "./voices.tsx";

export default defineFacet((host, self) => {
	// A browser that can't speak shows nothing of this plugin.
	if (!("speechSynthesis" in globalThis)) {
		return;
	}
	contribute(host, speechPlugin.id("read"), (own) => {
		const remote = own.get(ServerVoices, {});
		const server = serverVoiceOf({
			voices: () => remote.voices(BACKGROUND_CONTEXT),
			clip: (what) => remote.clip(what, BACKGROUND_CONTEXT),
		});
		own.contribute(AnswerParts, [
			{ part: speechPlugin.id("read"), component: (props) => <ReadPart {...props} server={server} /> },
		]);
		preferenceSection(own, {
			name: "read-aloud",
			title: messages.message("title"),
			icon: SpeakerIcon,
			component: () => <VoiceSection server={server} />,
		});
		pageHold(own, () => <NewsHold server={server} />);
		pageHold(own, () => <WarmHold server={server} />);
	});
	pageHold(self, StopWithPage);
	self.contribute(Translations, messages.translations);
});

/** Some browsers go on speaking after their page is gone. */
function StopWithPage() {
	useEffect(() => {
		const stop = () => stopReading();
		window.addEventListener("pagehide", stop);
		return () => {
			window.removeEventListener("pagehide", stop);
			stop();
		};
	}, []);
	return null;
}

/** A second click within this time makes it a double click, which selects a word. */
const DOUBLE_CLICK = 250;

/** What a click does something else on, or an open box that the click closes. */
const CONTROLS = "a, button, input, label, summary, textarea, fieldset, [role=button], [role=checkbox]";
const OPEN_BOX = ":is([role=dialog], [role=menu], [role=listbox])[data-open]";

function ReadPart({ answer: { key }, server }: AnswerPartProps & { server: ServerVoiceOf }) {
	const { t } = useMessages(messages);
	const host = useHost();
	const [, setNews] = usePageSlot(News);
	const [reading, setReading] = useState<"off" | "playing" | "paused">("off");
	const here = useRef<HTMLDivElement>(null);
	/** What was being said when it paused. */
	const last = useRef<Step>(undefined);
	const stop = useRef<() => void>(undefined);
	// An answer that leaves the page takes its reading along.
	useEffect(() => () => stop.current?.(), []);

	function stepsIn(answer: Element): Step[] {
		const names = { code: t("code"), diagram: t("diagram"), table: t("table"), formula: t("formula") };
		return stepsOf({ answer, names });
	}
	function choice() {
		return choiceOf({ picked: slotOf(host, Picked).read(), rate: slotOf(host, Rate).read() });
	}
	/** Has the voice ready by the press, from the moment a pointer or the focus is on the button. */
	function prepare() {
		const answer = here.current!.closest("[data-transcript-answer]")!;
		const step = last.current ?? stepsIn(answer)[0];
		if (reading !== "playing" && step !== undefined) {
			server.prepare({ text: step.say, choice: choice().server });
		}
	}
	function play({ answer, start }: { answer: Element; start: Step | undefined }) {
		stop.current = read({
			answer,
			stepsIn: () => stepsIn(answer),
			start,
			// Read at every sentence, so a new choice applies at once.
			speaker: ({ signal }) =>
				server.speaker({
					choice: () => choice().server,
					browser: browserSpeaker({ voice: () => choice().browser, signal }),
					signal,
				}),
			moved: (step) => {
				last.current = step;
			},
			ended: (how) => {
				if (how === "done") {
					last.current = undefined;
				}
				setReading(how === "done" ? "off" : "paused");
				setNews(how === "failed" || how === "no-voice" ? how : "read");
			},
		});
		setReading("playing");
		slotOf(host, Used).set(true);
		setNews("none");
	}
	function press() {
		const answer = here.current!.closest<HTMLElement>("[data-transcript-answer]")!;
		if (reading === "playing") {
			stop.current?.();
			return;
		}
		// The whole answer, so a digest opens first.
		unfold({ answer });
		play({ answer, start: last.current });
	}

	/*
	 * A click on a sentence, or on a block said by its name, reads from there, whether or not it was reading. It reads
	 * what shows, so on a TL;DR it stops at the folded details. A click that selects, or that clears a selection or
	 * closes a box, only does that.
	 */
	const startAt = useEffectEvent(({ clientX: x, clientY: y, target }: MouseEvent) => {
		const answer = here.current?.closest("[data-transcript-answer]");
		if (!answer) {
			return undefined;
		}
		const start = stepsIn(answer).find(({ block, range }) =>
			range === undefined
				? block.contains(target as Node)
				: [...range.getClientRects()].some(
						({ left, right, top, bottom }) => x >= left && x <= right && y >= top - 3 && y <= bottom + 3,
					),
		);
		if (start === undefined) {
			return undefined;
		}
		// Made while the second click may still come.
		server.prepare({ text: start.say, choice: choice().server });
		return () => {
			if (getSelection()?.toString().trim() === "") {
				play({ answer, start });
			}
		};
	});
	useEffect(() => {
		const answer = here.current!.closest<HTMLElement>("[data-transcript-answer]");
		if (answer === null) {
			return;
		}
		const over = new AbortController();
		const { signal } = over;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let busy = false;
		answer.addEventListener(
			"pointerdown",
			() => {
				clearTimeout(timer);
				busy = getSelection()?.toString().trim() !== "" || document.querySelector(OPEN_BOX) !== null;
			},
			{ capture: true, signal },
		);
		answer.addEventListener(
			"click",
			(event) => {
				if (!busy && event.detail === 1 && !(event.target as Element).closest(CONTROLS)) {
					timer = setTimeout(startAt(event) ?? (() => {}), DOUBLE_CLICK);
				}
			},
			{ signal },
		);
		return () => {
			clearTimeout(timer);
			over.abort();
		};
	}, []);

	const label = t(reading === "playing" ? "pause" : reading === "paused" ? "resume" : "read");
	// The box the chat scrolls in. A row out of sight isn't drawn, so nothing in the row could stay in the corner.
	const chat = reading === "playing" ? here.current?.closest("[data-transcript-scroller]")?.parentElement : undefined;
	return (
		<div className={styles.place} data-continuo-read={reading} data-continuo-read-answer={key} ref={here}>
			<ReadButton
				className={styles.read!}
				hint={reading === "off" ? t("readHint") : label}
				label={label}
				onClick={press}
				onFocus={prepare}
				onPointerEnter={prepare}
			>
				{reading === "playing" ? <PauseIcon /> : <SpeakerIcon />}
			</ReadButton>
			{chat
				? createPortal(
						<div className={styles.corner} data-continuo-read-corner="">
							<ReadButton className={styles.pause!} hint={label} label={label} onClick={press}>
								<PauseIcon />
							</ReadButton>
						</div>,
						chat,
					)
				: null}
		</div>
	);
}

function ReadButton({
	label,
	hint,
	children,
	...props
}: {
	label: string;
	hint: string;
	className: string;
	onClick: () => void;
	onFocus?: () => void;
	onPointerEnter?: () => void;
	children: ReactNode;
}) {
	const narrow = useNarrowViewport();
	return (
		<Tooltip.Root disabled={narrow}>
			<Tooltip.Trigger
				render={
					<IconButton
						{...props}
						aria-label={label}
						// The focus stays where it is, as with Copy beside it: a phone's keyboard stays up.
						onMouseDown={(event) => event.preventDefault()}
						onPointerDown={(event) => event.preventDefault()}
					/>
				}
			>
				{children}
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner side="top">
					<Tooltip.Popup>{hint}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}

/** Google's Material Symbols, Apache-2.0, as Pi Roam's own icons, which has none of these for plugins. */
function SpeakerIcon() {
	return (
		<svg aria-hidden="true" fill="currentColor" height="20" viewBox="0 -960 960 960" width="20">
			<path d="M552-152v-75q86-23 139-93.26 53-70.25 53-159.5 0-89.24-53.5-158.74Q637-708 552-734v-75q116 25 190 117t74 211q0 119-73.5 211.5T552-152ZM144-385v-192h144l192-192v576L288-385H144Zm408 55v-302q45.12 20.4 70.56 61.2Q648-530 648-480.52q0 48.52-25.44 89.23Q597.12-350.59 552-330ZM408-595l-90 90H216v48h102l90 90v-228Zm-91 113Z" />
		</svg>
	);
}

function PauseIcon() {
	return (
		<svg aria-hidden="true" fill="currentColor" height="20" viewBox="0 -960 960 960" width="20">
			<path d="M528-192v-576h240v576H528Zm-336 0v-576h240v576H192Zm408-72h96v-432h-96v432Zm-336 0h96v-432h-96v432Zm0-432v432-432Zm336 0v432-432Z" />
		</svg>
	);
}
