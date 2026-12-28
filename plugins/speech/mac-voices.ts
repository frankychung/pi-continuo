// The Mac's voices, by its own speech system. A program of ours speaks to it in a process that stays, since loading a
// voice takes about a second, and a sentence after that a tenth. `say`, which starts anew each time, would always wait.

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

/** Longer than the longest text takes. */
const TIMEOUT = 30_000;

/**
 * JavaScript as macOS's `osascript` runs it. With `voices` it answers them all and ends. Else each line it reads is a
 * text to say into a file, and each it writes says whether that one worked, in order, until its input closes.
 */
const PROGRAM = `
ObjC.import("AppKit");
function run([what]) {
	const input = $.NSFileHandle.fileHandleWithStandardInput;
	const output = $.NSFileHandle.fileHandleWithStandardOutput;
	const answer = (value) => output.writeData($(JSON.stringify(value) + "\\n").dataUsingEncoding($.NSUTF8StringEncoding));
	const ids = () => ObjC.deepUnwrap($.NSSpeechSynthesizer.availableVoices);
	if (what === "voices") {
		answer(ids().map((id) => {
			const about = $.NSSpeechSynthesizer.attributesForVoice($(id));
			const [name, lang] = ["VoiceName", "VoiceLocaleIdentifier"].map((key) => ObjC.unwrap(about.objectForKey(key)));
			return { id, name, lang: lang.replace("_", "-") };
		}));
		return;
	}
	let unread = "";
	let voices = ids();
	let last;
	while (true) {
		const data = input.availableData;
		if (data.length === 0) {
			return;
		}
		const lines = (unread + ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding))).split("\\n");
		unread = lines.pop();
		for (const line of lines) {
			const { text, voice, rate, file } = JSON.parse(line);
			// It may have been downloaded since.
			if (voice !== "" && !voices.includes(voice)) {
				voices = ids();
				if (!voices.includes(voice)) {
					answer(false);
					continue;
				}
			}
			if (last === undefined || last.voice !== voice) {
				const speaker = $.NSSpeechSynthesizer.alloc;
				last = { voice, speaker: voice === "" ? speaker.init : speaker.initWithVoice($(voice)) };
				last.normal = last.speaker.rate;
			}
			last.speaker.rate = last.normal * rate;
			const began = last.speaker.startSpeakingStringToURL($(text), $.NSURL.fileURLWithPath(file));
			while (last.speaker.isSpeaking) {
				$.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.005));
			}
			answer(began);
		}
	}
}
`;
const PROGRAM_ARGS = ["-l", "JavaScript", "-e", PROGRAM];

const run = promisify(execFile);

/** All voices of this Mac, but Siri's: it lists none. */
export async function macVoices(): Promise<{ id: string; name: string; lang: string }[]> {
	const { stdout } = await run("osascript", [...PROGRAM_ARGS, "voices"], { timeout: TIMEOUT });
	return JSON.parse(stdout);
}

export type MacSpeaker = ReturnType<typeof macSpeakerOf>;

/** Says texts into clips, one at a time. Its process starts with the first one and ends with `stop`. */
export function macSpeakerOf() {
	let helper: ChildProcess | undefined;
	const waiting: { done: () => void; failed: (error: Error) => void }[] = [];

	function started(): ChildProcess {
		if (helper !== undefined) {
			return helper;
		}
		const child = spawn("osascript", PROGRAM_ARGS, { stdio: ["pipe", "pipe", "ignore"] });
		createInterface({ input: child.stdout }).on("line", (line) => {
			const { done, failed } = waiting.shift()!;
			if (line === "true") {
				done();
			} else {
				failed(new Error("continuo: the Mac can't say this, or not in this voice"));
			}
		});
		// Whatever ends it, the next text starts a new one.
		const ended = () => {
			if (helper === child) {
				helper = undefined;
				for (const { failed } of waiting.splice(0)) {
					failed(new Error("continuo: the Mac's voice ended"));
				}
			}
		};
		child.on("error", ended);
		child.on("close", ended);
		child.stdin.on("error", ended);
		helper = child;
		return child;
	}

	/** The text as an AAC file, in base64. An empty `voice` is the system's. `rate`: 1 is the voice's own speed. */
	async function clip({ text, voice, rate }: { text: string; voice: string; rate: number }): Promise<string> {
		const folder = await mkdtemp(join(tmpdir(), "continuo-speech-"));
		try {
			const file = join(folder, "clip.aiff");
			const child = started();
			const stuck = setTimeout(() => child.kill("SIGKILL"), TIMEOUT);
			try {
				await new Promise<void>((done, failed) => {
					waiting.push({ done, failed });
					// `[[…]]` is a command to the speech system, not words. All in ASCII, as a read may end inside a letter.
					const line = JSON.stringify({ text: text.replaceAll("[[", "[ ["), voice, rate, file }).replace(
						/[\u0080-\uffff]/g,
						(letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`,
					);
					child.stdin!.write(`${line}\n`);
				});
			} finally {
				clearTimeout(stuck);
			}
			// A tenth of the size, for a page far away, and in a form every browser plays.
			const small = join(folder, "clip.m4a");
			await run("afconvert", ["-f", "m4af", "-d", "aac", file, small], { timeout: TIMEOUT });
			return await readFile(small, "base64");
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	}
	return { clip, stop: () => void helper?.kill() };
}
