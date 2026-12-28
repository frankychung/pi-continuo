import { speechPlugin } from "./plugin.ts";

/** The texts people read, and the words said for what can't be read. */
export const messages = speechPlugin.messages({
	en: {
		read: "Read aloud",
		readHint: "Read aloud (or click a sentence to read from there)",
		pause: "Pause reading",
		resume: "Resume reading",
		code: "Code block.",
		diagram: "Diagram.",
		table: "Table.",
		formula: "formula",
		title: "Read aloud",
		voice: "Voice",
		speed: "Speed",
		search: "Search voices",
		noneFound: "No voice found",
		loading: "Loading voices…",
		systemVoice: "System voice",
		theServer: "where Pi Roam runs",
		deviceVoice: "Browser's default",
		thisDevice: "this device",
		onlineVoice: "online",
		missingVoice: "Saved voice not found",
		premium: (name: string) => `${name} (Premium)`,
		enhanced: (name: string) => `${name} (Enhanced)`,
		saved: "Saved on this device only.",
		places:
			"The voices are those of the computer Pi Roam runs on, played here. The ones marked “this device” are your browser's.",
		online:
			"A voice marked online sends the text it reads to your browser's speech service. No other voice sends it anywhere.",
		builtInOnly:
			"Safari and the Pi Roam app list only the voices built into macOS. For ones you downloaded, open Pi Roam in Chrome and pick one here.",
		moreVoices: "Add more voices",
		onServer: "On the Mac that Pi Roam runs on:",
		macPickHere:
			"Open this page again and pick it. For a Siri voice, choose it as the Mac's System voice, and “System voice” here.",
		wantBetter: "Want a more natural voice?",
		macSettings: "Open System Settings → Accessibility → Read & Speak (Spoken Content on older macOS).",
		macBrowse: "Press the info button beside System voice.",
		macDownload: "Pick your language and download a voice marked Enhanced or Premium.",
		macPick:
			"Quit this app or browser fully (⌘Q) and open it again. Then pick the voice in your settings here, under Read aloud.",
		appleHelp: "Apple's instructions",
		dontShow: "Don't show again",
		close: "Close",
		noVoice: "This device offers no voice of its own. You can pick an online one in your settings, under Read aloud.",
		failed:
			"The voice stopped working. Press the speaker to go on, or pick another voice in your settings, under Read aloud.",
	},
});
