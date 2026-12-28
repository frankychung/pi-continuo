// Reads an answer aloud, sentence by sentence, each marked while it is said, as in continuo.
// What there is to say is read from the page, by Pi Roam's own marks on it, so it is what shows.

/** One thing to say: a sentence, marked by its range, or a block said by its name, marked whole with a pause after it. */
export type Step = { say: string; block: HTMLElement; range?: Range; pause: number };

/** The words said for what can't be read. */
export type Names = { code: string; diagram: string; table: string; formula: string };

/** How a reading ended: at the answer's end, by a pause or another reading, by the browser, or for want of a voice. */
export type Ended = "done" | "stopped" | "failed" | "no-voice";

/** Says a text, and is done once it is said. `next`: what follows, to get ready for. */
export type Say = (what: { text: string; next: readonly string[] }) => Promise<void>;

/** There is no voice to say it with. */
export class NoVoice extends Error {}

/** An answer's parts with words: its text, and what a plugin drew in its place. */
const PARTS = "[data-transcript-markdown], [data-transcript-drawn]";
const BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, td, dt, dd, summary, legend, label";
/** Buttons between the blocks. One among words, as a file's chip, is read. */
const SILENT = `button:not(:is(${BLOCKS}) button), svg, [aria-hidden="true"]`;

const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });

/** What there is to say of an answer now, top to bottom. */
export function stepsOf({ answer, names }: { answer: Element; names: Names }): Step[] {
	const steps: Step[] = [];
	let words: { node: Text; say: string }[] = [];

	/** The place of a character of `words` on the page. A formula's name is longer or shorter than what it stands for. */
	function place(at: number): [Text, number] {
		let left = at;
		for (const { node, say } of words) {
			if (left <= say.length) {
				return [node, Math.min(left, node.length)];
			}
			left -= say.length;
		}
		throw new RangeError("Past the words.");
	}
	/** Cuts the words so far, all of one block, into sentences. */
	function cut(block: HTMLElement): void {
		for (const { segment, index } of sentences.segment(words.map(({ say }) => say).join(""))) {
			if (/[\p{L}\p{N}]/u.test(segment)) {
				const range = document.createRange();
				range.setStart(...place(index + segment.length - segment.trimStart().length));
				range.setEnd(...place(index + segment.trimEnd().length));
				steps.push({ say: segment.trim(), block, range, pause: 0 });
			}
		}
		words = [];
	}
	function walk(node: Node, block: HTMLElement): void {
		if (node instanceof Text) {
			words.push({ node, say: node.data });
			return;
		}
		if (!(node instanceof HTMLElement) || node.matches(SILENT) || !node.checkVisibility()) {
			return;
		}
		const whole = wholeOf({ element: node, names });
		if (whole !== undefined) {
			cut(block);
			steps.push({ ...whole, block: node });
		} else if (node.dataset.tex !== undefined) {
			const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
			if (text instanceof Text) {
				words.push({ node: text, say: names.formula });
			}
		} else if (node.matches(`br, ${BLOCKS}`)) {
			cut(block);
			for (const child of node.childNodes) {
				walk(child, node);
			}
			cut(node);
		} else {
			for (const child of node.childNodes) {
				walk(child, block);
			}
		}
	}
	for (const part of answer.querySelectorAll<HTMLElement>(PARTS)) {
		walk(part, part);
		cut(part);
	}
	return steps;
}

/** A block said by its name, and the time to look at it: longer the more lines it has. */
function wholeOf({ element, names }: { element: HTMLElement; names: Names }): Pick<Step, "say" | "pause"> | undefined {
	if (element.matches("[data-code-snippet]")) {
		const lines = element.querySelector("pre")?.textContent.split("\n").length ?? 10;
		return { say: names.code, pause: Math.min(6000, 1000 + lines * 150) };
	}
	if (element.matches('figure[role="img"]')) {
		return { say: names.diagram, pause: 3000 };
	}
	// The box a wide table scrolls in, which would cut off a mark around the table itself.
	if (element.matches("table, :has(> table)")) {
		return { say: names.table, pause: Math.min(6000, 1000 + element.querySelectorAll("tr").length * 300) };
	}
	return undefined;
}

/** Where `step` is among `steps`, read from the page again since: -1 once it is gone. */
function placeOf({ step, steps }: { step: Step; steps: readonly Step[] }): number {
	return steps.findIndex(
		({ block, say, range }) =>
			block === step.block &&
			say === step.say &&
			range?.startContainer === step.range?.startContainer &&
			range?.startOffset === step.range?.startOffset,
	);
}

/** Stops the reading going on, if any: there is one at a time on the page. */
export let stopReading = (): void => {};

/**
 * Reads `answer` from `start` on, its top without one, and answers how to stop it. `speaker` makes the voice, which is
 * quiet once `signal` ends. What there is to say is asked for at every step, by `stepsIn`: a diagram draws late, and a
 * digest folds and unfolds. The view follows only while the sentence it leaves is in sight: once the person scrolls
 * away it stays put, and once they are back it follows again.
 */
export function read({
	answer,
	stepsIn,
	start,
	speaker,
	moved,
	ended,
}: {
	answer: Element;
	stepsIn: () => Step[];
	start: Step | undefined;
	speaker: (on: { signal: AbortSignal }) => Say;
	moved: (step: Step) => void;
	ended: (how: Ended) => void;
}): () => void {
	stopReading();
	const over = new AbortController();
	const { signal } = over;

	function end(how: Ended): void {
		if (!signal.aborted) {
			over.abort();
			stopReading = () => {};
			unmark();
			ended(how);
		}
	}
	async function run(say: Say): Promise<void> {
		let steps = stepsIn();
		let index = start === undefined ? 0 : Math.max(0, placeOf({ step: start, steps }));
		let left: Step | undefined;
		while (!signal.aborted) {
			const step = steps[index];
			if (step === undefined) {
				end("done");
				return;
			}
			moved(step);
			unmark();
			mark(step);
			follow({ answer, step, left });
			await say({ text: step.say, next: steps.slice(index + 1).map(({ say }) => say) });
			await new Promise((done) => setTimeout(done, step.pause));
			steps = stepsIn();
			const at = placeOf({ step, steps });
			index = (at === -1 ? index : at) + 1;
			left = step;
		}
	}

	stopReading = () => end("stopped");
	run(speaker({ signal })).catch((error) => end(error instanceof NoVoice ? "no-voice" : "failed"));
	return () => end("stopped");
}

/** What covers the chat's edges, in pixels: its fade at the top, the floating buttons at the bottom. */
const COVERED = { top: 48, bottom: 96 };

/**
 * Brings a step into sight, unless the person scrolled away from the one said before it, `left`. The first may be far
 * up: a glide there could still be under way at the next sentence, which then would not follow.
 */
function follow({ answer, step, left }: { answer: Element; step: Step; left: Step | undefined }): void {
	const scroller = answer.closest("[data-transcript-scroller]");
	if (scroller === null) {
		return;
	}
	const view = scroller.getBoundingClientRect();
	const seen = (left?.range ?? left?.block)?.getBoundingClientRect();
	if (seen !== undefined && (seen.bottom < view.top || seen.top > view.bottom)) {
		return;
	}
	const said = (step.range ?? step.block).getBoundingClientRect();
	const above = said.top - (view.top + COVERED.top);
	const below = said.bottom - (view.bottom - COVERED.bottom);
	// One taller than the view shows its start.
	const top = above < 0 ? above : Math.max(0, Math.min(above, below));
	const glide = left !== undefined && !matchMedia("(prefers-reduced-motion: reduce)").matches;
	scroller.scrollBy({ top, behavior: glide ? "smooth" : "instant" });
}

/** A tint on a sentence, or an outline around a block. A browser without highlights outlines the sentence's block. */
function mark({ block, range }: Step): void {
	if (range !== undefined && "highlights" in CSS) {
		CSS.highlights.set("continuo-speaking", new Highlight(range));
	} else {
		block.dataset.continuoSpeaking = "";
	}
}

function unmark(): void {
	if ("highlights" in CSS) {
		CSS.highlights.delete("continuo-speaking");
	}
	document.querySelector("[data-continuo-speaking]")?.removeAttribute("data-continuo-speaking");
}
