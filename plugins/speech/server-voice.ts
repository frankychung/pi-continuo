// Reads with the voices of the computer Pi Roam's server runs on: clips the page asks the server for, and plays itself.

import type { Say } from "./reading.ts";

export type ServerVoice = { id: string; name: string; lang: string };
export type ServerVoiceOf = ReturnType<typeof serverVoiceOf>;

/** What to read with: a voice of the server, empty for its system's own, or undefined to read with the browser's. */
export type Choice = { voice: string | undefined; rate: number };

/** How many sentences are made ahead. */
const AHEAD = 2;

/** How many clips are kept, for a sentence that is read again. */
const KEPT = 8;

/** After a failure the browser's voices read for this long, so nobody waits for the server at every sentence. */
const FAILURE_LASTS = 60_000;

/** How long a clip may go on past its end, before the sound counts as stuck. */
const STUCK = 2000;

/** `voices` and `clip` ask the server, as in `contract.ts`. */
export function serverVoiceOf({
	voices,
	clip,
}: {
	voices: () => Promise<readonly ServerVoice[] | null>;
	clip: (what: { text: string; voice: string; rate: number }) => Promise<string | null>;
}) {
	const clips = new Map<string, Promise<string | null>>();
	/** Once the server said that it has none. */
	let none = false;
	let failedAt = Number.NEGATIVE_INFINITY;

	function clipOf({ text, voice, rate }: { text: string; voice: string; rate: number }): Promise<string | null> {
		const key = JSON.stringify([voice, rate, text]);
		const made = clips.get(key);
		if (made !== undefined) {
			return made;
		}
		const making = clip({ text, voice, rate });
		// One made ahead may fail unseen: it counts once it is its turn, and is made again after.
		making.catch(() => clips.delete(key));
		clips.set(key, making);
		for (const old of [...clips.keys()].slice(0, -KEPT)) {
			clips.delete(old);
		}
		return making;
	}
	function usable(voice: string | undefined): voice is string {
		return voice !== undefined && !none && performance.now() - failedAt > FAILURE_LASTS;
	}

	/** Makes a clip that is likely wanted next, so it starts at once. */
	function prepare({ text, choice: { voice, rate } }: { text: string; choice: Choice }): void {
		if (usable(voice)) {
			void clipOf({ text, voice, rate });
		}
	}

	/**
	 * Says with the server's voice until `signal` ends, and with `browser` where it has none, or from the first sentence
	 * on that it fails at. To be called right in a press or a click: browsers let no sound start otherwise.
	 */
	function speaker({ choice, browser, signal }: { choice: () => Choice; browser: Say; signal: AbortSignal }): Say {
		const audio = new AudioContext();
		void audio.resume();
		// Closing it also stops what is playing.
		signal.addEventListener("abort", () => void audio.close(), { once: true });

		/** One after the other, so a click elsewhere never waits for more than one of them. */
		async function makeAhead({ texts, voice, rate }: { texts: readonly string[]; voice: string; rate: number }) {
			for (const text of texts) {
				if (signal.aborted) {
					return;
				}
				await clipOf({ text, voice, rate }).catch(() => {});
			}
		}
		/** Whether it was said, or needn't be any more. */
		async function said({
			text,
			next,
			voice,
			rate,
		}: {
			text: string;
			next: readonly string[];
			voice: string;
			rate: number;
		}): Promise<boolean> {
			const base64 = await clipOf({ text, voice, rate });
			if (base64 === null) {
				none = true;
				return false;
			}
			if (signal.aborted) {
				return true;
			}
			const buffer = await audio.decodeAudioData(Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0)).buffer);
			if (signal.aborted) {
				return true;
			}
			void makeAhead({ texts: next.slice(0, AHEAD), voice, rate });
			await new Promise<void>((done, failed) => {
				const source = new AudioBufferSourceNode(audio, { buffer });
				const stuck = setTimeout(
					() => {
						source.stop();
						failed(new Error("The sound is stuck."));
					},
					buffer.duration * 1000 + STUCK,
				);
				source.onended = () => {
					clearTimeout(stuck);
					done();
				};
				source.connect(audio.destination);
				source.start();
			});
			return true;
		}
		return async ({ text, next }) => {
			const { voice, rate } = choice();
			if (usable(voice)) {
				try {
					if (await said({ text, next, voice, rate })) {
						return;
					}
				} catch (error) {
					if (signal.aborted) {
						return;
					}
					console.warn("continuo: the server's voice failed, so the browser's reads on.", error);
					failedAt = performance.now();
				}
			}
			await browser({ text, next });
		};
	}
	return { voices, prepare, speaker, reads: () => !none };
}
