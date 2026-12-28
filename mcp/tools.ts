/** Planbreeze as an MCP server: the app's own tools, passed on to it, and one to open it. */
import { Server } from '@modelcontextprotocol/server'
import type { ServerContext } from '@modelcontextprotocol/server'
import { CONNECTOR } from '../src/agent/protocol.ts'
import { INSTRUCTIONS, toolList } from '../src/agent/tools.ts'
import type { ToolInfo } from '../src/agent/tools.ts'
import type { Bridge } from './bridge.ts'

const OPEN: ToolInfo = {
  name: 'open_planbreeze',
  title: 'Open Planbreeze',
  description:
    'Open Planbreeze in the user’s browser and ask them to let you in. The other tools do this by themselves the first time: use it when the user has closed Planbreeze or disconnected you, and wants you to go on.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { title: 'Open Planbreeze', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}

/** All the tools, as listed before Planbreeze is even open. */
export const allTools = (): ToolInfo[] => [OPEN, ...toolList()]

/** What an agent's app calls itself, as people know it. */
const KNOWN: Record<string, string> = { 'claude-ai': 'Claude', 'claude-code': 'Claude Code', 'cursor-vscode': 'Cursor', 'codex-mcp-client': 'Codex' }
export function agentCalled(who?: { name?: string; title?: string }) {
  if (!who?.name) return undefined
  return KNOWN[who.name.toLowerCase()] ?? (who.title || who.name.replace(/[-_]+/g, ' ').replace(/^\p{Ll}/u, (c) => c.toUpperCase()))
}

const said = (text: string, failed?: boolean) => ({ content: [{ type: 'text' as const, text }], ...(failed && { isError: true }) })

export function planbreezeServer(bridge: Bridge, tools: () => ToolInfo[]) {
  const server = new Server({ name: 'planbreeze', title: 'Planbreeze', version: CONNECTOR }, { capabilities: { tools: { listChanged: true } }, instructions: INSTRUCTIONS })

  /** Which agent's asking (said once at the start, or with each request, by which version of MCP it is). */
  const meet = (ctx: ServerContext) => {
    const envelope = ctx.mcpReq.envelope as Record<string, unknown> | undefined
    const who = (envelope?.['io.modelcontextprotocol/clientInfo'] ?? server.getClientVersion()) as { name?: string; title?: string } | undefined
    bridge.agent ??= agentCalled(who)
  }

  server.setRequestHandler('tools/list', () => ({ tools: tools() as never }))
  server.setRequestHandler('tools/call', async (req, ctx) => {
    meet(ctx)
    const { name, arguments: args = {} } = req.params
    const { signal } = ctx.mcpReq
    // Asked to say how it's going, it does: the agent's app then waits for as long as it takes.
    const token = ctx.mcpReq._meta?.progressToken
    let progress = 0
    const busy = (message: string) => {
      if (token === undefined) return
      void ctx.mcpReq.notify({ method: 'notifications/progress', params: { progressToken: token, progress: ++progress, message } }).catch(() => {})
    }
    const beat = setInterval(() => !bridge.connected && busy('Waiting for the user to allow it in Planbreeze'), 5000)
    try {
      if (name === OPEN.name) {
        const problem = await bridge.ready(true, signal)
        return said(problem ?? 'Planbreeze is open, and you’re let in. get_plan shows what’s there.', !!problem)
      }
      if (!tools().some((x) => x.name === name)) return said(`There’s no tool called ${name}.`, true)
      const { text, failed, picture } = await bridge.call(name, args, { signal, busy })
      const answer = said(text, failed)
      return picture ? { ...answer, content: [...answer.content, { type: 'image' as const, ...picture }] } : answer
    } catch (e) {
      return said((e as Error).message, true)
    } finally {
      clearInterval(beat)
    }
  })
  return server
}

export { OPEN }
