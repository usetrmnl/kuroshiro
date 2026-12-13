# An Assistant in the admin UI works on Plugins through a provider the admin configures

ADR-0080 gave Kuroshiro an MCP Server and ruled out a chat of its own: the admin brings a client and its model. That leaves out the admin who has no such client, and larapaper answers them with a chat inside its UI. The MCP Server's six tools are merged, so a chat has something to stand on. The grilling settled the following.

**Kuroshiro gets an Assistant: a chat page in the admin UI where a language model the admin configures reads, writes and renders Plugins with the tools the MCP Server has. It is absent until a provider is configured. Amends ADR-0080's "Only the MCP Server".**

- **Optional, and invisible until configured.** The MCP Server stays as it is. With no provider configured, nothing in the admin UI changes.
- **The model loop runs in the API.** The browser sends the conversation and reads a stream; the API calls the provider and runs the tools. The provider key never reaches the browser, no provider has to allow the browser's origin, and a local provider only has to be reachable from the server.
- **One protocol: OpenAI-compatible chat completions with tool calling.** A base URL, a model name and an optional key reach OpenAI, OpenRouter, Ollama, LM Studio and the other servers that speak it. There is no provider picker and no per-provider code. A model without tool calling cannot be used, and Kuroshiro says so.
- **Three Instance Settings configure it**: base URL, model and API key, with `KUROSHIRO_ASSISTANT_BASE_URL`, `KUROSHIRO_ASSISTANT_MODEL` and `KUROSHIRO_ASSISTANT_API_KEY` as their fallbacks (ADR-0027). The Assistant is on once a base URL and a model are in force; there is no switch. The key is optional, stored as every other secret is, and answered as the Redaction Sentinel (ADR-0028), in the admin API and in a Redacted Archive alike.
- **The Settings sit in one Assistant section and save as they change**, as every row of Instance Settings does. Model suggestions and the connection test work on the saved values, so the key never travels back from the browser.
- **The model is free text, with suggestions.** The API asks the provider's `/models` with the stored key and the field offers what it answers. A provider without a list leaves a plain field, with no message. A suggestion never restricts what can be typed.
- **A Test connection button** sends one small chat request to the saved model with a tool offered, and answers one of three things: it works, the provider refused (in the provider's own words), or the model was reached but rejects tools. The model need not call the tool; the request with tools has to be accepted.
- **The same six tools, called in-process**: `list-plugins`, `get-plugin`, `create-plugin`, `update-plugin`, `preview-plugin-data` and `render-plugin`. One tool layer serves both the MCP Server and the Assistant, so the Assistant also deletes nothing, reaches no Screens, Plugin Assignments, Devices or Recipe Gallery, and is shown every secret as the Redaction Sentinel.
- **Independent of the MCP Server's switch.** The two share the tools, not the Setting.
- **A page of its own in the navigation**, shown only while the Assistant is on. It is a free conversation that can work on any Plugin, as larapaper's is, not a panel beside one Plugin's editor.
- **One conversation, kept by the browser tab.** It survives a visit to a Plugin and back and is gone on reload; "New conversation" starts over. Nothing about a conversation is stored by the API: the browser sends the whole conversation with each turn.
- **A write is not confirmed.** `create-plugin` and `update-plugin` change stored Plugins the moment the model calls them, as they do over MCP. Each tool call is shown in the conversation with a link to the Plugin it touched.
- **A render is shown to the admin, described to the model.** The PNG `render-plugin` answers appears in the conversation; the model is told that it rendered, or given the Liquid error. Image input in a tool result is unreliable across compatible servers, and many local models cannot see.
- **A turn streams.** Text arrives as the model writes it, with an event per tool call.
- **Built on the AI SDK on both sides**: `ai` and `@ai-sdk/openai-compatible` in the API, `@ai-sdk/vue` in the admin UI. The stream is the AI SDK's UI message protocol, not types in `packages/shared`: the one exception to ADR-0033, because both ends of that stream are the library's.
- **The system prompt is the MCP Server's instructions, followed by a short addendum for what differs in the Assistant:** the model does not see a render. There is still no prompt for the admin to edit.
- **A turn stops after twenty tool-call steps**, and the admin can stop one sooner. Tokens and cost are not counted: the provider's own dashboard shows the spend.
- **Replies are rendered as Markdown**, sanitised.
- **An empty conversation says what the Assistant can do** and offers a few example prompts that fill the input.
- **The Settings section says what leaves the Instance**: Plugin Templates and the data the tools read go to the configured provider.

## Considered options

- **A panel on the Plugin page**, scoped to the open Plugin, with the editor beside the chat. Rejected for a free chat on its own page: the admin asked for what larapaper has, a conversation that can make a Plugin from nothing and move on to another.
- **Calling the provider from the browser.** Rejected: the key would live in the browser, and every provider would have to allow the admin UI's origin.
- **Native SDKs for several providers.** Rejected: one protocol covers them, and each further SDK is code and a picker for the same request.
- **Storing conversations.** Rejected: a table, a history list and their cleanup, for something whose lasting result is the Plugin.
- **Confirming each write.** Rejected: the loop would have to pause in the API and keep state between requests, for an Instance with one admin and tools that delete nothing.
- **Giving the model the rendered image.** Rejected for now: it works only with a vision model on a server that accepts images in a tool result.
- **The `openai` package and a stream format of our own.** Rejected: the tool loop, the step cap, the split between what the model and the admin see of a tool result, and the chat state in the browser would all be ours to write.
- **A fixed list of models**, or the provider's list alone. Rejected: many compatible servers have no reliable list, and the admin knows which model they pulled.
- **No connection test**, leaving the first message to show a wrong URL, key or model. Rejected: the admin configures on one page and would find out on another.
- **A switch of its own.** Rejected: a base URL and a model in force already say the admin wants it.

## Consequences

- Instance Settings holds text for the first time, and a secret among it.
- Whatever the tools read goes to the provider: Templates, Field Values that are not passwords, and what `preview-plugin-data` fetched from a Data Source. With a hosted provider that is a third party.
- A model can overwrite a hand-tuned Plugin and there is no undo. `update-plugin`'s whole-set rule for Data Sources applies: one the model leaves out is deleted.
- The Assistant and the MCP Server no longer read exactly the same instructions.
- The model does not see the layout it produced. The admin is the one who says the title is cut off.
- The admin pays for every turn and Kuroshiro shows no count. The step cap is the only brake.
- A render in a conversation starts the shared browser and competes with scheduled renders, as one over MCP does.
- The stream's format changes when the AI SDK's does, so the API and the admin UI move to a new major version together.
- The first streaming route in Kuroshiro: a proxy in front of an Instance that buffers responses makes a turn arrive at once.
- Delivered in slices: the three Settings, model suggestions and the connection test in the API; then the chat route; the Assistant section of Instance Settings; then the Assistant page and the public docs.
