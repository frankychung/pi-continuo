// The voices of the server's computer, for the page to play. Only a Mac has some worth it.

import { allow, constant, defineFacet, deny } from "@earendil-works/pi-roam/v1";
import { ServerVoices } from "./contract.ts";
import { macSpeakerOf, macVoices } from "./mac-voices.ts";

export default defineFacet((host) => {
	host.serve(
		ServerVoices,
		(_params, _principal, _admitted, self) => {
			if (process.platform !== "darwin") {
				return { voices: async () => null, clip: async () => null };
			}
			// One for each person, for as long as they have a page open.
			const speaker = self.open(
				async () => macSpeakerOf(),
				(opened) => opened.stop(),
			);
			return { voices: () => macVoices(), clip: (what) => speaker.value.clip(what) };
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({}) : deny("continuo: people only")),
		},
	);
});
