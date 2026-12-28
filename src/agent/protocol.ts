/**
 * What the app and the MCP server (mcp/server.ts) say to each other, over a WebSocket on this computer. Free of the rest
 * of the app: it's built into the server too.
 */
import type { ToolInfo } from './tools.ts'

/** Raised when either would no longer understand the other. (New tools need nothing: the app sends its own list.) */
export const PROTOCOL = 1

/** The connector’s version (the server and its downloads): raised whenever anything in mcp/ changes, as npx keeps an old one otherwise. (New tools need no new connector: the app sends its own list.) */
export const CONNECTOR = '1.0.0'

/** Where the app usually is. */
export const HOME = 'https://ahmadwael28.github.io/planbreeze/'

/** The ports the server tries, one after another: several agents can each have theirs. */
export const PORTS = { from: 47811, to: 47830 }

export type FromApp =
  /** The first thing said: the key it was invited with (or given, to come back with), and what can be asked of it. */
  | { type: 'hello'; protocol: number; key: string; tools: ToolInfo[] }
  | { type: 'result'; id: number; text: string; failed?: boolean; picture?: { data: string; mimeType: string } }
  /** Still at it. */
  | { type: 'busy'; id: number; says: string }

export type FromServer =
  /** `key`: to come back with after a reload. An invitation is good for once. */
  | { type: 'welcome'; protocol: number; version: string; key: string; agent?: string }
  | { type: 'call'; id: number; name: string; args: unknown }
  /** The agent doesn't want it any more. */
  | { type: 'cancel'; id: number }

/** Why the connection was closed: the user ended it (the app says so), a wrong key, another version, another tab took over. */
export const CLOSED = { stopped: 4000, key: 4001, old: 4002, replaced: 4003 }

/** What a link from the server says: where it is on this computer, the key to it, and which agent it's for. */
export interface Invite {
  port: number
  key: string
  name?: string
}

/** The end of the link the server opens (never sent anywhere: a browser keeps what's after the #), or what's pasted by hand. */
export const inviteCode = ({ port, key, name }: Invite) => `${port}.${key}${name ? `.${encodeURIComponent(name)}` : ''}`

export function readInvite(text: string): Invite | null {
  const m = /(?:^|#agent=)(\d{4,5})\.([A-Za-z0-9_-]{22,64})(?:\.([^\s&]*))?$/.exec(text.trim())
  if (!m) return null
  const port = Number(m[1])
  if (port < 1024 || port > 65535) return null
  let name = ''
  try {
    name = decodeURIComponent(m[3] ?? '')
  } catch {
    // (Not a name, then.)
  }
  // Shown to the user: a short plain name, whatever it was.
  name = name.replace(/[^\p{L}\p{N} ._+()-]/gu, '').trim().slice(0, 40)
  return { port, key: m[2], ...(name && { name }) }
}
