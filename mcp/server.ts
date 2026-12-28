#!/usr/bin/env node
/**
 * Planbreeze's MCP server: an AI agent's app starts it, and speaks to it over its input and output. It opens Planbreeze
 * in the browser, and passes the agent's calls on to it (see bridge.ts). Built into one file by build.ts.
 *
 * PLANBREEZE_URL: where the app is, if not in its usual place. PLANBREEZE_OPEN=0: don't open the browser; the agent
 * gives the user the link.
 */
import { spawn } from 'node:child_process'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { CONNECTOR, HOME } from '../src/agent/protocol.ts'
import type { ToolInfo } from '../src/agent/tools.ts'
import { Bridge } from './bridge.ts'
import { allTools, OPEN, planbreezeServer } from './tools.ts'

function appAddress() {
  const text = process.env.PLANBREEZE_URL?.trim()
  try {
    // (A setting left empty may come as the name of the setting.)
    const url = new URL(text || HOME)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin + url.pathname
  } catch {
    console.error(`PLANBREEZE_URL isn't an address: ${text}. Using ${HOME}`)
  }
  return HOME
}

/** Open a link in the user's own browser. */
function openLink(url: string) {
  if (process.env.PLANBREEZE_OPEN === '0') return Promise.resolve(false)
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]]
  return new Promise<boolean>((ok) => {
    const p = spawn(command as string, args as string[], { stdio: 'ignore', detached: true })
    p.once('error', () => ok(false))
    p.once('exit', (code) => ok(code === 0))
    // (It may stay for as long as the browser it opened does.)
    setTimeout(() => ok(true), 3000)
    p.unref()
  })
}

if (process.argv.includes('--version')) console.log(CONNECTOR)
else if (process.stdin.isTTY) {
  console.error(`Planbreeze ${CONNECTOR}: an MCP server, for an AI agent's app to start. See "Design with an AI agent" in Planbreeze for how to set it up: ${HOME}`)
} else {
  let tools = allTools()
  let server: ReturnType<typeof planbreezeServer> | null = null
  const bridge = new Bridge({
    app: appAddress(),
    open: openLink,
    // The app may be newer than this, and do more.
    onTools: (own: ToolInfo[]) => {
      const next = [OPEN, ...own]
      if (JSON.stringify(next) === JSON.stringify(tools)) return
      tools = next
      void server?.sendToolListChanged().catch(() => {})
    },
  })
  serveStdio(() => (server = planbreezeServer(bridge, () => tools)), { onerror: (e) => console.error(e.message) })
  // The agent's app has closed: so does this.
  const quit = () => {
    bridge.close()
    process.exit(0)
  }
  process.stdin.once('end', quit).once('close', quit)
  process.once('SIGINT', quit).once('SIGTERM', quit)
}
