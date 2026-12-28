import { arr, method, nul, num, obj, Server, str, union } from "@earendil-works/pi-roam/v1";
import { speechPlugin } from "./plugin.ts";

/** A voice of the server's computer: `id` for the computer, `name` for people, and its language, as `en-US`. */
const ServerVoice = obj({ id: str(), name: str(), lang: str() });

/**
 * The voices of the computer Pi Roam's server runs on. A browser may keep the best ones from its pages, and on a remote
 * server they are other ones. Only a Mac has any so far: elsewhere both methods answer null.
 *
 * - `voices`: all but Siri's.
 * - `clip`: a text said by one of them, as an AAC file in base64. An empty `voice` is the system's own, Siri's too.
 */
export const ServerVoices = speechPlugin.remote("server-voices", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		voices: method(undefined, union([arr(ServerVoice), nul()])),
		clip: method(
			obj({ text: str({ min: 1, max: 2000 }), voice: str(), rate: num({ min: 0.5, max: 2 }) }),
			union([str(), nul()]),
		),
	},
});
