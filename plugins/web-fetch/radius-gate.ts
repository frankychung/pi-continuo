// The gate on Radius's web search and fetch: it lets a call run, refuses it, or lets it wait for a person's yes. Pi Roam
// can't switch off a server's single tools, so the two still show in Radius's list.

import { type Context, type RequestId, type SessionId, SessionRequestWrites } from "@earendil-works/pi-roam/v1";
import {
	chord,
	defineExtension,
	type Extension,
	hook,
	RequestSettled,
	raiseAsAgents,
	ToolTask,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import { type Radius, SearchApproval } from "./contract.ts";
import { webFetchPlugin } from "./plugin.ts";

/** The call's memo of the question it waits for. */
const ASKED = webFetchPlugin.id("asked");
const REFUSED = "The user did not agree to searching with Radius. Go on without it, and don't try another way to it.";

/**
 * Makes the gate of one chat, again for each change of the settings. An answer counts for the chat's other waiting
 * calls too: `again` installs a new gate, which wakes them. A yes is kept in memory only, so the chat asks again once
 * its worker restarted.
 */
export function radiusGate({ session }: { session: SessionId }) {
	let saidYes = false;
	/** Questions asked up to here were answered with a no. */
	let saidNoAt = 0;

	return ({ allowed, again }: { allowed: Radius | undefined; again: () => void }): Extension =>
		defineExtension({
			name: webFetchPlugin.id("radius-gate"),
			hooks: [
				hook(ToolTask, {
					beforeTool: async (call, api, context) => {
						const tool = /^mcp__.+__tools_web(Fetch|Search)_run$/.exec(call.name)?.[1];
						if (tool === undefined) {
							return undefined;
						}
						// The settings aren't here yet, as when a chat wakes with a waiting call. They install a new gate.
						if (allowed === undefined) {
							return { sleep: { until: api.now() + 1000 } };
						}
						if (tool === "Fetch") {
							return allowed.fetch
								? undefined
								: { block: "The user switched off Radius's web fetch. Use web_fetch." };
						}

						// Decided without this call's own answer: its question goes.
						const asked = await api.memo<{ request: RequestId; at: number }>(ASKED, context);
						const isRefused = asked !== undefined && asked.at <= saidNoAt;
						if (!allowed.search || !allowed.askSearch || saidYes || isRefused) {
							if (asked !== undefined) {
								await withdraw({ session, request: asked.request, context });
							}
							if (!allowed.search) {
								return {
									block:
										"The user switched off Radius's web search. Use web_search if you have it. If that fails, tell " +
										"the user they can turn Radius's on in Global → continuo web fetch.",
								};
							}
							return isRefused && allowed.askSearch && !saidYes ? { block: REFUSED } : undefined;
						}

						const settled =
							asked === undefined ? undefined : await api.readSignal(RequestSettled, asked.request, context);
						if (settled?.kind === "value") {
							const { status, result } = settled.value;
							if (status === "resolved" && (result as { allow: boolean }).allow) {
								saidYes = true;
								again();
								return undefined;
							}
							saidNoAt = api.now();
							again();
							return { block: REFUSED };
						}

						// The same call raises the same question again.
						const body = (call.arguments.body ?? {}) as {
							objective?: string;
							query?: string;
							search_queries?: string[];
						};
						const query = [body.objective, body.query, ...(body.search_queries ?? [])]
							.filter(Boolean)
							.join(" · ");
						const { request, status } = await raiseAsAgents(
							SearchApproval,
							{ input: { query }, why: "" },
							withRequestInvocation(
								{ conversationId: api.conversationId, callId: call.id, taskId: api.taskId },
								context,
							),
						);
						await api.memo(ASKED, { request, at: api.now() }, context);
						// Closed with no wake to come, like in a chat archived meanwhile.
						if (status !== "open" && status !== "resolved") {
							return { block: "Nobody answered whether to search with Radius." };
						}
						return { sleep: { signals: [RequestSettled.key(request)] } };
					},
				}),
			],
		});
}

/** Takes a question back. One that was just answered is gone already. */
async function withdraw({ session, request, context }: { session: SessionId; request: RequestId; context: Context }) {
	await chord(async (ctx) => {
		await (await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx);
	}, context).catch(() => {});
}
