# Assistant

A chat page in the admin UI where a language model you configure works on your Plugins: ask for one, watch it being created, rendered and fixed, and open it from the conversation. It uses the six tools of the [MCP Server](./mcp-server) and is for the admin who runs no MCP client. Nothing of it shows until a provider is configured ([ADR-0081](https://github.com/usetrmnl/kuroshiro/blob/main/docs/adr/0081-an-assistant-in-the-admin-ui-works-on-plugins-through-a-provider-the-admin-configures.md)).

<figure class="themed-shot">
  <video controls muted playsinline preload="none" :poster="withBase('/videos/assistant-demo.png')" :src="withBase('/videos/assistant-demo.mp4')" />
  <figcaption>The Assistant creates a Poll Plugin and changes it on request. Recorded in real time, with <code>deepseek-flash-latest</code> through OpenRouter as the model.</figcaption>
</figure>

## Configure a provider

Under **Instance → Instance Settings → Assistant**, enter a base URL, a model and, where the provider asks for one, an API key. Any server that speaks OpenAI-compatible chat completions with tool calling works:

| Provider | Base URL |
|---|---|
| OpenAI | `https://api.openai.com/v1` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Ollama | `http://<host>:11434/v1` |
| LM Studio | `http://<host>:1234/v1` |

Each field saves as you leave it. The model field suggests what the provider lists, and takes any name you type. **Test connection** sends one small request and says whether the model answered and accepts tools; a model without tool calling cannot be used.

The same three can be set where Kuroshiro is started, and a value saved in Instance Settings wins:

```sh
KUROSHIRO_ASSISTANT_BASE_URL=http://192.168.1.20:11434/v1
KUROSHIRO_ASSISTANT_MODEL=qwen3
KUROSHIRO_ASSISTANT_API_KEY=
```

::: tip
The provider is called from Kuroshiro's server, not from your browser. For Ollama or LM Studio on the machine that runs the Kuroshiro container, use that machine's address, not `localhost`.
:::

## Ask

Once a base URL and a model are set, **Assistant** appears in the navigation. An empty conversation offers a few prompts to start from. Ask for something like:

> Create a Poll Plugin named "Morning weather" that fetches `https://api.open-meteo.com/v1/forecast?latitude=48.2&longitude=16.4&current=temperature_2m`, write a full Template that shows the temperature, and render it to check that the Template has no error.

The reply streams in as it is written. Each tool call is shown in the conversation with a link to the Plugin it touched, and a render shows the image a Device would receive. **Stop** ends a running turn; **New conversation** starts over.

## What to know

- **Changes are saved without asking.** `create-plugin` and `update-plugin` act the moment the model calls them, and there is no undo. `update-plugin` takes each list whole, so a Data Source the model leaves out is deleted.
- **It reaches Plugins only, and deletes nothing.** No Screens, Plugin Assignments, Devices or Recipe Gallery. Assign the new Plugin to a Device yourself.
- **The model does not see the render.** It is told that the Template rendered, or given the Liquid error. You are the one who says the title is cut off.
- **Nothing of a conversation is stored.** It lives in the browser tab: it is still there after a look at a Plugin, and gone on reload.
- **A turn stops after twenty tool-call steps.** Kuroshiro counts no tokens and no cost; the provider's dashboard shows the spend.

::: warning What is sent to the provider
Your messages, Plugin Templates and whatever the tools read go to the configured provider: Field Values that are not passwords, Data Source URLs and bodies, what a Data Source answered, a Webhook Payload, Device names (from `list-plugins`) and, when a Device is named for `preview-plugin-data`, its Sensors and `trmnl.device` values. With a hosted provider that is a third party.

Data Source header values, password Field Values and the Webhook Token are redacted: `get-plugin` answers `__KUROSHIRO_REDACTED__` for them and `preview-plugin-data` answers `••••••••` for a password Field Value. A secret typed into a Data Source's URL or body is not redacted and is sent as stored, so put secrets in a header or a password Field.
:::

Behind a reverse proxy that buffers responses, a reply arrives all at once instead of as it is written. Turn buffering off for `/api/assistant/chat`.

<script setup>
import { withBase } from 'vitepress'
</script>
