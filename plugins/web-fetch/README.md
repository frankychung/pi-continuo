# continuo web fetch

A tool, `web_fetch`, that reads one public web page as text. It works with any model and asks none itself.

- **Arguments**: `url`, and `offset` to read on in a long page. A call gives back 16,000 characters.
- **HTML** comes as markdown, other text as it is. A page that needs JavaScript comes back empty, and other files are refused. For a PDF, the agent is told how to read it with bash.
- **Private and local addresses** are refused, also behind a public name. A VPN that gives every site an address from `198.18.0.0/15` has them all refused. `http` becomes `https`.
- **A redirect to another host** is not followed: the agent gets the address and decides.
- **The page** is marked as untrusted data, so an agent asks you before it does what a page says.
- **Limits**: 30 seconds and 5 MB a page. A page is kept for up to 15 minutes, for the next part.

It needs no other plugin, and every agent in Pi Roam gets it, read-only threads too. While an agent has Radius's own web fetch (`tools_webFetch_run`, from the MCP server a Radius sign-in adds), ours is hidden from it. It comes back when Radius's goes, or when its server fails or needs a sign-in.

Global → continuo web fetch says what agents may do with Radius's two web tools, each on its own. Radius's other tools stay.

- **Use Radius's web fetch**: off, its calls are refused and agents always have ours.
- **Use Radius's web search**: off, its calls are refused.
- **Ask before a search with Radius**: the first search of a chat waits for your yes, in the chat and the Inbox. Your yes covers the chat's next searches, until its process restarts. A no refuses those that wait, and a later search asks again.

At first both are on, without asking. The two tools still show in Radius's list, because Pi Roam can't take a single tool out of a server.

Switched off on the Plugins page, the tool is gone from every chat.

It is no sandbox: an agent with bash can still reach any address.
