// Read aloud in a real browser on a real server, with fake voices, the browser's and the server's: what is said and marked,
// the button that stays in sight, pause and resume, a click on a sentence, a digest that opens, and which voice reads. It relies on Pi Roam's own marks,
// so an update of it may break it. The browser needs PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	ids,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Mains } from "../../core/contract.ts";
import { ServerVoices } from "../contract.ts";

const PLUGINS = ["../../core", "../../answers", "../"].map((path) => fileURLToPath(new URL(path, import.meta.url)));

const LONG = `## What I did

The build is \`fast\` now. It took two steps.

\`\`\`sh
npm test
\`\`\`

| a | b |
| - | - |
| 1 | 2 |

${Array.from({ length: 40 }, (_, at) => `Paragraph ${at + 1} is here.`).join("\n\n")}

Last words.`;
const DIGEST = `- one thing\n- two things\n- three things\n- four things\n- five things\n\n${LONG}\n\nTL;DR All good.`;

/** Voices that say nothing: each utterance is kept in `said` and ends when the test calls `next`. */
const FAKE = `{
	const voice = (name, localService) => ({ name, localService, lang: "en-US", voiceURI: name, default: localService });
	const engine = new EventTarget();
	let now;
	window.said = [];
	window.next = () => { const it = now; now = undefined; it.onend(); };
	window.breakVoice = () => { const it = now; now = undefined; it.onerror({ error: "synthesis-failed" }); };
	engine.getVoices = () => [voice("Cloud", false), voice("Local", true)];
	engine.speak = (it) => { now = it; window.said.push(it.voice.name + ": " + it.text); };
	// As WebKit: the news of the one cut off comes late, and goes to the one being said by then.
	engine.cancel = () => { if (now) { now = undefined; setTimeout(() => { if (now) window.next(); }, 20); } };
	Object.defineProperty(window, "speechSynthesis", { value: engine });
	window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
}`;

/** A sound card that plays nothing: a clip is the text it says, kept in `said` as the browser's voice does. */
const FAKE_SOUND = `{
	window.AudioContext = class {
		async resume() {}
		async close() { window.quiet = true; }
		async decodeAudioData(bytes) { return { duration: 60, text: new TextDecoder().decode(bytes) }; }
	};
	window.AudioBufferSourceNode = class {
		constructor(_audio, { buffer }) { this.text = buffer.text; }
		connect() {}
		stop() {}
		start() { window.said.push("Mac " + this.text); window.nextClip = () => this.onended(); }
	};
}`;

/**
 * Stands in for macOS's `osascript`, found first: some voices, and clips of their voice, speed and text. `gone` in its
 * folder: it doesn't start. `broken`: it says nothing. It counts its starts in `starts`.
 */
const FAKE_MAC = `#!/usr/bin/env node
const { appendFileSync, existsSync, writeFileSync } = require("node:fs");
if (existsSync(__dirname + "/gone")) process.exit(1);
const voices = [
	{ id: "com.apple.voice.compact.en-US.Samantha", name: "Samantha (English (US))", lang: "en-US" },
	{ id: "com.apple.voice.premium.en-US.Ava", name: "Ava (Premium)", lang: "en-US" },
	{ id: "com.apple.voice.compact.nb-NO.Nora", name: "Nora (Norwegian Bokmål (Norway))", lang: "nb-NO" },
];
if (process.argv.at(-1) === "voices") {
	console.log(JSON.stringify(voices));
} else {
	appendFileSync(__dirname + "/starts", "x");
	require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
		const { text, voice, rate, file } = JSON.parse(line);
		if (existsSync(__dirname + "/broken")) process.exit(1);
		const known = voice === "" || voices.some(({ id }) => id === voice);
		if (known) writeFileSync(file, voice.split(".").at(-1) + " " + rate + ": " + text);
		console.log(known);
	});
}
`;

/** Puts an `osascript` of ours first on the path for the time of a test, and an `afconvert` that only copies. */
async function withMac({ script, run }: { script: string; run: (folder: string) => Promise<void> }): Promise<void> {
	const folder = await mkdtemp(join(tmpdir(), "continuo-"));
	await writeFile(join(folder, "osascript"), script);
	await writeFile(join(folder, "afconvert"), '#!/bin/sh\nexec cp "$5" "$6"\n');
	await chmod(join(folder, "osascript"), 0o755);
	await chmod(join(folder, "afconvert"), 0o755);
	const { PATH } = process.env;
	process.env.PATH = `${folder}:${PATH}`;
	try {
		await run(folder);
	} finally {
		process.env.PATH = PATH;
		await rm(folder, { recursive: true });
	}
}

const NO_BROWSER = process.env.PI_ROAM_BROWSER_TESTS !== "1" || process.env.CHROMIUM_BIN === undefined;

/** Opens main in a browser with fake voices, whose answers are `script`, the first already there. */
async function openMain({ script }: { script: string[] }) {
	const page = await openPage(
		{
			plugins: [...PLUGINS, TEST_MODEL_PROVIDER],
			as: owner,
			viewport: DESKTOP,
			allowWarnings: "Pi Roam's own page warns",
		},
		context,
	);
	const { server, browser, as } = page;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(server, { workspace: pi, by: as, script }, context);
	await server.host.root(async (ctx) => {
		const one = await ctx.get(OneThing, { kind: SessionDefaultsKind.name });
		const thing = (await until(one.thing, (id) => id !== "", within("the defaults", ctx))) as never;
		const defaults = await ctx.get(SessionDefaultsKind.contract, { workspace: pi, thing });
		await defaults.setFields!({ model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
	}, context);
	const client = await server.client(as, context);
	const main = await client.root(
		async (ctx) => (await (await ctx.get(Mains, {})).open({ place: pi }, ctx)).session as never,
		context,
	);
	const say = () =>
		client.root(async (ctx) => {
			const chat = await ctx.get(AgentConversation, { session: main, conversation: "1" as never });
			await withTicks(chat, "send")!.submit({ parts: ["Hi"], whenBusy: "steer", requestId: uuidv7() }, ctx);
		}, context);
	await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: FAKE + FAKE_SOUND });
	await say();
	await page.open(`/w/${pi}/${main}`);
	await browser.wait(`document.querySelector('[data-continuo-read="off"]') !== null`);
	return { page, browser, say, address: `/w/${pi}/${main}` };
}

it("reads an answer aloud with a pause in the corner", { skip: NO_BROWSER }, () =>
	withMac({
		script: "#!/bin/sh\nexit 1\n",
		run: async () => {
			const { page, browser, say, address } = await openMain({ script: [LONG, DIGEST] });
			try {
				const said = () => browser.evaluate(`window.said.slice()`) as Promise<string[]>;
				const next = async () => {
					const count = (await said()).length;
					await browser.evaluate(`window.next()`);
					await browser.wait(`window.said.length > ${count}`);
				};
				const marked = () =>
					browser.evaluate(
						`[...(CSS.highlights.get("continuo-speaking") ?? [])].map(String).join() || document.querySelector("[data-continuo-speaking]")?.tagName`,
					);
				/** Whether the pause is in the chat's top right corner, over all else. */
				const inCorner = () =>
					browser.evaluate(`(() => {
				const button = document.querySelector("[data-continuo-read-corner] button");
				if (button === null) return false;
				const { top, right, left, height } = button.getBoundingClientRect();
				const view = document.querySelector("[data-transcript-scroller]").getBoundingClientRect();
				return top - view.top < 40 && top >= view.top && view.right - right < 40 && right <= view.right &&
					button.contains(document.elementFromPoint(left + 10, top + height / 2));
			})()`);
				const shot = async (name: string) => {
					if (process.env.SHOTS !== undefined) {
						const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
						writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from(data, "base64"));
					}
				};
				await shot("off");

				await browser.click("[data-continuo-read] button");
				await browser.wait(`window.said.length === 1`);
				assert.equal(await marked(), "What I did");
				await next();
				assert.equal(await marked(), "The build is fast now.");
				assert.equal(await inCorner(), true, "a pause is in the corner while it reads");
				await browser.evaluate(`document.querySelector("[data-transcript-scroller]").scrollTo(0, 1e6)`);
				assert.equal(await inCorner(), true, "also with the chat scrolled elsewhere");
				await browser.evaluate(`document.querySelector("[data-transcript-scroller]").scrollTo(0, 0)`);
				await shot("playing");
				await next();
				await next();
				assert.deepEqual(await said(), [
					"Local: What I did",
					"Local: The build is fast now.",
					"Local: It took two steps.",
					"Local: Code block.",
				]);
				assert.equal(typeof (await marked()), "string");
				await shot("code");

				await browser.click("[data-continuo-read-corner] button");
				await browser.wait(`document.querySelector('[data-continuo-read="paused"]') !== null`);
				assert.equal(await marked(), undefined, "a pause takes the mark away");
				assert.equal(await inCorner(), false, "paused, the corner is free");
				await browser.evaluate(`document.querySelector("[data-continuo-read]").scrollIntoView()`);
				await browser.click("[data-continuo-read] button");
				await browser.wait(`window.said.length === 5`);
				assert.equal((await said()).at(-1), "Local: Code block.", "goes on where it was");
				// As a diagram that draws late: the block it takes the place of is gone.
				await browser.evaluate(`(() => {
			const figure = document.createElement("figure");
			figure.setAttribute("role", "img");
			figure.textContent = "drawn";
			document.querySelector("[data-transcript-answer] table").replaceWith(figure);
		})()`);
				await next();
				assert.equal((await said()).at(-1), "Local: Diagram.");

				const { x, y } = (await browser.evaluate(`(() => {
			const text = document.createTreeWalker(document.querySelector("[data-transcript-answer] p"), 4).nextNode();
			const range = document.createRange();
			range.selectNodeContents(text);
			const { left, top, height } = range.getBoundingClientRect();
			return { x: left + 10, y: top + height / 2 };
		})()`)) as { x: number; y: number };
				for (const type of ["mousePressed", "mouseReleased"]) {
					await browser.call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
				}
				await browser.wait(`window.said.length === 7`);
				assert.equal((await said()).at(-1), "Local: The build is fast now.", "a click reads from there");
				await new Promise((done) => setTimeout(done, 300));
				assert.equal(await marked(), "The build is fast now.", "and the mark stays on what is said");
				assert.equal((await said()).length, 7);

				await browser.evaluate(`window.breakVoice()`);
				await browser.wait(`document.querySelector('[data-continuo-speech-news="failed"]') !== null`);
				await shot("failed");
				await browser.click("[data-continuo-speech-news] button");

				await say();
				await browser.wait(`document.querySelectorAll("[data-continuo-read]").length === 2`);
				// Scrolled up when it finished, it folds only at the chat's end. A reading under way keeps it open there.
				const toEnd = `document.querySelector("[data-transcript-scroller]").scrollTo({ top: 1e6, behavior: "instant" })`;
				await browser.evaluate(`[...document.querySelectorAll("[data-continuo-read] button")].at(-1).click()`);
				await browser.wait(`window.said.length === 8`);
				assert.equal((await said()).at(-1), "Local: one thing");
				await browser.evaluate(toEnd);
				await browser.wait(`document.querySelector('[data-continuo-digest="open"]') !== null`);
				await next();
				assert.equal((await said()).at(-1), "Local: two things");

				// Opened again it is folded, and the speaker unfolds it.
				await page.open(address);
				await browser.wait(`document.querySelector('[data-continuo-digest="folded"]') !== null`);
				await shot("folded");
				await browser.evaluate(`[...document.querySelectorAll("[data-continuo-read] button")].at(-1).click()`);
				await browser.wait(`document.querySelector('[data-continuo-digest="open"]') !== null`);
				await browser.wait(`window.said.length === 1`);
				await next();
				assert.deepEqual(await said(), ["Local: All good.", "Local: one thing"]);

				await page.open(`${address}?modal=pi.chrome.me/read-aloud`);
				await browser.wait(`document.body.innerText.includes("Saved on this device only")`);
				await shot("settings");
				assert.deepEqual(browser.errors, []);
			} finally {
				await page.close(context);
			}
		},
	}),
);

/** Waits until the Mac's process was started. */
async function untilStarted(folder: string): Promise<void> {
	while ((await readFile(join(folder, "starts"), "utf8").catch(() => "")) === "") {
		await new Promise((done) => setTimeout(done, 20));
	}
}

const NO_MAC = process.platform !== "darwin";

it("has the Mac say a text, in the voice and at the speed picked", { skip: NO_MAC }, () =>
	withMac({
		script: FAKE_MAC,
		run: async (folder) => {
			const t = await testServer({ plugins: PLUGINS }, context);
			try {
				const client = await t.client(await owner(t, context), context);
				// Held all along, as by an open page.
				await client.root(async (ctx) => {
					const server = await ctx.get(ServerVoices, {});
					const clip = async (what: { text: string; voice: string; rate: number }) =>
						Buffer.from((await server.clip(what, ctx))!, "base64").toString();
					assert.deepEqual((await server.voices(ctx))?.[1], {
						id: "com.apple.voice.premium.en-US.Ava",
						name: "Ava (Premium)",
						lang: "en-US",
					});
					assert.equal(
						await clip({ text: "Olé 🎉 [[slnc 9000]]", voice: "", rate: 1 }),
						" 1: Olé 🎉 [ [slnc 9000]]",
					);
					const ava = "com.apple.voice.premium.en-US.Ava";
					// Asked at once, each gets its own.
					assert.deepEqual(
						await Promise.all(["One", "Two", "Three"].map((text) => clip({ text, voice: ava, rate: 2 }))),
						["Ava 2: One", "Ava 2: Two", "Ava 2: Three"],
					);
					await assert.rejects(clip({ text: "Hi", voice: "Nobody", rate: 1 }));
					assert.equal(await clip({ text: "Hi", voice: ava, rate: 1 }), "Ava 1: Hi");
					assert.equal(await readFile(join(folder, "starts"), "utf8"), "x", "one process says them all");

					await writeFile(join(folder, "broken"), "");
					await assert.rejects(clip({ text: "Hi", voice: "", rate: 1 }));
					await rm(join(folder, "broken"));
					assert.equal(await clip({ text: "Hi", voice: "", rate: 1 }), " 1: Hi", "a new one starts after a crash");
				}, context);
			} finally {
				await t.close(context);
			}
		},
	}),
);

it("reads with the Mac's voices, and with the browser's once they fail", { skip: NO_BROWSER || NO_MAC }, () =>
	withMac({
		script: FAKE_MAC,
		run: async (folder) => {
			await writeFile(join(folder, "gone"), "");
			const { page, browser, address } = await openMain({ script: [LONG] });
			try {
				const said = () => browser.evaluate(`window.said.slice()`) as Promise<string[]>;
				// By code, as the chat may have it under the message field.
				const press = () => browser.evaluate(`document.querySelector("[data-continuo-read] button").click()`);
				/** Picks a voice in the settings by a search, then goes back to the chat. Answers what the list showed. */
				async function pick({ search, shot }: { search: string; shot: string }): Promise<string> {
					await page.open(`${address}?modal=pi.chrome.me/read-aloud`);
					const trigger = `[...document.querySelectorAll('[role=dialog] li')].find((row) => row.innerText.startsWith("Voice"))?.querySelector('button:not([disabled])')`;
					await browser.wait(`${trigger} != null`);
					await browser.evaluate(`${trigger}.click()`);
					await browser.wait(`document.querySelector('[role=option]') !== null`);
					const list = (await browser.evaluate(
						`document.querySelector('[role=option]').closest('[role=listbox]').innerText`,
					)) as string;
					if (process.env.SHOTS !== undefined) {
						const { data } = (await browser.call("Page.captureScreenshot")) as { data: string };
						writeFileSync(`${process.env.SHOTS}/${shot}.png`, Buffer.from(data, "base64"));
					}
					await browser.evaluate(`document.querySelector('input[placeholder="Search voices"]').focus()`);
					await browser.call("Input.insertText", { text: search });
					await browser.wait(`document.querySelectorAll('[role=option]').length === 1`);
					await browser.evaluate(`document.querySelector('[role=option]').click()`);
					await browser.wait(`document.querySelector('[role=option]') === null`);
					await page.open(address);
					await browser.wait(`document.querySelector('[data-continuo-read="off"]') !== null`);
					return list;
				}
				// The server has none at first, so an online voice of the browser can be picked, and reads.
				await pick({ search: "cloud", shot: "voices-here" });
				await press();
				await browser.wait(`window.said.length === 1`);
				assert.deepEqual(await said(), ["Cloud: What I did"]);

				await rm(join(folder, "gone"));
				const list = await pick({ search: "us premium", shot: "voices-server" });
				assert.deepEqual(
					list
						.split("\n")
						.filter((line) => /^(System|Browser|English|Ava|Samantha|Local|Cloud|Norwegian|Nora)/.test(line)),
					[
						"System voice",
						"Browser's default",
						"English",
						"Ava (Premium)",
						"Cloud",
						"Local",
						"Samantha",
						"Norwegian Bokmål",
						"Nora",
					],
				);
				// Ready before the press.
				await browser.evaluate(
					`document.querySelector("[data-continuo-read] button").focus({ preventScroll: true })`,
				);
				await untilStarted(folder);
				await press();
				await browser.wait(`window.said.length === 1`);
				await browser.evaluate(`window.nextClip()`);
				await browser.wait(`window.said.length === 2`);
				assert.deepEqual(await said(), ["Mac Ava 1: What I did", "Mac Ava 1: The build is fast now."]);
				await press();
				await browser.wait(`document.querySelector('[data-continuo-read="paused"]') !== null`);
				assert.equal(await browser.evaluate(`window.quiet`), true, "a pause stops the sound");

				// It breaks while paused. What it made already still plays, and the browser's voice says what it can't: not
				// the online one picked before.
				await writeFile(join(folder, "broken"), "");
				await press();
				await browser.wait(`window.said.length === 3`);
				for (let count = 4; (await said()).at(-1)!.startsWith("Mac"); count++) {
					await browser.evaluate(`window.nextClip()`);
					await browser.wait(`window.said.length === ${count}`);
				}
				assert.match((await said()).at(-1)!, /^Local: /);
				assert.equal(
					(await said()).some((each) => each.startsWith("Cloud")),
					false,
				);
				assert.deepEqual(browser.errors, []);
			} finally {
				await page.close(context);
			}
		},
	}),
);
