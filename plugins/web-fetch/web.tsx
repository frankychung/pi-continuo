import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	ForumIcon,
	requestForm,
	SwitchRow,
	type ThingSettingsProps,
	thingPage,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { SearchApproval, SettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";

const READ = ["radius"] as const;

function SettingsPart({ held, readOnly }: ThingSettingsProps<typeof SettingsKind, typeof READ>) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	return (
		<>
			{(["fetch", "search", "askSearch"] as const).map((name) => (
				// There is nothing to ask while search is off.
				<SwitchRow
					checked={held.data.radius[name]}
					description={t(`${name}Note`)}
					disabled={name === "askSearch" && !held.data.radius.search}
					key={name}
					label={t(name)}
					onChange={edit && ((on) => void action.overlap((ctx) => edit.setRadius({ [name]: on }, ctx)))}
				/>
			))}
			<ErrorLine text={action.error} />
		</>
	);
}

export default defineFacet((_host, self) => {
	thingPage(self, SettingsKind, {
		title: messages.message("settings"),
		icon: ForumIcon,
		views: [],
		configuration: true,
		settings: { component: SettingsPart, read: READ },
	});
	requestForm(self, SearchApproval);
	self.contribute(Translations, messages.translations);
});
