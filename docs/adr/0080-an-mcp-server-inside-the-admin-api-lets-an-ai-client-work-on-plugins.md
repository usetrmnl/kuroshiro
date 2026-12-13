# An MCP Server inside the admin API lets an AI client work on Plugins

larapaper ships an MCP server through which an AI client lists, creates, updates and renders its recipes, and is building a chat on top of it. An admin who already uses a coding agent or a desktop assistant can then have it write a Template, look at the result and fix it. Issue #1811 brings that to Kuroshiro. The grilling settled the following.

**Kuroshiro gets an MCP Server: an endpoint of the admin API, off by default, through which an AI client the admin runs reads, writes and renders Plugins. Kuroshiro talks to no language model itself.**

- **Only the MCP Server.** There is no chat in the admin UI, no LLM provider and no provider key in Kuroshiro. The client and its model are the admin's, and so is the bill. _(Amended by ADR-0081: an optional Assistant in the admin UI talks to a provider the admin configures. The MCP Server itself is unchanged.)_
- **It lives in the API, at `/mcp`.** One image stays the whole product, nothing is installed on the admin's machine, and the tools call the services the admin API calls, the renderer included. The transport is stateless HTTP on `@modelcontextprotocol/sdk`: no session is kept between calls.
- **It is a route of the admin API and has no token of its own.** With no admin password it is open, as every admin route is; with one it asks for `Authorization: Bearer <password>`, as ADR-0079 decided for scripts. The cross-site guard of ADR-0075 applies to it. A token on `/mcp` alone would guard nothing that `/api/plugins` does not already hand out.
- **Off by default.** A boolean Instance Setting turns it on, with `KUROSHIRO_MCP_ENABLED` as its fallback. While off, `/mcp` answers `404`.
- **Six tools that mirror the admin API's shapes:** `list-plugins`, `get-plugin`, `create-plugin`, `update-plugin`, `preview-plugin-data` and `render-plugin`. Every Plugin can be read and changed, one imported from a Recipe included.
- **`update-plugin` takes the partial body the admin UI sends.** The Data Source list is therefore the whole set, and a Data Source left out is deleted. The tool's description says so. A second rule for one caller would be worse than a sharp one for all.
- **Nothing is deleted and nothing a Device shows is arranged.** There is no delete tool, no Recipe Gallery import and no tool for Screens, Plugin Assignments or Devices. A wrong edit can be fixed; a deleted Plugin takes its Plugin Assignments with it.
- **A secret never leaves.** Data Source header values, password-type Field Values and the Webhook Token are answered as the Redaction Sentinel, and a sentinel written back keeps the stored value, as ADR-0028 decided for a Redacted Archive. What a tool answers goes to whichever provider the admin's client uses. A Webhook URL carries its token, so the admin copies it from the Plugin's page.
- **`preview-plugin-data` answers what a Template can read**, for a stored Plugin or a draft, as the admin API's `preview-data` route does.
- **`render-plugin` renders a draft before it is saved.** It takes unsaved Templates, Data Sources and Field Values, a Template size and an optional Device. A saved change to an assigned Plugin reaches a Device on its next render, so the client checks first and saves what rendered well.
- **A render answers the Liquid error as text, or a PNG as the Device would receive it**: dithered and in its Palette, with that Device's Sensors, or for the default Device Model when no Device is named. Markup does not show whether text overflows the panel or survives dithering.
- **The server's instructions are short.** They give the workflow, the four Template sizes and Kuroshiro's own rules, and link to TRMNL's framework documentation. No copy of it is bundled.
- **Instance Settings carries one row**: the switch and, while on, the endpoint's address and a client configuration to copy, with a placeholder for the password when one is set.

## Considered options

- **A separate program on the admin's machine** that wraps the admin API over stdio. Rejected: a second thing to publish and install, and it cannot render without a new admin route anyway.
- **A token for `/mcp`**, as larapaper has. Rejected: it would suggest a safety the Instance does not have when no admin password is set, and would be a second secret beside the password when one is.
- **Always on.** Rejected: an endpoint made for machines to write Plugins is something an admin turns on knowingly.
- **Answering the rendered HTML**, as larapaper does. Rejected as the only answer: layout and dithering are what a model gets wrong on these panels, and it can look at an image.
- **Showing secrets to the client.** Rejected: the admin's own browser may see them, a third party's model need not.
- **Separate tools for Templates and settings.** Rejected: two shapes to validate and describe where the API contract already defines one.
- **A bundled guide to TRMNL's framework.** Rejected for now: it goes stale with every Framework Version. It is the first thing to add if Templates come out poor.

## Consequences

- With an admin password set, the client's configuration holds that password. There is no narrower credential to give it.
- A render over MCP starts the shared browser, so a client in a fix loop competes with scheduled renders for it.
- A client can change every Plugin on the Instance, and a saved change reaches the Devices that Plugin is assigned to. The draft render is a courtesy the client is told to use, not a gate.
- Recipe Gallery import and Screens are a later slice, and a chat in the admin UI is a separate decision that would stand on these tools.
- Delivered in slices: the Instance Setting, `/mcp` and the five tools without rendering; then `render-plugin`; then the Instance Settings row and the public docs.
