const PASSWORD_PLACEHOLDER = 'YOUR_ADMIN_PASSWORD'

const WHAT_A_CLIENT_CAN_DO = 'list, read, create, change and render this Instance\'s Plugins. It is never shown a stored secret and deletes nothing.'

export function mcpServerNote(on: boolean) {
  return on
    ? `An AI client you run yourself can ${WHAT_A_CLIENT_CAN_DO}`
    : `While on, an AI client you run yourself can ${WHAT_A_CLIENT_CAN_DO}`
}

export const mcpAddress = (serverUrl: string) => `${serverUrl.replace(/\/+$/, '')}/mcp`

/** The `mcpServers` entry Claude Code and Cursor read. With an admin password set it carries the header that sends it, with a placeholder where the password goes. */
export function mcpClientConfiguration(serverUrl: string, adminPasswordSet: boolean) {
  const server = {
    type: 'http',
    url: mcpAddress(serverUrl),
    ...(adminPasswordSet ? { headers: { Authorization: `Bearer ${PASSWORD_PLACEHOLDER}` } } : {}),
  }
  return JSON.stringify({ mcpServers: { kuroshiro: server } }, null, 2)
}

export function mcpClientConfigurationNote(adminPasswordSet: boolean) {
  return adminPasswordSet
    ? `For Claude Code, Cursor and other clients that read "mcpServers". Put the admin password in place of ${PASSWORD_PLACEHOLDER}; the client's configuration then holds it.`
    : 'For Claude Code, Cursor and other clients that read "mcpServers". No admin password is set, so anyone who can reach this server can connect.'
}
