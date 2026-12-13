# MCP Server

An AI client you run yourself, such as Claude Code or Cursor, can work on your Plugins through the [Model Context Protocol](https://modelcontextprotocol.io/): write a Template, look at the data it reads, fix it. Kuroshiro only answers the client's calls. The MCP Server talks to no language model itself, so the client, its model and the bill for it are yours ([ADR-0080](https://github.com/usetrmnl/kuroshiro/blob/main/docs/adr/0080-an-mcp-server-inside-the-admin-api-lets-an-ai-client-work-on-plugins.md)).

## Turn it on

The MCP Server is off by default, and `/mcp` answers `404` while it is. Switch it on under **Instance → Instance Settings → MCP Server**, or set `KUROSHIRO_MCP_ENABLED=true` where Kuroshiro is started. The switch wins over the variable.

## Connect a client

While the switch is on, the same row shows the address and a client configuration to copy. For Claude Code it goes into a `.mcp.json` in your project, for Cursor into its `mcp.json`:

```json
{
  "mcpServers": {
    "kuroshiro": {
      "type": "http",
      "url": "http://kuroshiro.local:3000/mcp",
      "headers": { "Authorization": "Bearer YOUR_ADMIN_PASSWORD" }
    }
  }
}
```

The `headers` line is only there when `KUROSHIRO_ADMIN_PASSWORD` is set. The MCP Server is a route of the admin API and asks for the same password, so put it in place of `YOUR_ADMIN_PASSWORD`.

::: warning
There is no narrower credential than the admin password: a client that holds it can do what you can. Without an admin password, anyone who can reach the server can connect.
:::

## What a client can do

| Tool | What it does |
|---|---|
| `list-plugins` | Lists every Plugin with its kind and the Devices it is assigned to |
| `get-plugin` | Reads one Plugin whole: Templates, Data Sources, Plugin Fields, Field Values and settings |
| `create-plugin` | Creates a Poll or Webhook Plugin, assigned to no Device |
| `update-plugin` | Changes a Plugin. Each list sent is the whole set, so a Data Source left out is deleted |
| `preview-plugin-data` | Shows what a Template can read, for the stored Plugin or a draft, and stores nothing |
| `render-plugin` | Renders a Plugin, or a draft of it, to the image a Device would receive: its Device Model's size, dithered and in its Palette. Answers the Liquid error when a Template fails, and stores nothing |

Ask for something like:

> Create a Poll Plugin named "Morning weather" that fetches `https://api.open-meteo.com/v1/forecast?latitude=48.2&longitude=16.4&current=temperature_2m`. Look at the data it answers, write a full Template that shows the temperature, render it and fix what looks wrong before you save it.

## What it cannot do

- **See a redacted secret.** Data Source header values, password Field Values and the Webhook Token are hidden: `get-plugin` answers `__KUROSHIRO_REDACTED__` for them, `preview-plugin-data` answers `••••••••` for a password Field Value, and `__KUROSHIRO_REDACTED__` written back keeps the stored one. A secret typed into a Data Source's URL or body is not redacted. What a tool answers, a Webhook Payload, Device names and a named Device's Sensors included, goes to whichever provider your client uses. Copy a Webhook URL from the Plugin's page.
- **Delete, or arrange what a Device shows.** No tool deletes a Plugin or touches Screens, Plugin Assignments, Devices or the Recipe Gallery. A saved change does reach the Devices a Plugin is assigned to at their next render.

No such client? The [Assistant](./assistant) is a chat inside the admin UI that uses the same six tools through a provider you configure.
