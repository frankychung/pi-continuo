// The browser's own voices, by the Web Speech API: what reads where Pi Roam's server has none, or if picked.

import { NoVoice, type Say } from "./reading.ts";

/**
 * Right after a cancel, WebKit tells the next utterance that it ended while it is still being said: the news of the one
 * cut off comes late. So nothing is said for this long after a cancel.
 */
const CANCEL_SETTLES = 150;

/** Browsers load their voices late: how long the first reading waits for them. */
const VOICES_WAIT = 1500;

/** What to read with. Without a `voice` the browser takes its own for `lang`. */
export type Reader = { voice?: SpeechSynthesisVoice; lang: string };

/**
 * The voice to read with: the one the person picked, else one that works on this device, the default for the page's
 * language first. An online voice sends the text away, so it is only ever one they picked. A browser that has none is
 * left to choose by itself: Safari and Pi Roam's app then use the better, downloaded form of a voice, which they don't
 * list.
 */
export function voiceFor({ picked }: { picked: string }): Reader | undefined {
	const voices = speechSynthesis.getVoices();
	const local = voices.filter(({ localService }) => localService);
	const language = (document.documentElement.lang || navigator.language).slice(0, 2);
	const chosen = voices.find(({ voiceURI }) => voiceURI === picked);
	if (chosen !== undefined) {
		return { voice: chosen, lang: chosen.lang };
	}
	const own =
		local.find((voice) => voice.default && voice.lang.startsWith(language)) ??
		local.find((voice) => voice.default) ??
		local.find(({ lang }) => lang.startsWith(language)) ??
		local[0];
	if (own === undefined) {
		return undefined;
	}
	return local.length === voices.length ? { lang: own.lang } : { voice: own, lang: own.lang };
}

/** What is being said. Chrome forgets an utterance nothing holds, and then never says that it ended. */
export let speaking: SpeechSynthesisUtterance | undefined;

let cancelledAt = Number.NEGATIVE_INFINITY;

/** Says with the browser's voice until `signal` ends. The voice is asked for at every text, so a new choice applies. */
export function browserSpeaker({
	voice,
	signal,
}: {
	voice: () => { picked: string; rate: number };
	signal: AbortSignal;
}): Say {
	signal.addEventListener(
		"abort",
		() => {
			speechSynthesis.cancel();
			cancelledAt = performance.now();
		},
		{ once: true },
	);
	return async ({ text }) => {
		if (speechSynthesis.getVoices().length === 0) {
			await new Promise((done) => {
				speechSynthesis.addEventListener("voiceschanged", done, { once: true, signal });
				setTimeout(done, VOICES_WAIT);
			});
		}
		const settles = cancelledAt + CANCEL_SETTLES - performance.now();
		if (settles > 0) {
			await new Promise((done) => setTimeout(done, settles));
		}
		if (signal.aborted) {
			return;
		}
		const { picked, rate } = voice();
		const reader = voiceFor({ picked });
		if (reader === undefined) {
			throw new NoVoice();
		}
		await new Promise<void>((done, failed) => {
			const utterance = new SpeechSynthesisUtterance(text);
			utterance.voice = reader.voice ?? null;
			utterance.lang = reader.lang;
			utterance.rate = rate;
			utterance.onend = () => done();
			utterance.onerror = ({ error }) => failed(new Error(`The browser's voice failed: ${error}`));
			speaking = utterance;
			speechSynthesis.speak(utterance);
		});
	};
}
