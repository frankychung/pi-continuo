import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import type { AnswerFootProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { AnswerParts } from "./contract.web.ts";

/** The row under a finished answer as Pi Roam draws it, then what the plugins of this suite add to the answer. */
export function AnswerFootWithParts(props: AnswerFootProps) {
	const parts = useRegistry(AnswerParts);
	return (
		<>
			<props.BuiltIn {...props} />
			{[...(parts?.values() ?? [])].map(({ value: { part, component: Part } }) => (
				<Part answer={props.answer} arrived={props.arrived} key={part} />
			))}
		</>
	);
}
